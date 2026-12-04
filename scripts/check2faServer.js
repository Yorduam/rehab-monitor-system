import 'dotenv/config';
import fs from 'node:fs';
import { createCadescomVerifier, DEFAULT_CRYPTCP } from '../services/cryptoProVerifier.js';
import { parseCertificate, parseSignedData, fromPem } from '../services/cms.js';

const verifier = createCadescomVerifier();
const argv = process.argv.slice(2);
const option = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const positional = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));

const about = await verifier.about();
if (!about.ok) {
  console.log('✗ КриптоПро для проверки подписи недоступен:', JSON.stringify(about.detail));
  if (verifier.backend === 'cryptcp') {
    console.log(`  cryptcp берётся из TWOFA_CRYPTCP (сейчас: ${process.env.TWOFA_CRYPTCP || DEFAULT_CRYPTCP}); запускайте под тем же пользователем, что и сервер ERP.`);
    console.log(`  Цепочку и отзыв сертификата проверяет pycades: Python из TWOFA_PYTHON (сейчас: ${process.env.TWOFA_PYTHON || 'python3'}), в нём должен выполняться "import pycades".`);
  } else if (verifier.backend === 'pycades') {
    console.log('  Нужны КриптоПро CSP 5.0 для Linux (пакеты lsb-cprocsp-devel, cprocsp-legacy, cprocsp-pki-cades) и модуль pycades.');
    console.log(`  Python берётся из TWOFA_PYTHON (сейчас: ${process.env.TWOFA_PYTHON || 'python3'}); в нём должен выполняться "import pycades".`);
  } else if (verifier.backend === 'powershell') {
    console.log('  Нужны КриптоПро CSP 5.0 R2+ и КриптоПро ЭЦП Browser plug-in на этом сервере.');
  } else {
    console.log(`  Платформа ${process.platform} не поддерживается: проверка подписи работает на Windows и Linux.`);
  }
  process.exit(1);
}
if (about.backend === 'cryptcp') {
  console.log(`✓ подпись проверяет cryptcp ${about.cryptcp || '(версия не определена)'}, сертификаты — pycades ${about.plugin}, CSP ${about.csp || 'версия не определена'}`);
} else {
  console.log(`✓ CAdESCOM доступен (${about.backend}): модуль ${about.plugin}, CSP ${about.csp || 'версия не определена'}`);
}
console.log(`  проверка отзыва: ${process.env.TWOFA_REVOCATION === 'offline' ? 'offline (только локальные CRL)' : 'online (CRL/OCSP УЦ)'}`);

const crashText = (r) => {
  const d = r.detail || {};
  const parts = [d.signal ? `сигнал ${d.signal}` : null, d.exitCode != null ? `код выхода ${d.exitCode}` : null, d.lastStage ? `шаг ${d.lastStage}` : null];
  return parts.filter(Boolean).join(', ') || d.stage || 'неизвестно';
};

if (verifier.backend === 'pycades') {
  console.log(`  локаль процесса проверки: ${process.env.TWOFA_LOCALE || 'C.UTF-8'}`);
  const main = await verifier.selfTest('auto');
  const legacy = await verifier.selfTest('cades');
  if (legacy.ok) {
    console.log('  VerifyCades: ошибки подписи КриптоПро возвращает штатно');
  } else {
    console.log(`  VerifyCades: аварийно завершается при ошибке подписи (${crashText(legacy)}) — в этой сборке pycades им пользоваться нельзя`);
  }
  if (main.ok) {
    console.log('✓ проверка подписи: на заведомо неверную подпись КриптоПро отвечает ошибкой, процесс не падает');
  } else {
    console.log(`✗ проверка подписи аварийно завершается (${crashText(main)})`);
    if (main.detail?.stderr) console.log('  вывод процесса:\n' + main.detail.stderr.split('\n').map((l) => '    ' + l).join('\n'));
    console.log('  Что проверить:');
    console.log('  1) локаль: команда "locale -a" должна показывать C.utf8 (или задайте другую через TWOFA_LOCALE);');
    console.log('  2) pycades собран под ту же версию КриптоПро CSP и cprocsp-pki-cades, что установлены сейчас;');
    console.log('  3) запуск вручную: echo \'{"mode":"selftest"}\' | python3 services/cryptoPro/verify.py');
    process.exit(1);
  }
}

if (verifier.backend === 'cryptcp') {
  console.log(`  локаль процесса проверки: ${process.env.TWOFA_LOCALE || 'C.UTF-8'}`);
  const self = await verifier.selfTest();
  if (self.ok) {
    console.log(`✓ cryptcp: на заведомо неверную подпись отвечает кодом ${self.errorCode}, процесс не падает`);
  } else {
    console.log(`✗ cryptcp завершается без кода ошибки (${crashText(self)})`);
    if (self.detail?.output) console.log('  вывод cryptcp:\n' + self.detail.output.split('\n').map((l) => '    ' + l).join('\n'));
    process.exit(1);
  }
}

const file = positional[0];
const dataFile = option('--data');
const signatureFile = option('--signature');
if (!file) {
  console.log('Чтобы проверить цепочку и отзыв: node scripts/check2faServer.js путь/к/сертификату.cer');
  console.log('Чтобы проверить контрольную отсоединённую подпись: node scripts/check2faServer.js сертификат.cer --data файл --signature файл.sig');
  process.exit(0);
}

const raw = fs.readFileSync(file);
const der = raw.toString('latin1').includes('BEGIN CERTIFICATE') ? fromPem(raw.toString('latin1')) : raw;
const cert = parseCertificate(der);
console.log(`Сертификат: ${cert.subject || '—'}, отпечаток ${cert.thumbprint}, до ${cert.notAfter.toLocaleDateString('ru-RU')}`);

const res = await verifier.checkCertificate(der);
if (res.ok) {
  console.log('✓ цепочка до доверенного корня построена, сертификат не отозван');
} else {
  console.log(`✗ ${res.code}`, JSON.stringify(res.detail || {}));
  process.exit(1);
}

if (!dataFile && !signatureFile) process.exit(0);
if (!dataFile || !signatureFile) {
  console.log('✗ для контрольной подписи нужны оба параметра: --data и --signature');
  process.exit(1);
}

const data = fs.readFileSync(dataFile);
const sigRaw = fs.readFileSync(signatureFile);
let signature;
try {
  signature = parseSignedData(sigRaw[0] === 0x30 ? sigRaw : sigRaw.toString('latin1')).der.toString('base64');
} catch (err) {
  console.log(`✗ файл подписи не читается как PKCS#7/CAdES: ${err.message}`);
  process.exit(1);
}
const input = { content: data.toString('base64'), signature, certificate: der.toString('base64'), expectedThumbprint: cert.thumbprint };

const good = await verifier.verify(input);
console.log(good.ok
  ? '✓ контрольная подпись принята: подписант совпал с сертификатом, подпись верна'
  : `✗ контрольная подпись отклонена: ${good.code} ${JSON.stringify(good.detail || {})}`);

const tampered = Buffer.from(data.length ? data : Buffer.from([0]));
tampered[tampered.length - 1] ^= 0x01;
const bad = await verifier.verify({ ...input, content: tampered.toString('base64') });
console.log(bad.code === 'SIGNATURE_INVALID'
  ? '✓ те же данные с изменённым байтом отклонены: SIGNATURE_INVALID'
  : `✗ данные с изменённым байтом: ${bad.ok ? 'ПРИНЯТЫ — проверка не работает' : bad.code} ${JSON.stringify(bad.detail || {})}`);
process.exit(good.ok && bad.code === 'SIGNATURE_INVALID' ? 0 : 1);
