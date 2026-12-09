import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { isolateDatabase, createStubs } from './helpers/routeHarness.js';
import { installMemorySessions } from './helpers/sessions.js';
import { decodeJwt } from './helpers/fakes.js';

isolateDatabase();
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-sessions';

const {
  issueSession, checkSession, endSession, revokeUserSessions, verifySessionToken, readSession,
  issuePending, readPending, sessionCookieName, jwtSecretProblem,
  IDLE_TIMEOUT_MS, ABSOLUTE_TIMEOUT_MS, TOUCH_INTERVAL_MS
} = await import('../services/session.js');
const SESSION_COOKIE = sessionCookieName();
const { makeAuthMiddleware } = await import('../middleware/sessionAuth.js');
const { User, AdminAuditLog } = await import('../models/index.js');
const { default: usersRouter } = await import('../routes/users.js');
const { default: authRouter } = await import('../routes/auth.js');

const MIN = 60 * 1000;

const capture = () => {
  const cookies = {};
  return {
    cookies,
    res: { cookie: (name, value, options) => { cookies[name] = { value, options }; }, clearCookie: (name) => { cookies[name] = null; } }
  };
};

const sessionFor = async (user, opts = {}) => {
  const { cookies, res } = capture();
  const sid = await issueSession(res, user, opts);
  return { sid, token: cookies[SESSION_COOKIE].value, options: cookies[SESSION_COOKIE].options };
};

