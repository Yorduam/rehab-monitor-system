import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCadescomVerifier, resolveBackend, cryptcpVerdict } from '../services/cryptoProVerifier.js';
import { makeCertificate, makeSignedData, seq, ctx, set, int, oid, dn, octet } from './helpers/asn1.js';
import { createFakes, startApp, Client } from './helpers/fakes.js';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const FAKE_CRYPTCP = path.join(FIXTURES, 'fake-cryptcp.mjs');
const FAKE_PYCADES = path.join(FIXTURES, 'fake-pycades');
const PYTHON = process.env.TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const pythonAvailable = (() => {
  const r = spawnSync(PYTHON, ['--version'], { encoding: 'utf8' });
  return r.status === 0 && /Python 3\.\d+/.test(`${r.stdout}${r.stderr}`);
})();

const cert = makeCertificate({ serial: '11AA22BB' });
const other = makeCertificate({ serial: '33CC44DD', sn: 'Петров', g: 'Пётр', cn: 'Петров Пётр' });
const certB64 = cert.der.toString('base64');
const thumb = crypto.createHash('sha1').update(cert.der).digest('hex').toUpperCase();
const nonce = crypto.randomBytes(32).toString('base64');
const signedBy = (c, opts = {}) => makeSignedData({ cert: c, ...opts }).toString('base64');

const verifierFor = (scenario, { pycades = 'ok', env = {}, revocation = 'online', cryptcp = [process.execPath, FAKE_CRYPTCP], timeoutMs = 20000 } = {}) =>
  createCadescomVerifier({
    backend: 'cryptcp',
    cryptcp,
    python: PYTHON,
    revocation,
    timeoutMs,
    env: {
      ...process.env,
      PYTHONPATH: FAKE_PYCADES,
      FAKE_PYCADES: pycades,
      FAKE_CRYPTCP: scenario,
      FAKE_CRYPTCP_DATA_B64: nonce,
      ...env
    }
  });

const verify = (scenario, opts = {}, input = {}) => verifierFor(scenario, opts).verify({
  content: nonce,
  signature: signedBy(cert),
  certificate: certB64,
  expectedThumbprint: thumb,
  ...input
});

describe('cryptcp: разбор результата', () => {
  it('успех только при коде 0, регистр кода не важен', () => {
    assert.equal(cryptcpVerdict({ exitCode: 0, output: '[ErrorCode: 0x00000000]' }).ok, true);
    assert.deepEqual(cryptcpVerdict({ exitCode: 249, output: '[ErrorCode: 0x200001f9]' }), { ok: false, code: 'SIGNATURE_INVALID', errorCode: '0x200001F9' });
    assert.equal(cryptcpVerdict({ exitCode: 0, output: '[ErrorCode: 0x200001F9]' }).ok, false);
    assert.equal(cryptcpVerdict({ exitCode: 1, output: '' }).code, null);
  });

  it('ошибка цепочки уточняется по системному коду из вывода', () => {
    const res = cryptcpVerdict({ exitCode: 51, output: 'revoked 0x80092010\n[ErrorCode: 0x20000133]' });
    assert.equal(res.code, 'CHAIN');
    assert.equal(res.hint, 'CERT_REVOKED');
  });

  it('незнакомый код не считается неверной подписью', () => {
    assert.equal(cryptcpVerdict({ exitCode: 1, output: '[ErrorCode: 0x20000325]' }).code, null);
  });

  it('способ проверки cryptcp выбирается через TWOFA_BACKEND', () => {
    assert.equal(resolveBackend('linux', 'cryptcp'), 'cryptcp');
  });
});

