import 'dotenv/config';
import fs from 'node:fs';
import { createCadescomVerifier } from '../services/cryptoProVerifier.js';
import { parseCertificate, fromPem } from '../services/cms.js';

const verifier = createCadescomVerifier();

const about = await verifier.about();
if (!about.ok) {
  console.log('✗ КриптоПро для проверки подписи недоступен:', JSON.stringify(about.detail));
  if (verifier.backend === 'pycades') {
    console.log('  Нужны КриптоПро CSP 5.0 для Linux (пакеты lsb-cprocsp-devel, cprocsp-legacy, cprocsp-pki-cades) и модуль pycades.');
    console.log(`  Python берётся из TWOFA_PYTHON (сейчас: ${process.env.TWOFA_PYTHON || 'python3'}); в нём должен выполняться "import pycades".`);
  } else if (verifier.backend === 'powershell') {
    console.log('  Нужны КриптоПро CSP 5.0 R2+ и КриптоПро ЭЦП Browser plug-in на этом сервере.');
  } else {
    console.log(`  Платформа ${process.platform} не поддерживается: проверка подписи работает на Windows и Linux.`);
  }
  process.exit(1);
}
console.log(`✓ CAdESCOM доступен (${about.backend}): модуль ${about.plugin}, CSP ${about.csp || 'версия не определена'}`);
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

const file = process.argv[2];
if (!file) {
  console.log('Чтобы проверить цепочку и отзыв: node scripts/check2faServer.js путь/к/сертификату.cer');
  process.exit(0);
}

const raw = fs.readFileSync(file);
const der = raw.toString('latin1').includes('BEGIN CERTIFICATE') ? fromPem(raw.toString('latin1')) : raw;
const cert = parseCertificate(der);
console.log(`Сертификат: ${cert.subject || '—'}, отпечаток ${cert.thumbprint}, до ${cert.notAfter.toLocaleDateString('ru-RU')}`);

const res = await verifier.checkCertificate(der);
if (res.ok) {
  console.log('✓ цепочка до доверенного корня построена, сертификат не отозван');
  process.exit(0);
}
console.log(`✗ ${res.code}`, JSON.stringify(res.detail || {}));
process.exit(1);
