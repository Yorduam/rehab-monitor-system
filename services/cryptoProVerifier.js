import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CmsError, parseSignedData, parseCertificate, signerMatches } from './cms.js';

const SCRIPT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cryptoPro');
const PS_SCRIPT_PATH = path.join(SCRIPT_DIR, 'verify.ps1');
const PY_SCRIPT_PATH = path.join(SCRIPT_DIR, 'verify.py');
const MAX_OUTPUT = 64 * 1024;
const MAX_STDERR = 4 * 1024;
const MAX_CRYPTCP_OUTPUT = 16 * 1024;
const UNAVAILABLE_STAGES = new Set(['timeout', 'spawn', 'output', 'no-output', 'crash', 'input']);
export const DEFAULT_CRYPTCP = '/opt/cprocsp/bin/amd64/cryptcp';
const BACKENDS = new Set(['powershell', 'pycades', 'cryptcp']);

const lastStageOf = (stderr) => {
  const marks = String(stderr || '').match(/^stage=([\w-]+)$/gm);
  return marks ? marks[marks.length - 1].slice('stage='.length) : null;
};

const stderrTail = (stderr) => String(stderr || '')
  .split(/\r?\n/)
  .filter((line) => line && !/^stage=/.test(line))
  .slice(-12)
  .join('\n')
  .slice(-1500) || null;

const HRESULT_CODES = new Map([
  ['0x80092010', 'CERT_REVOKED'],
  ['0x800B0101', 'CERT_EXPIRED'],
  ['0x80092012', 'REVOCATION_UNAVAILABLE'],
  ['0x80092013', 'REVOCATION_UNAVAILABLE'],
  ['0x800B0109', 'CERT_UNTRUSTED'],
  ['0x800B010A', 'CERT_UNTRUSTED'],
  ['0x800B010D', 'CERT_UNTRUSTED'],
  ['0x800B0111', 'CERT_UNTRUSTED'],
  ['0x800B0112', 'CERT_UNTRUSTED'],
  ['0x80040154', 'CSP_UNAVAILABLE'],
  ['0x800401F3', 'CSP_UNAVAILABLE'],
  ['0x8007007E', 'CSP_UNAVAILABLE']
]);

const CHAIN_RULES = [
  [['Revoked'], 'CERT_REVOKED'],
  [['NotTimeValid'], 'CERT_EXPIRED'],
  [['RevocationStatusUnknown', 'OfflineRevocation'], 'REVOCATION_UNAVAILABLE']
];

export function chainVerdict(valid, statuses = []) {
  const problems = statuses.filter((s) => s && s !== 'NoError');
  if (valid && !problems.length) return null;
  for (const [flags, code] of CHAIN_RULES) {
    if (problems.some((s) => flags.includes(s))) return code;
  }
  return 'CERT_UNTRUSTED';
}

export const hresultVerdict = (stage, hresult) =>
  HRESULT_CODES.get(String(hresult || '').toUpperCase().replace('0X', '0x')) ||
  (stage === 'com' ? 'CSP_UNAVAILABLE' : 'SIGNATURE_INVALID');

const CRYPTCP_CHAIN = 'CHAIN';

const CRYPTCP_CODES = new Map([
  ['0x200001F9', 'SIGNATURE_INVALID'],
  ['0x200001F8', 'SIGNATURE_INVALID'],
  ['0x200001F5', 'SIGNATURE_INVALID'],
  ['0x200001F6', 'SIGNATURE_INVALID'],
  ['0x20000194', 'SIGNATURE_INVALID'],
  ['0x20000067', 'SIGNATURE_INVALID'],
  ['0x80090006', 'SIGNATURE_INVALID'],
  ['0x80091004', 'SIGNATURE_INVALID'],
  ['0x80091007', 'SIGNATURE_INVALID'],
  ['0x8009310B', 'SIGNATURE_INVALID'],
  ['0x200001F7', 'CERT_MISMATCH'],
  ['0x8009100E', 'CERT_MISMATCH'],
  ['0x20000132', 'CERT_UNTRUSTED'],
  ['0x20000133', CRYPTCP_CHAIN]
]);

const hexCode = (value) => '0x' + String(value).slice(2).toUpperCase();