describe('Linux: проверка подписи через cryptcp', { skip: pythonAvailable ? false : `нет ${PYTHON}` }, () => {
  it('верная подпись привязанным сертификатом проходит', async () => {
    assert.deepEqual(await verify('ok'), { ok: true });
  });

  it('cryptcp получает точные байты запроса, сертификат из файла и строгую проверку цепочки', async () => {
    const record = path.join(os.tmpdir(), `fake-cryptcp-${process.pid}-${Date.now()}.json`);
    try {
      assert.deepEqual(await verify('ok', { env: { FAKE_CRYPTCP_RECORD: record } }), { ok: true });
      const args = JSON.parse(fs.readFileSync(record, 'utf8'));
      assert.deepEqual(args.slice(0, 2), ['-verify', '-detached']);
      assert.equal(args[args.indexOf('-thumbprint') + 1], thumb.toLowerCase());
      assert.ok(args.includes('-errchain'));
      assert.ok(!args.includes('-verall') && !args.includes('-nochain') && !args.includes('-norev'));
      assert.equal(fs.existsSync(path.dirname(args.at(-1))), false, 'временные файлы удалены');
    } finally {
      fs.rmSync(record, { force: true });
    }
  });

  it('изменённый запрос отклоняется как неверная подпись', async () => {
    const res = await verify('ok', {}, { content: crypto.randomBytes(32).toString('base64') });
    assert.equal(res.code, 'SIGNATURE_INVALID');
    assert.equal(res.detail.errorCode, '0x200001F9');
  });

  it('подпись другим сертификатом отклоняется до запуска cryptcp', async () => {
    const res = await verify('ok', { env: { FAKE_CRYPTCP_SIGNER: 'AA'.repeat(20) } }, { signature: signedBy(other) });
    assert.equal(res.code, 'CERT_MISMATCH');
    assert.equal(res.detail.stage, 'signer');
  });

  it('подменённый сертификат с теми же издателем и номером отклоняется', async () => {
    const forged = makeCertificate({ serial: '11AA22BB' });
    const res = await verify('ok', {}, { signature: signedBy(cert, { cert: forged, signer: cert }) });
    assert.equal(res.code, 'CERT_MISMATCH');
  });

  it('сертификат не совпадает с ожидаемым отпечатком — отказ', async () => {
    assert.equal((await verify('ok', {}, { expectedThumbprint: 'BB'.repeat(20) })).code, 'CERT_MISMATCH');
  });

  it('присоединённая подпись и несколько подписантов не принимаются', async () => {
    assert.equal((await verify('ok', {}, { signature: signedBy(cert, { detached: false }) })).code, 'SIGNATURE_INVALID');
    const signerInfo = (c) => seq(int('01'), seq(dn([['2.5.4.3', c.issuer]]), int(c.serial)), seq(oid('1.2.643.7.1.1.2.2')), seq(oid('1.2.643.7.1.1.1.1')), octet(crypto.randomBytes(64)));
    const two = seq(oid('1.2.840.113549.1.7.2'), ctx(0, seq(
      int('01'), set(seq(oid('1.2.643.7.1.1.2.2'))), seq(oid('1.2.840.113549.1.7.1')), ctx(0, cert.der), set(signerInfo(cert), signerInfo(cert))
    )));
    assert.equal((await verify('ok', {}, { signature: two.toString('base64') })).code, 'SIGNATURE_INVALID');
  });

  it('cryptcp отвечает «подпись не верна» — SIGNATURE_INVALID', async () => {
    assert.equal((await verify('bad-signature')).code, 'SIGNATURE_INVALID');
  });

  it('отозванный сертификат по выводу cryptcp — CERT_REVOKED', async () => {
    assert.equal((await verify('chain-revoked')).code, 'CERT_REVOKED');
  });

  it('цепочка не проверена — причина уточняется проверкой сертификата', async () => {
    assert.equal((await verify('chain-plain', { pycades: 'untrusted' })).code, 'CERT_UNTRUSTED');
    assert.equal((await verify('chain-plain', { pycades: 'revocation-unknown' })).code, 'REVOCATION_UNAVAILABLE');
    assert.equal((await verify('chain-plain', { pycades: 'ok' })).code, 'CERT_UNTRUSTED');
  });

  it('подпись верна, но сертификат не прошёл проверку отзыва — отказ', async () => {
    assert.equal((await verify('ok', { pycades: 'revocation-unknown' })).code, 'REVOCATION_UNAVAILABLE');
    assert.equal((await verify('ok', { pycades: 'expired' })).code, 'CERT_EXPIRED');
  });

  it('режим offline передаёт cryptcp флаг -nonet', async () => {
    const res = await verify('ok', { revocation: 'offline', env: { FAKE_CRYPTCP_EXPECT_NONET: '1' } });
    assert.deepEqual(res, { ok: true });
  });

  it('процессу задаётся локаль C.UTF-8', async () => {
    const res = await verify('needs-locale', { env: { LC_ALL: 'ru_RU.KOI8-R', LANG: 'ru_RU.KOI8-R' } });
    assert.deepEqual(res, { ok: true });
  });

  it('просроченная лицензия и незнакомые коды — CSP_UNAVAILABLE с выводом cryptcp', async () => {
    const license = await verify('license');
    assert.equal(license.code, 'CSP_UNAVAILABLE');
    assert.equal(license.detail.errorCode, '0x20000325');
    const unknown = await verify('unknown');
    assert.equal(unknown.code, 'CSP_UNAVAILABLE');
    assert.match(unknown.detail.output, /ErrorCode: 0x2000abcd/);
  });

  it('cryptcp упал без кода ошибки — CSP_UNAVAILABLE', async () => {
    const res = await verify('crash');
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.equal(res.detail.exitCode, 139);
  });

  it('cryptcp не установлен — CSP_UNAVAILABLE', async () => {
    const res = await verify('ok', { cryptcp: path.join(FIXTURES, 'cryptcp-does-not-exist') });
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.equal(res.detail.stage, 'spawn');
  });

  it('cryptcp завис — CSP_UNAVAILABLE по таймауту', async () => {
    const res = await verify('hang', { timeoutMs: 1500 });
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.equal(res.detail.stage, 'timeout');
  });

  it('about и самопроверка показывают версию cryptcp', async () => {
    const about = await verifierFor('ok').about();
    assert.equal(about.ok, true);
    assert.equal(about.backend, 'cryptcp');
    assert.equal(about.cryptcp, '5.0');
    const self = await verifierFor('ok').selfTest();
    assert.deepEqual(self, { ok: true, method: 'cryptcp', version: '5.0', errorCode: '0x200001F5' });
    const broken = await verifierFor('probe-crash').selfTest();
    assert.equal(broken.ok, false);
    assert.equal((await verifierFor('probe-crash').about()).code, 'CSP_UNAVAILABLE');
  });

  it('проверка сертификата для привязки администратором идёт как раньше', async () => {
    assert.equal((await verifierFor('ok').checkCertificate(cert.der)).ok, true);
    assert.equal((await verifierFor('ok', { pycades: 'untrusted' }).checkCertificate(cert.der)).code, 'CERT_UNTRUSTED');
  });
});

