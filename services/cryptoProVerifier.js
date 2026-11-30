import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cryptoPro');
const PS_SCRIPT_PATH = path.join(SCRIPT_DIR, 'verify.ps1');
const PY_SCRIPT_PATH = path.join(SCRIPT_DIR, 'verify.py');
const MAX_OUTPUT = 64 * 1024;
const MAX_STDERR = 4 * 1024;
const UNAVAILABLE_STAGES = new Set(['timeout', 'spawn', 'output', 'no-output', 'crash', 'input']);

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
  if (forced === 'powershell' || forced === 'pycades') return forced;
  if (platform === 'win32') return 'powershell';
  if (platform === 'linux') return 'pycades';
  return null;
}

export function createCadescomVerifier({
  backend = resolveBackend(),
  powershell = process.env.TWOFA_POWERSHELL || 'powershell.exe',
  python = process.env.TWOFA_PYTHON || 'python3',
  env = process.env,
  revocation = process.env.TWOFA_REVOCATION === 'offline' ? 'offline' : 'online',
  timeoutMs = Number(process.env.TWOFA_VERIFY_TIMEOUT_MS) || 25000,
  urlTimeoutSec = 10,
  maxParallel = 4,
  logger = null
} = {}) {
  const gate = createGate(maxParallel);
  let command = null;
  if (backend === 'powershell') {
    const encoded = Buffer.from(fs.readFileSync(PS_SCRIPT_PATH, 'utf8'), 'utf16le').toString('base64');
    command = [powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], env];
  } else if (backend === 'pycades') {
    const locale = env.TWOFA_LOCALE || 'C.UTF-8';
    command = [python, ['-B', PY_SCRIPT_PATH], {
      ...env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONFAULTHANDLER: '1',
      LC_ALL: locale,
      LANG: locale
    }];
  }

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
    if (res.stage === 'crash' || res.stage === 'no-output') {
      logger?.error?.(detail, '2FA: процесс проверки подписи КриптоПро аварийно завершился');
    }
    return { ok: false, code: 'CSP_UNAVAILABLE', detail };
  };

  return {
    name: 'cadescom',
    backend,

    async verify({ content, signature, certificate, expectedThumbprint }) {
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

    async checkCertificate(der) {
      const res = await run({ mode: 'cert', certificate: Buffer.from(der).toString('base64') });
      if (!res.ok) return unavailable(res);
      const code = chainVerdict(res.chainValid, res.chainStatus);
      return code
        ? { ok: false, code, detail: { chainStatus: res.chainStatus } }
        : { ok: true, detail: { chainStatus: res.chainStatus } };
    },

    async about() {
      const res = await run({ mode: 'about' });
      if (!res.ok) return unavailable(res);
      logger?.info?.({ backend, plugin: res.plugin, csp: res.csp }, 'КриптоПро для проверки 2FA');
      return { ok: true, backend, plugin: res.plugin, csp: res.csp };
    },

    async selfTest(method = 'auto') {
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