export function cryptcpVerdict({ exitCode, output }) {
  const text = String(output || '');
  const codes = [...text.matchAll(/\[ErrorCode:\s*(0x[0-9A-Fa-f]{8})\]/g)].map((m) => hexCode(m[1]));
  const errorCode = codes.length ? codes[codes.length - 1] : null;
  if (exitCode === 0 && (!errorCode || errorCode === '0x00000000')) return { ok: true, errorCode };
  const code = (errorCode && (CRYPTCP_CODES.get(errorCode) || HRESULT_CODES.get(errorCode))) || null;
  if (code !== CRYPTCP_CHAIN) return { ok: false, code: code === 'CSP_UNAVAILABLE' ? null : code, errorCode };
  const hint = [...text.matchAll(/0x[0-9A-Fa-f]{8}/g)]
    .map((m) => HRESULT_CODES.get(hexCode(m[0])))
    .find((c) => c && c !== 'CSP_UNAVAILABLE') || null;
  return { ok: false, code: CRYPTCP_CHAIN, hint, errorCode };
}

export function prepareDetached({ content, signature, certificate, expectedThumbprint }) {
  const data = Buffer.from(String(content || ''), 'base64');
  if (!data.length || data.toString('base64') !== content) return { ok: false, stage: 'input' };
  let cms;
  let cert;
  try {
    cms = parseSignedData(String(signature || ''));
    cert = parseCertificate(Buffer.from(String(certificate || ''), 'base64'));
  } catch (err) {
    if (err instanceof CmsError) return { ok: false, code: 'SIGNATURE_INVALID', detail: { stage: 'cms', message: err.message } };
    throw err;
  }
  if (!cms.detached || cms.signers.length !== 1) {
    return { ok: false, code: 'SIGNATURE_INVALID', detail: { stage: 'cms', signers: cms.signers.length, detached: cms.detached } };
  }
  if (cert.thumbprint !== String(expectedThumbprint || '').toUpperCase() || !signerMatches(cms, cert)) {
    return { ok: false, code: 'CERT_MISMATCH', detail: { stage: 'signer' } };
  }
  const sid = cms.signers[0];
  const embedded = cms.certificates.filter((c) => c.serialHex === sid.serialHex && c.issuerDer.equals(sid.issuerDer));
  if (embedded.some((c) => !c.der.equals(cert.der))) {
    return { ok: false, code: 'CERT_MISMATCH', detail: { stage: 'signer', embedded: embedded.length } };
  }
  return { ok: true, data, signatureDer: cms.der, cert };
}

const CRYPTCP_BANNER_RE = /CryptCP\s+([\d.]+)/i;
const outputTail = (output) => String(output || '').split(/\r?\n/).filter(Boolean).slice(-15).join('\n').slice(-2000) || null;

function createGate(max) {
  let active = 0;
  const queue = [];
  const release = () => {
    active--;
    const next = queue.shift();
    if (next) next();
  };
  return (task) => new Promise((resolve, reject) => {
    const start = () => {
      active++;
      Promise.resolve().then(task).then(resolve, reject).finally(release);
    };
    if (active < max) start();
    else queue.push(start);
  });
}

export function resolveBackend(platform = process.platform, forced = process.env.TWOFA_BACKEND) {
  if (BACKENDS.has(forced)) return forced;
  if (platform === 'win32') return 'powershell';
  if (platform === 'linux') return 'pycades';
  return null;
}

