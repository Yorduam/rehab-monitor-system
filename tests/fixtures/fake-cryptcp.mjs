import fs from 'node:fs';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const scenario = process.env.FAKE_CRYPTCP || 'ok';

const finish = (lines, code) => {
  process.stdout.write([
    'CryptCP 5.0 (c) "Crypto-Pro", 2002-2024.',
    'Command prompt Utility for file signature and encryption.',
    ...lines,
    `[ErrorCode: ${code}]`,
    ''
  ].join('\n'));
  process.exit(code === '0x00000000' ? 0 : Number.parseInt(code, 16) & 0xff);
};
const valueOf = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

if (process.env.FAKE_CRYPTCP_RECORD) fs.writeFileSync(process.env.FAKE_CRYPTCP_RECORD, JSON.stringify(args));

if (args[0] !== '-verify' || args[1] !== '-detached') finish(['Указан неизвестный ключ'], '0x200000c9');
const [dataFile, sigFile] = args.slice(-2);
const signature = fs.readFileSync(sigFile);

if (args.includes('-verall')) {
  if (scenario === 'probe-crash') process.exit(139);
  if (signature.length === 2 && signature[0] === 0x30) finish(['Ошибка: Содержимое файла - не подписанное сообщение.'], '0x200001f5');
  finish(['Signature verified.'], '0x00000000');
}

if (scenario === 'hang') setTimeout(() => {}, 60000);
else {
  if (scenario === 'needs-locale' && process.env.LC_ALL !== 'C.UTF-8') process.exit(134);
  if (!args.includes('-errchain') || args.includes('-nochain') || args.includes('-norev')) finish(['chain flags'], '0x200000ce');
  if (args.includes('-nonet') !== (process.env.FAKE_CRYPTCP_EXPECT_NONET === '1')) finish(['nonet flag'], '0x200000ce');
  if (sigFile !== `${dataFile}.sgn` || signature[0] !== 0x30) finish(['message file'], '0x200000d3');

  const certFile = valueOf('-f');
  const thumbprint = crypto.createHash('sha1').update(fs.readFileSync(certFile)).digest('hex');
  if (valueOf('-thumbprint') !== thumbprint) finish(['Сертификаты не найдены.'], '0x2000012d');

  const data = fs.readFileSync(dataFile);
  const matches = process.env.FAKE_CRYPTCP_DATA_B64
    ? data.equals(Buffer.from(process.env.FAKE_CRYPTCP_DATA_B64, 'base64'))
    : signature.includes(crypto.createHash('sha256').update(Buffer.concat([data, fs.readFileSync(certFile)])).digest());
  if (!matches) finish(['Ошибка: Подпись не верна.'], '0x200001f9');
  if ((process.env.FAKE_CRYPTCP_SIGNER || thumbprint).toLowerCase() !== thumbprint) {
    finish(['Подпись не будет проверена, так как данный сертификат не удовлетворяет КПС.'], '0x200001f9');
  }

  switch (scenario) {
    case 'bad-signature': finish(['Ошибка: Подпись не верна.'], '0x200001f9'); break;
    case 'chain-revoked': finish(['Цепочка сертификатов не проверена.', 'The certificate is revoked. 0x80092010'], '0x20000133'); break;
    case 'chain-plain': finish(['Цепочка сертификатов не проверена.'], '0x20000133'); break;
    case 'license': finish(['Лицензия просрочена.'], '0x20000325'); break;
    case 'unknown': finish(['Неизвестная ошибка.'], '0x2000abcd'); break;
    case 'crash': process.stdout.write('Signature verifying...\n'); process.exit(139); break;
    default: finish(['Signer: Тестовый подписант', 'Signature verified.'], '0x00000000');
  }
}
