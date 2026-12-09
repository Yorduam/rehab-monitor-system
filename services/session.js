import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export const secureCookies = () => process.env.NODE_ENV === 'production';
export const sessionCookieName = () => (secureCookies() ? '__Host-token' : 'token');
export const pendingCookieName = () => (secureCookies() ? '__Secure-mfa_pending' : 'mfa_pending');
export const MIN_JWT_SECRET_BYTES = 32;
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
export const TOUCH_INTERVAL_MS = 60 * 1000;
export const USER_ACTIVITY_HEADER = 'x-user-active';
export const PENDING_TTL_MS = 5 * 60 * 1000;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60 * 1000;

const PENDING_AUDIENCE = 'mfa-pending';
const PENDING_PATH = '/api/v1/auth';
const ALGORITHMS = ['HS256'];

const HIDDEN_USER_FIELDS = ['passwordHash', 'failedLoginCount', 'lockedUntil', 'certPem'];
export const USER_ATTRIBUTES_EXCLUDE = HIDDEN_USER_FIELDS;

const EXPIRED_MESSAGE = 'Ваша сессия истекла. Войдите заново.';
const LOST_MESSAGES = {
  logout: 'Вы вышли из системы. Войдите заново.',
  password: 'Сессия завершена: изменились данные для входа. Войдите заново.',
  role: 'Сессия завершена: изменилась роль учётной записи. Войдите заново.',
  '2fa': 'Сессия завершена: изменился ключ электронной подписи. Войдите заново.'
};

let store = null;

export const useSessionStore = (next) => {
  store = next;
};

const sessionStore = () => {
  if (!store) throw new Error('Хранилище сессий не подключено');
  return store;
};

const storeKey = (sid) => crypto.createHash('sha256').update(String(sid)).digest('base64url');

const PLACEHOLDER_SECRETS = new Set(['change_this_to_a_long_random_string']);

export function jwtSecretProblem(value = process.env.JWT_SECRET) {
  if (!value) return 'JWT_SECRET не задан';
  if (PLACEHOLDER_SECRETS.has(value)) return 'JWT_SECRET оставлен как в .env.example';
  if (Buffer.byteLength(value, 'utf8') < MIN_JWT_SECRET_BYTES) return `JWT_SECRET короче ${MIN_JWT_SECRET_BYTES} байт`;
  if (new Set(value).size < 10) return 'JWT_SECRET слишком однообразный';
  return null;
}

const secret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET не задан');
  return process.env.JWT_SECRET;
};

const baseCookie = () => ({
  httpOnly: true,
  secure: secureCookies(),
  sameSite: 'strict',
  path: '/'
});

export function toPublicUser(user) {
  const plain = typeof user?.toJSON === 'function' ? user.toJSON() : { ...user };
  for (const field of HIDDEN_USER_FIELDS) delete plain[field];
  return plain;
}

export function verifySessionToken(token) {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, secret(), { algorithms: ALGORITHMS });
    if (!decoded?.id || decoded.aud === PENDING_AUDIENCE) return null;
    return decoded;
  } catch {
    return null;
  }
}

export const readSession = (req) => verifySessionToken(req?.cookies?.[sessionCookieName()]);

export const isUserActive = (req) => req?.get?.(USER_ACTIVITY_HEADER) === '1';

export function issueSession(res, user, { mfa = false, req = null, now = new Date() } = {}) {
  const sid = crypto.randomBytes(32).toString('base64url');
  const token = jwt.sign(
    { id: user.id, role: user.role, mfa: mfa === true, sid },
    secret(),
    { expiresIn: Math.floor(ABSOLUTE_TIMEOUT_MS / 1000), algorithm: 'HS256' }
  );
  const previous = readSession(req)?.sid;
  const saved = Promise.all([
    sessionStore().create({
      id: storeKey(sid),
      userId: user.id,
      mfa: mfa === true,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + ABSOLUTE_TIMEOUT_MS),
      ip: String(req?.ip || '').slice(0, 64) || null,
      userAgent: String(req?.get?.('user-agent') || '').slice(0, 255) || null
    }),
    previous ? sessionStore().revoke(storeKey(previous), 'replaced', now) : null
  ]);
  res.cookie(sessionCookieName(), token, baseCookie());
  return saved.then(() => sid);
}

export async function checkSession(decoded, { active = false, now = new Date() } = {}) {
  if (!decoded?.sid) return { ok: false, reason: 'missing' };
  const sessions = sessionStore();
  const session = await sessions.find(storeKey(decoded.sid));
  if (!session || Number(session.userId) !== Number(decoded.id)) return { ok: false, reason: 'missing' };
  if (session.revokedAt) return { ok: false, reason: session.revokeReason || 'revoked' };

  const at = now.getTime();
  const expiresAt = new Date(session.expiresAt).getTime();
  let lastSeen = new Date(session.lastSeenAt).getTime();
  const ended = at >= expiresAt ? 'absolute' : at - lastSeen >= IDLE_TIMEOUT_MS ? 'idle' : null;
  if (ended) {
    await sessions.revoke(session.id, ended, now);
    return { ok: false, reason: ended };
  }
  if (active && at - lastSeen >= TOUCH_INTERVAL_MS) {
    await sessions.touch(session.id, now);
    lastSeen = at;
  }
  const idleEndsAt = Math.min(lastSeen + IDLE_TIMEOUT_MS, expiresAt);
  return {
    ok: true,
    sid: decoded.sid,
    idleTimeoutMs: IDLE_TIMEOUT_MS,
    idleRemainingMs: Math.max(0, idleEndsAt - at),
    absoluteRemainingMs: Math.max(0, expiresAt - at)
  };
}

export const sessionLostMessage = (reason) => LOST_MESSAGES[reason] || EXPIRED_MESSAGE;

export function sessionLost(res, reason) {
  res.set('Cache-Control', 'no-store');
  return res.status(401).json({ code: 'SESSION_EXPIRED', message: sessionLostMessage(reason) });
}

export async function revokeUserSessions(userId, reason, { except = null, now = new Date() } = {}) {
  await sessionStore().revokeUser(userId, reason, now, except ? storeKey(except) : null);
}

export async function endSession(req, res, reason = 'logout', now = new Date()) {
  const sid = readSession(req)?.sid;
  if (sid) await sessionStore().revoke(storeKey(sid), reason, now);
  clearSession(res);
}

export const PENDING_STAGES = ['mfa', 'enroll'];

export function issuePending(res, user, stage = 'mfa') {
  const token = jwt.sign(
    { id: user.id, stage: PENDING_STAGES.includes(stage) ? stage : 'mfa' },
    secret(),
    { expiresIn: Math.floor(PENDING_TTL_MS / 1000), audience: PENDING_AUDIENCE, algorithm: 'HS256' }
  );
  res.cookie(pendingCookieName(), token, { ...baseCookie(), maxAge: PENDING_TTL_MS, path: PENDING_PATH });
}

export function readPending(req) {
  const token = req.cookies?.[pendingCookieName()];
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, secret(), { algorithms: ALGORITHMS, audience: PENDING_AUDIENCE });
    if (!decoded?.id) return null;
    return { ...decoded, stage: PENDING_STAGES.includes(decoded.stage) ? decoded.stage : 'mfa' };
  } catch {
    return null;
  }
}

export const clearSession = (res) => res.clearCookie(sessionCookieName(), baseCookie());
export const clearPending = (res) => res.clearCookie(pendingCookieName(), { ...baseCookie(), path: PENDING_PATH });
