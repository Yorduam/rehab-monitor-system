import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCadescomVerifier, resolveBackend, chainVerdict } from '../services/cryptoProVerifier.js';

const FAKE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-pycades');
const EMPTY_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const PYTHON = process.env.TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const pythonAvailable = (() => {
  const r = spawnSync(PYTHON, ['--version'], { encoding: 'utf8' });
  return r.status === 0 && /Python 3\.\d+/.test(`${r.stdout}${r.stderr}`);
})();

const certDer = crypto.randomBytes(64);
const certB64 = certDer.toString('base64');
const thumb = crypto.createHash('sha1').update(certDer).digest('hex').toUpperCase();

const verifierFor = (scenario, { signer = thumb, pythonPath = FAKE_DIR, python = PYTHON, revocation = 'online' } = {}) =>
  createCadescomVerifier({
    backend: 'pycades',
    python,
    revocation,
    timeoutMs: 20000,
    env: { ...process.env, PYTHONPATH: pythonPath, FAKE_PYCADES: scenario, FAKE_SIGNER_THUMB: signer }
  });

const verify = (scenario, opts) => verifierFor(scenario, opts).verify({
  content: Buffer.from('nonce').toString('base64'),
  signature: 'TUlJQg==',
  certificate: certB64,
  expectedThumbprint: thumb
});

describe('выбор способа проверки по платформе', () => {
  it('Windows — PowerShell, Linux — pycades, прочие — недоступно', () => {
    assert.equal(resolveBackend('win32', undefined), 'powershell');
    assert.equal(resolveBackend('linux', undefined), 'pycades');
    assert.equal(resolveBackend('darwin', undefined), null);
    assert.equal(resolveBackend('win32', 'pycades'), 'pycades');
    assert.equal(resolveBackend('linux', 'unknown'), 'pycades');
  });

  it('на неподдерживаемой платформе вход по ключу закрыт, а не пропущен', async () => {
    const v = createCadescomVerifier({ backend: null });
    const res = await v.verify({ content: 'x', signature: 'y', certificate: certB64, expectedThumbprint: thumb });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CSP_UNAVAILABLE');
  });

  it('статусы цепочки из Linux-скрипта переводятся в те же коды, что на Windows', () => {
    assert.equal(chainVerdict(true, ['NoError']), null);
    assert.equal(chainVerdict(false, ['NotTimeValid']), 'CERT_EXPIRED');
    assert.equal(chainVerdict(false, ['UntrustedRoot']), 'CERT_UNTRUSTED');
    assert.equal(chainVerdict(false, ['PartialChain']), 'CERT_UNTRUSTED');
    assert.equal(chainVerdict(false, ['RevocationStatusUnknown']), 'REVOCATION_UNAVAILABLE');
  });
});

describe('Linux: проверка через pycades', { skip: pythonAvailable ? false : `нет ${PYTHON}` }, () => {
  it('about: версия модуля и CSP', async () => {
    const res = await verifierFor('ok').about();
    assert.deepEqual(res, { ok: true, backend: 'pycades', plugin: '2.0.15000', csp: '5.0.13000' });
  });

  it('верная подпись привязанным сертификатом проходит', async () => {
    assert.deepEqual(await verify('ok'), { ok: true });
  });

  it('битая подпись отклоняется', async () => {
    const res = await verify('bad-signature');
    assert.equal(res.code, 'SIGNATURE_INVALID');
    assert.equal(res.detail.hresult, '0x80091004');
  });

  it('отозванный сертификат — CERT_REVOKED по коду ошибки КриптоПро', async () => {
    assert.equal((await verify('revoked')).code, 'CERT_REVOKED');
  });

  it('подписал не тот сертификат — CERT_MISMATCH', async () => {
    assert.equal((await verify('ok', { signer: 'AA'.repeat(20) })).code, 'CERT_MISMATCH');
  });

  it('несколько подписантов — отклоняется', async () => {
    assert.equal((await verify('two-signers')).code, 'SIGNATURE_INVALID');
  });

  it('нет доверенного корня — CERT_UNTRUSTED', async () => {
    assert.equal((await verify('untrusted')).code, 'CERT_UNTRUSTED');
  });

  it('просроченный сертификат — CERT_EXPIRED', async () => {
    assert.equal((await verify('expired')).code, 'CERT_EXPIRED');
  });

  it('не удалось проверить отзыв — REVOCATION_UNAVAILABLE', async () => {
    assert.equal((await verify('revocation-unknown')).code, 'REVOCATION_UNAVAILABLE');
    assert.equal((await verify('revocation-unknown', { revocation: 'offline' })).code, 'REVOCATION_UNAVAILABLE');
  });

  it('если нельзя задать флаги проверки — вход закрыт', async () => {
    assert.equal((await verify('checkflag-unsupported')).code, 'CERT_UNTRUSTED');
  });

  it('pycades не установлен — CSP_UNAVAILABLE', async () => {
    const res = await verify('ok', { pythonPath: EMPTY_DIR });
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.equal(res.detail.stage, 'com');
  });

  it('нет интерпретатора Python — CSP_UNAVAILABLE', async () => {
    const res = await verify('ok', { python: 'python-does-not-exist-2fa' });
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.equal(res.detail.stage, 'spawn');
  });

  it('если VerifyCades роняет процесс, подпись проверяется через Verify без цепочки и проходит', async () => {
    assert.deepEqual(await verify('abort-cades'), { ok: true });
  });

  it('если в pycades нет Verify, используется VerifyCades', async () => {
    assert.deepEqual(await verify('no-verify'), { ok: true });
  });

  it('аварийное завершение КриптоПро — CSP_UNAVAILABLE с шагом и выводом процесса', async () => {
    const res = await verify('abort-all');
    assert.equal(res.code, 'CSP_UNAVAILABLE');
    assert.ok(['crash', 'no-output'].includes(res.detail.stage), res.detail.stage);
    assert.equal(res.detail.lastStage, 'verify-signature-only');
    assert.match(String(res.detail.stderr), /Fatal Python error|Aborted/i);
  });

  it('процессу проверки задаётся локаль C.UTF-8, а не унаследованная', async () => {
    const v = createCadescomVerifier({
      backend: 'pycades',
      python: PYTHON,
      timeoutMs: 20000,
      env: { ...process.env, PYTHONPATH: FAKE_DIR, FAKE_PYCADES: 'needs-utf8-locale', FAKE_SIGNER_THUMB: thumb, LC_ALL: 'ru_RU.KOI8-R', LANG: 'ru_RU.KOI8-R' }
    });
    assert.deepEqual(await v.verify({ content: 'bm9uY2U=', signature: 'TUlJQg==', certificate: certB64, expectedThumbprint: thumb }), { ok: true });
  });

  it('самопроверка: ошибки подписи обрабатываются, падение VerifyCades видно отдельно', async () => {
    assert.equal((await verifierFor('ok').selfTest('auto')).ok, true);
    assert.equal((await verifierFor('abort-cades').selfTest('auto')).ok, true);
    const legacy = await verifierFor('abort-cades').selfTest('cades');
    assert.equal(legacy.ok, false);
    assert.equal(legacy.detail.lastStage, 'verify-cades');
    assert.equal((await verifierFor('no-verify').selfTest('signature-only')).unsupported, true);
  });

  it('проверка сертификата для привязки администратором', async () => {
    assert.deepEqual(await verifierFor('ok').checkCertificate(certDer), { ok: true, detail: { chainStatus: ['NoError'] } });
    const bad = await verifierFor('untrusted').checkCertificate(certDer);
    assert.equal(bad.code, 'CERT_UNTRUSTED');
  });
});