export function createCadescomVerifier({
  backend = resolveBackend(),
  powershell = process.env.TWOFA_POWERSHELL || 'powershell.exe',
  python = process.env.TWOFA_PYTHON || 'python3',
  cryptcp = process.env.TWOFA_CRYPTCP || DEFAULT_CRYPTCP,
  env = process.env,
  revocation = process.env.TWOFA_REVOCATION === 'offline' ? 'offline' : 'online',
  timeoutMs = Number(process.env.TWOFA_VERIFY_TIMEOUT_MS) || 25000,
  urlTimeoutSec = 10,
  maxParallel = 4,
  logger = null
} = {}) {
  const gate = createGate(maxParallel);
  const locale = env.TWOFA_LOCALE || 'C.UTF-8';
  let command = null;
  if (backend === 'powershell') {
    const encoded = Buffer.from(fs.readFileSync(PS_SCRIPT_PATH, 'utf8'), 'utf16le').toString('base64');
    command = [powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], env];
  } else if (backend === 'pycades' || backend === 'cryptcp') {
    command = [python, ['-B', PY_SCRIPT_PATH], {
      ...env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONFAULTHANDLER: '1',
      LC_ALL: locale,
      LANG: locale
    }];
  }
  const [cryptcpFile, ...cryptcpBaseArgs] = [].concat(cryptcp);
  const cryptcpEnv = { ...env, LC_ALL: locale, LANG: locale };

  const runCryptcp = (args) => gate(() => new Promise((resolve) => {
    let output = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const child = spawn(cryptcpFile, [...cryptcpBaseArgs, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: cryptcpEnv });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ stage: 'timeout', output });
    }, timeoutMs);
    const collect = (chunk) => { output = (output + chunk).slice(-MAX_CRYPTCP_OUTPUT); };
    child.on('error', (e) => finish({ stage: 'spawn', message: e.code || e.message }));
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('close', (exitCode, signal) => finish({ exitCode: exitCode ?? null, signal: signal || null, output }));
  }));

  const withTempFiles = async (files, task) => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'erp-2fa-'));
    try {
      const paths = {};
      for (const [name, bytes] of Object.entries(files)) {
        paths[name] = path.join(dir, name);
        await fs.promises.writeFile(paths[name], bytes, { mode: 0o600 });
      }
      return await task(paths);
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  };

  const run = (payload) => gate(() => new Promise((resolve) => {
    if (!command) {
      resolve({ ok: false, stage: 'com', hresult: null, platform: process.platform });
      return;
    }
    let out = '';
    let err = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const [file, args, childEnv] = command;
    const child = spawn(file, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: childEnv });
    const timer = setTimeout(() => {
      child.kill();
      finish({ ok: false, stage: 'timeout', lastStage: lastStageOf(err) });
    }, timeoutMs);
    child.on('error', (e) => finish({ ok: false, stage: 'spawn', message: e.code || e.message }));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.length > MAX_OUTPUT) child.kill();
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      err = (err + chunk).slice(-MAX_STDERR);
    });
    child.on('close', (exitCode, signal) => {
      try {
        finish(JSON.parse(out.trim()));
      } catch {
        finish({
          ok: false,
          stage: signal ? 'crash' : (out.trim() ? 'output' : 'no-output'),
          signal: signal || null,
          exitCode: exitCode ?? null,
          lastStage: lastStageOf(err),
          stderr: stderrTail(err)
        });
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ ...payload, revocation, timeoutSec: urlTimeoutSec }));
  }));

  const unavailable = (res) => {
    const detail = {
      backend,
      stage: res.stage,
      hresult: res.hresult ?? null,
      platform: res.platform ?? null,
      message: res.message ?? null
    };
    if (res.signal || res.exitCode != null || res.lastStage || res.stderr) {
      Object.assign(detail, {
        signal: res.signal ?? null,
        exitCode: res.exitCode ?? null,
        lastStage: res.lastStage ?? null,
        stderr: res.stderr ?? null
      });
    }
    if (res.errorCode !== undefined || res.output !== undefined) {
      Object.assign(detail, { errorCode: res.errorCode ?? null, output: outputTail(res.output) });
    }
    if (res.stage === 'crash' || res.stage === 'no-output' || res.stage === 'cryptcp') {
      logger?.error?.(detail, '2FA: процесс проверки подписи КриптоПро аварийно завершился');
    }
    return { ok: false, code: 'CSP_UNAVAILABLE', detail };
  };

  const certificateVerdict = async (der) => {
    const res = await run({ mode: 'cert', certificate: Buffer.from(der).toString('base64') });
    if (!res.ok) return unavailable(res);
    const code = chainVerdict(res.chainValid, res.chainStatus);
    return code
      ? { ok: false, code, detail: { chainStatus: res.chainStatus } }
      : { ok: true, detail: { chainStatus: res.chainStatus } };
  };

  const probeCryptcp = () => withTempFiles(
    { 'probe.bin': Buffer.from('AAAA', 'base64'), 'probe.bin.sgn': Buffer.from([0x30, 0x00]) },
    async (p) => {
      const res = await runCryptcp(['-verify', '-detached', '-verall', p['probe.bin'], p['probe.bin.sgn']]);
      const version = CRYPTCP_BANNER_RE.exec(res.output || '')?.[1] || null;
      if (res.stage) return { ok: false, version, detail: { stage: res.stage, message: res.message ?? null, output: outputTail(res.output) } };
      const verdict = cryptcpVerdict(res);
      if (!res.signal && verdict.errorCode && !verdict.ok) return { ok: true, version, errorCode: verdict.errorCode };
      return {
        ok: false,
        version,
        detail: { stage: verdict.ok ? 'selftest' : 'cryptcp', signal: res.signal, exitCode: res.exitCode, errorCode: verdict.errorCode, output: outputTail(res.output) }
      };
    }
  );

  const verifyWithCryptcp = async (input) => {
    const prepared = prepareDetached(input);
    if (!prepared.ok) return prepared.stage === 'input' ? unavailable({ stage: 'input' }) : prepared;
    const { data, signatureDer, cert } = prepared;
    const res = await withTempFiles(
      { 'challenge.bin': data, 'challenge.bin.sgn': signatureDer, 'signer.cer': cert.der },
      (p) => runCryptcp([
        '-verify', '-detached',
        '-f', p['signer.cer'], '-thumbprint', cert.thumbprint.toLowerCase(),
        '-errchain', ...(revocation === 'offline' ? ['-nonet'] : []),
        p['challenge.bin'], p['challenge.bin.sgn']
      ])
    );
    if (res.stage) return unavailable({ stage: res.stage, message: res.message, output: res.output });
    const verdict = cryptcpVerdict(res);
    if (!verdict.ok) {
      if (verdict.code === CRYPTCP_CHAIN) {
        if (verdict.hint) return { ok: false, code: verdict.hint, detail: { stage: 'chain', errorCode: verdict.errorCode } };
        const chain = await certificateVerdict(cert.der);
        if (!chain.ok) return { ...chain, detail: { ...chain.detail, stage: 'chain', errorCode: verdict.errorCode } };
        return { ok: false, code: 'CERT_UNTRUSTED', detail: { stage: 'chain', errorCode: verdict.errorCode } };
      }
      if (verdict.code) return { ok: false, code: verdict.code, detail: { stage: 'signature', errorCode: verdict.errorCode } };
      return unavailable({ stage: 'cryptcp', signal: res.signal, exitCode: res.exitCode, errorCode: verdict.errorCode, output: res.output });
    }
    const chain = await certificateVerdict(cert.der);
    if (!chain.ok) return { ...chain, detail: { ...chain.detail, stage: 'chain' } };
    return { ok: true };
  };

  return {
    name: 'cadescom',
    backend,

    async verify({ content, signature, certificate, expectedThumbprint }) {
      if (backend === 'cryptcp') return verifyWithCryptcp({ content, signature, certificate, expectedThumbprint });
      const res = await run({ mode: 'verify', content, signature, certificate });
      if (!res.ok) {
        if (UNAVAILABLE_STAGES.has(res.stage)) return unavailable(res);
        const code = res.stage === 'signers' ? 'SIGNATURE_INVALID' : hresultVerdict(res.stage, res.hresult);
        return { ok: false, code, detail: { stage: res.stage, hresult: res.hresult ?? null } };
      }
      const signer = String(res.signerThumbprint || '').toUpperCase();
      if (!signer || signer !== String(expectedThumbprint).toUpperCase()) {
        return { ok: false, code: 'CERT_MISMATCH', detail: { stage: 'signer' } };
      }
      const chainCode = chainVerdict(res.chainValid, res.chainStatus);
      if (chainCode) return { ok: false, code: chainCode, detail: { stage: 'chain', chainStatus: res.chainStatus } };
      return { ok: true };
    },

    checkCertificate: certificateVerdict,

    async about() {
      const res = await run({ mode: 'about' });
      if (!res.ok) return unavailable(res);
      const info = { ok: true, backend, plugin: res.plugin, csp: res.csp };
      if (backend === 'cryptcp') {
        const probe = await probeCryptcp();
        if (!probe.ok) return unavailable({ ...probe.detail, stage: probe.detail.stage === 'selftest' ? 'cryptcp' : probe.detail.stage });
        info.cryptcp = probe.version;
      }
      logger?.info?.(info, 'КриптоПро для проверки 2FA');
      return info;
    },

    async selfTest(method = 'auto') {
      if (backend === 'cryptcp') {
        const probe = await probeCryptcp();
        return probe.ok
          ? { ok: true, method: 'cryptcp', version: probe.version, errorCode: probe.errorCode }
          : { ok: false, method: 'cryptcp', version: probe.version, detail: probe.detail };
      }
      if (backend !== 'pycades') return { ok: true, skipped: true };
      const res = await run({ mode: 'selftest', method });
      if (res.ok && res.errorHandled) return { ok: true, method, hresult: res.hresult ?? null };
      if (res.stage === 'unsupported') return { ok: false, method, unsupported: true };
      return {
        ok: false,
        method,
        detail: {
          stage: res.stage,
          signal: res.signal ?? null,
          exitCode: res.exitCode ?? null,
          lastStage: res.lastStage ?? null,
          stderr: res.stderr ?? null,
          message: res.message ?? null
        }
      };
    }
  };
}