describe('стенд: привязка и вход по ЭП через cryptcp', { skip: pythonAvailable ? false : `нет ${PYTHON}` }, () => {
  const employee = { id: 2, role: 'employee' };
  const signNonce = (c, nonceB64) => makeSignedData({
    cert: c,
    signatureValue: Buffer.concat([
      crypto.createHash('sha256').update(Buffer.concat([Buffer.from(nonceB64, 'base64'), c.der])).digest(),
      Buffer.alloc(32)
    ])
  }).toString('base64');
  let fakes;
  let app;

  beforeEach(async () => {
    fakes = createFakes();
    fakes.users.set(2, {
      id: 2, email: 'employee@test.local', role: 'employee', passwordHash: 'hash:secret-2',
      failedLoginCount: 0, lockedUntil: null, twoFactorEnabled: false,
      certThumbprint: null, certPem: null, certSubject: null, certValidTo: null, twoFactorBoundAt: null
    });
    const verifier = createCadescomVerifier({
      backend: 'cryptcp',
      cryptcp: [process.execPath, FAKE_CRYPTCP],
      python: PYTHON,
      timeoutMs: 20000,
      env: { ...process.env, PYTHONPATH: FAKE_PYCADES, FAKE_PYCADES: 'ok', FAKE_CRYPTCP: 'ok', FAKE_CRYPTCP_DATA_B64: '' }
    });
    app = await startApp({ ...fakes.deps, verifier });
  });

  afterEach(() => app.close());

  it('привязка и вход той же ЭП проходят, изменённый запрос и чужой сертификат отклоняются', async () => {
    const session = new Client(app.base).asSession(employee);
    const bindStart = await session.post('/bind/start', { currentPassword: 'secret-2' });
    assert.equal(bindStart.status, 200);
    const bound = await session.post('/bind/confirm', { challengeId: bindStart.body.challengeId, signature: signNonce(cert, bindStart.body.nonce) });
    assert.equal(bound.status, 200, JSON.stringify(bound.body));
    assert.equal(fakes.users.get(2).certThumbprint, thumb);

    const login = new Client(app.base).asPending(employee);
    const start = await login.post('/start');
    assert.equal(start.body.thumbprint, thumb);
    const ok = await login.post('/verify', { challengeId: start.body.challengeId, signature: signNonce(cert, start.body.nonce) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(login.jar.has('token'));

    const tampered = new Client(app.base).asPending(employee);
    const t = await tampered.post('/start');
    const bad = await tampered.post('/verify', { challengeId: t.body.challengeId, signature: signNonce(cert, crypto.randomBytes(32).toString('base64')) });
    assert.equal(bad.status, 401);
    assert.equal(bad.body.code, 'SIGNATURE_INVALID');
    assert.equal(tampered.jar.has('token'), false);

    const stranger = new Client(app.base).asPending(employee);
    const s = await stranger.post('/start');
    const foreign = await stranger.post('/verify', { challengeId: s.body.challengeId, signature: signNonce(other, s.body.nonce) });
    assert.equal(foreign.status, 401);
    assert.equal(foreign.body.code, 'CERT_MISMATCH');
    assert.equal(stranger.jar.has('token'), false);
  });
});