async function serveApp(mount, router) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(mount, router);
  app.use((err, req, res, next) => res.status(500).json({ message: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    call: async (method, path, { token, active = false, body } = {}) => {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Cookie = `${SESSION_COOKIE}=${token}`;
      if (active) headers['X-User-Active'] = '1';
      const r = await fetch(`http://127.0.0.1:${server.address().port}${mount}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await r.text();
      let parsed = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
      return { status: r.status, body: parsed, setCookie: r.headers.getSetCookie() };
    },
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

describe('Серверная сессия', () => {
  let store;
  beforeEach(() => { store = installMemorySessions(); });

  it('cookie живёт до закрытия браузера, в базе хранится не сам идентификатор', async () => {
    const t0 = new Date('2026-12-07T09:00:00Z');
    const s = await sessionFor({ id: 5, role: 'teacher' }, { mfa: true, now: t0 });
    assert.equal(s.options.maxAge, undefined);
    assert.equal(s.options.expires, undefined);
    assert.equal(s.options.httpOnly, true);
    assert.equal(s.options.sameSite, 'strict');
    const payload = decodeJwt(s.token);
    assert.equal(payload.sid, s.sid);
    assert.equal(payload.exp - payload.iat, ABSOLUTE_TIMEOUT_MS / 1000);
    const [row] = [...store.rows.values()];
    assert.notEqual(row.id, s.sid);
    assert.equal(row.userId, 5);
    assert.equal(row.expiresAt.getTime() - t0.getTime(), ABSOLUTE_TIMEOUT_MS);
  });

  it('30 минут без действий пользователя — сессия закрыта и больше не открывается', async () => {
    const t0 = new Date('2026-12-07T09:00:00Z');
    const s = await sessionFor({ id: 5, role: 'teacher' }, { now: t0 });
    const decoded = verifySessionToken(s.token);
    const at = (ms) => new Date(t0.getTime() + ms);

    assert.equal((await checkSession(decoded, { now: at(10 * MIN) })).ok, true);
    assert.equal((await checkSession(decoded, { now: at(20 * MIN) })).ok, true);
    const idle = await checkSession(decoded, { now: at(IDLE_TIMEOUT_MS) });
    assert.deepEqual(idle, { ok: false, reason: 'idle' });
    assert.equal((await checkSession(decoded, { now: at(IDLE_TIMEOUT_MS + MIN), active: true })).ok, false);
    assert.equal([...store.rows.values()][0].revokeReason, 'idle');
  });

  it('только запросы с отметкой активности продлевают сессию', async () => {
    const t0 = new Date('2026-12-07T09:00:00Z');
    const s = await sessionFor({ id: 5, role: 'teacher' }, { now: t0 });
    const decoded = verifySessionToken(s.token);
    const at = (ms) => new Date(t0.getTime() + ms);

    const touched = await checkSession(decoded, { now: at(25 * MIN), active: true });
    assert.equal(touched.ok, true);
    assert.equal(touched.idleRemainingMs, IDLE_TIMEOUT_MS);
    const quiet = await checkSession(decoded, { now: at(50 * MIN) });
    assert.equal(quiet.ok, true);
    assert.equal(quiet.idleRemainingMs, 5 * MIN);
    assert.equal((await checkSession(decoded, { now: at(55 * MIN) })).reason, 'idle');
  });

  it('отметки чаще раза в минуту базу не трогают', async () => {
    const t0 = new Date('2026-12-07T09:00:00Z');
    const s = await sessionFor({ id: 5, role: 'teacher' }, { now: t0 });
    const decoded = verifySessionToken(s.token);
    let touches = 0;
    const touch = store.touch;
    store.touch = async (...args) => { touches += 1; return touch(...args); };
    await checkSession(decoded, { now: new Date(t0.getTime() + TOUCH_INTERVAL_MS / 2), active: true });
    assert.equal(touches, 0);
    await checkSession(decoded, { now: new Date(t0.getTime() + TOUCH_INTERVAL_MS), active: true });
    assert.equal(touches, 1);
  });

  it('через 12 часов сессия закрывается даже при постоянной работе', async () => {
    const t0 = new Date('2026-12-07T06:00:00Z');
    const s = await sessionFor({ id: 5, role: 'teacher' }, { now: t0 });
    const decoded = verifySessionToken(s.token);
    for (let ms = 20 * MIN; ms < ABSOLUTE_TIMEOUT_MS; ms += 20 * MIN) {
      assert.equal((await checkSession(decoded, { now: new Date(t0.getTime() + ms), active: true })).ok, true);
    }
    const end = await checkSession(decoded, { now: new Date(t0.getTime() + ABSOLUTE_TIMEOUT_MS), active: true });
    assert.deepEqual(end, { ok: false, reason: 'absolute' });
  });

  it('старый токен без идентификатора сессии и чужой идентификатор не принимаются', async () => {
    const s = await sessionFor({ id: 5, role: 'teacher' });
    const decoded = verifySessionToken(s.token);
    assert.equal((await checkSession({ ...decoded, sid: undefined })).reason, 'missing');
    assert.equal((await checkSession({ ...decoded, sid: 'x'.repeat(43) })).reason, 'missing');
    assert.equal((await checkSession({ ...decoded, id: 6 })).reason, 'missing');
  });

  it('новый вход в том же браузере закрывает прежнюю сессию', async () => {
    const first = await sessionFor({ id: 5, role: 'teacher' });
    const req = { cookies: { [SESSION_COOKIE]: first.token }, ip: '10.0.0.1', get: (h) => (h === 'user-agent' ? 'UA' : undefined) };
    const second = await sessionFor({ id: 5, role: 'teacher' }, { req });
    assert.equal((await checkSession(verifySessionToken(first.token))).reason, 'replaced');
    assert.equal((await checkSession(verifySessionToken(second.token))).ok, true);
    assert.equal(store.active(5)[0].ip, '10.0.0.1');
  });

  it('выход закрывает сессию на сервере, а не только стирает cookie', async () => {
    const s = await sessionFor({ id: 5, role: 'teacher' });
    const { cookies, res } = capture();
    await endSession({ cookies: { [SESSION_COOKIE]: s.token } }, res, 'logout');
    assert.equal(cookies[SESSION_COOKIE], null);
    assert.equal((await checkSession(verifySessionToken(s.token))).reason, 'logout');
  });

  it('закрыть все сессии пользователя, кроме текущей', async () => {
    const a = await sessionFor({ id: 5, role: 'teacher' });
    const b = await sessionFor({ id: 5, role: 'teacher' });
    const other = await sessionFor({ id: 6, role: 'teacher' });
    await revokeUserSessions(5, 'password', { except: b.sid });
    assert.equal((await checkSession(verifySessionToken(a.token))).reason, 'password');
    assert.equal((await checkSession(verifySessionToken(b.token))).ok, true);
    assert.equal((await checkSession(verifySessionToken(other.token))).ok, true);
  });
});

describe('Cookie и секрет подписи', () => {
  let prevEnv;
  beforeEach(() => {
    installMemorySessions();
    prevEnv = process.env.NODE_ENV;
  });
  afterEach(() => {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  });

  it('в production сессия в __Host-token: Secure, Path=/, без Domain', async () => {
    process.env.NODE_ENV = 'production';
    const { cookies, res } = capture();
    await issueSession(res, { id: 5, role: 'teacher' }, { mfa: true });
    assert.deepEqual(Object.keys(cookies), ['__Host-token']);
    const { value, options } = cookies['__Host-token'];
    assert.equal(options.secure, true);
    assert.equal(options.path, '/');
    assert.equal(options.domain, undefined);
    assert.equal(options.httpOnly, true);
    assert.equal(readSession({ cookies: { '__Host-token': value } })?.id, 5);
    assert.equal(readSession({ cookies: { token: value } }), null);
  });

  it('в production cookie второго шага — __Secure-mfa_pending только для /api/v1/auth', () => {
    process.env.NODE_ENV = 'production';
    const { cookies, res } = capture();
    issuePending(res, { id: 5 }, 'mfa');
    const { value, options } = cookies['__Secure-mfa_pending'];
    assert.equal(options.secure, true);
    assert.equal(options.path, '/api/v1/auth');
    assert.equal(readPending({ cookies: { '__Secure-mfa_pending': value } })?.id, 5);
  });

  it('при разработке на http://localhost имена без префикса', async () => {
    process.env.NODE_ENV = 'development';
    const { cookies, res } = capture();
    await issueSession(res, { id: 5, role: 'teacher' });
    assert.deepEqual(Object.keys(cookies), ['token']);
    assert.equal(cookies.token.options.secure, false);
  });

  it('секрет подписи: пустой, из примера, короткий и однообразный не принимаются', () => {
    assert.match(jwtSecretProblem(''), /не задан/);
    assert.match(jwtSecretProblem('change_this_to_a_long_random_string'), /\.env\.example/);
    assert.match(jwtSecretProblem('short-secret-123'), /короче 32 байт/);
    assert.match(jwtSecretProblem('ab'.repeat(20)), /однообразный/);
    assert.equal(jwtSecretProblem('Zq3vN8xK2pL9mR4tW7yB1cF6hJ0sD5gA'), null);
    assert.equal(jwtSecretProblem(crypto.randomBytes(48).toString('base64url')), null);
  });
});

describe('Проверка сессии в запросах', () => {
  let store; let srv; let clock;
  const user = { id: 5, role: 'teacher', twoFactorEnabled: false };

  before(async () => {
    clock = { t: Date.now() };
    const router = express.Router();
    router.get('/thing', makeAuthMiddleware(async (id) => (id === user.id ? user : null), { now: () => new Date(clock.t) }),
      (req, res) => res.json({ ok: true, user: req.user.id }));
    srv = await serveApp('/api', router);
  });
  after(() => srv.close());
  beforeEach(() => {
    store = installMemorySessions();
    clock.t = Date.now();
  });

  it('после 30 минут бездействия — 401 SESSION_EXPIRED с понятным текстом', async () => {
    const s = await sessionFor(user, { now: new Date(clock.t) });
    assert.equal((await srv.call('GET', '/thing', { token: s.token })).status, 200);
    clock.t += IDLE_TIMEOUT_MS + 1000;
    const res = await srv.call('GET', '/thing', { token: s.token, active: true });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'SESSION_EXPIRED');
    assert.equal(res.body.message, 'Ваша сессия истекла. Войдите заново.');
  });

  it('фоновые запросы не продлевают сессию, запросы с отметкой активности продлевают', async () => {
    const s = await sessionFor(user, { now: new Date(clock.t) });
    clock.t += 20 * MIN;
    assert.equal((await srv.call('GET', '/thing', { token: s.token })).status, 200);
    clock.t += 11 * MIN;
    assert.equal((await srv.call('GET', '/thing', { token: s.token })).status, 401);

    const s2 = await sessionFor(user, { now: new Date(clock.t) });
    clock.t += 20 * MIN;
    assert.equal((await srv.call('GET', '/thing', { token: s2.token, active: true })).status, 200);
    clock.t += 20 * MIN;
    assert.equal((await srv.call('GET', '/thing', { token: s2.token })).status, 200);
  });

  it('без cookie — 401 без кода истечения', async () => {
    const res = await srv.call('GET', '/thing');
    assert.equal(res.status, 401);
    assert.equal(res.body.code, undefined);
  });

  it('ошибка хранилища — 500, а не выход из системы', async () => {
    const s = await sessionFor(user, { now: new Date(clock.t) });
    store.find = async () => { throw new Error('база недоступна'); };
    assert.equal((await srv.call('GET', '/thing', { token: s.token })).status, 500);
  });
});

describe('Маршруты входа: /me, /session, /logout', () => {
  let store; let srv; let stubs;
  const user = { id: 5, role: 'teacher', email: 't@test.local', twoFactorEnabled: true };

  before(async () => { srv = await serveApp('/auth', authRouter); });
  after(() => srv.close());
  beforeEach(() => {
    store = installMemorySessions();
    stubs = createStubs();
    stubs.set(User, 'findByPk', async (id) => (Number(id) === user.id ? { ...user, toJSON() { return { ...user }; } } : null));
  });
  afterEach(() => stubs.restoreAll());

  it('/me после бездействия отвечает SESSION_EXPIRED, страница входа покажет текст', async () => {
    const s = await sessionFor(user, { mfa: true });
    assert.equal((await srv.call('GET', '/me', { token: s.token })).status, 200);
    store.active(5)[0].lastSeenAt = new Date(Date.now() - IDLE_TIMEOUT_MS - 1000);
    const res = await srv.call('GET', '/me', { token: s.token });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'SESSION_EXPIRED');
    assert.equal(res.body.message, 'Ваша сессия истекла. Войдите заново.');
  });

  it('/session сообщает остаток и не продлевает сессию без отметки активности', async () => {
    const s = await sessionFor(user, { mfa: true });
    const row = store.active(5)[0];
    row.lastSeenAt = new Date(Date.now() - 10 * MIN);
    const quiet = await srv.call('GET', '/session', { token: s.token });
    assert.equal(quiet.status, 200);
    assert.equal(quiet.body.idleTimeoutMs, IDLE_TIMEOUT_MS);
    assert.ok(Math.abs(quiet.body.idleRemainingMs - 20 * MIN) < 5000);
    const active = await srv.call('GET', '/session', { token: s.token, active: true });
    assert.ok(Math.abs(active.body.idleRemainingMs - IDLE_TIMEOUT_MS) < 5000);
  });

  it('самостоятельной регистрации нет: /register не существует', async () => {
    const res = await srv.call('POST', '/register', {
      body: { email: 'new@test.local', password: 'Пароль-2026-длинный', agreedToTerms: true }
    });
    assert.equal(res.status, 404);
  });

  it('/logout закрывает сессию: повтор старого cookie не пускает', async () => {
    const s = await sessionFor(user, { mfa: true });
    const out = await srv.call('POST', '/logout', { token: s.token, body: {} });
    assert.equal(out.status, 200);
    assert.ok(out.setCookie.some((c) => c.startsWith(`${SESSION_COOKIE}=;`)));
    const replay = await srv.call('GET', '/session', { token: s.token });
    assert.equal(replay.status, 401);
    assert.equal(replay.body.code, 'SESSION_EXPIRED');
    assert.match(replay.body.message, /вышли из системы/);
  });
});

describe('Смена пароля и роли закрывает сессии', () => {
  let store; let srv; let stubs; let people;

  before(async () => { srv = await serveApp('/users', usersRouter); });
  after(() => srv.close());
  beforeEach(() => {
    store = installMemorySessions();
    stubs = createStubs();
    const person = (data) => ({
      ...data,
      async save() {},
      toJSON() { const { save, toJSON, ...rest } = this; return rest; }
    });
    people = {
      1: person({ id: 1, role: 'admin', email: 'a@test.local', twoFactorEnabled: true }),
      5: person({ id: 5, role: 'teacher', email: 't@test.local', twoFactorEnabled: true, passwordHash: 'x' })
    };
    stubs.set(User, 'findByPk', async (id) => people[Number(id)] ?? null);
    stubs.set(User, 'count', async () => 2);
    stubs.set(AdminAuditLog, 'create', async (row) => row);
  });
  afterEach(() => stubs.restoreAll());

  it('администратор сбросил пароль — все сессии педагога закрыты, своя осталась', async () => {
    const adminSession = await sessionFor(people[1], { mfa: true });
    const t1 = await sessionFor(people[5], { mfa: true });
    const t2 = await sessionFor(people[5], { mfa: true });
    const res = await srv.call('PUT', '/5', { token: adminSession.token, body: { password: 'Новый-пароль-2026!' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(store.active(5).length, 0);
    assert.equal(store.active(1).length, 1);
    const kicked = await srv.call('GET', '/me', { token: t1.token });
    assert.equal(kicked.body.code, 'SESSION_EXPIRED');
    assert.match(kicked.body.message, /данные для входа/);
    assert.equal((await srv.call('GET', '/me', { token: t2.token })).status, 401);
  });

  it('свой пароль: закрыты другие сессии, текущая продолжает работать', async () => {
    people[5].passwordHash = await bcrypt.hash('Старый-пароль-2026', 4);
    const here = await sessionFor(people[5], { mfa: true });
    const elsewhere = await sessionFor(people[5], { mfa: true });
    const res = await srv.call('PUT', '/5', {
      token: here.token,
      body: { password: 'Новый-пароль-2026', currentPassword: 'Старый-пароль-2026' }
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await srv.call('GET', '/me', { token: here.token })).status, 200);
    assert.equal((await srv.call('GET', '/me', { token: elsewhere.token })).body.code, 'SESSION_EXPIRED');
  });

  it('смена роли закрывает сессии пользователя', async () => {
    const adminSession = await sessionFor(people[1], { mfa: true });
    await sessionFor(people[5], { mfa: true });
    const res = await srv.call('PUT', '/5', { token: adminSession.token, body: { role: 'employee' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(store.active(5).length, 0);
    assert.equal(store.active(1).length, 1);
  });

  it('правка имени сессии не трогает', async () => {
    const adminSession = await sessionFor(people[1], { mfa: true });
    await sessionFor(people[5], { mfa: true });
    const res = await srv.call('PUT', '/5', { token: adminSession.token, body: { firstName: 'Анна' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(store.active(5).length, 1);
  });
});
