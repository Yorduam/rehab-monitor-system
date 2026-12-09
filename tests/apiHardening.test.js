import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { once } from 'node:events';
import http from 'node:http';
import { securityHeaders, noStore, apiNotFound } from '../middleware/securityHeaders.js';
import { genRequestId, requestId, REQUEST_ID_HEADER } from '../middleware/requestId.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createAuthLimiter } from '../middleware/rateLimiter.js';
import { maskQuery, requestSerializer } from '../config/logger.js';
import { generateDocument } from '../services/documentGenerator.js';
import { buildScanFileName } from '../services/scanFileName.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function buildApp(logLines) {
  const logger = pino({ level: 'info' }, { write: (line) => logLines.push(JSON.parse(line)) });
  const app = express();
  app.use(pinoHttp({ logger, genReqId: genRequestId, serializers: { req: requestSerializer } }));
  app.use(requestId);
  app.use(securityHeaders);
  app.use('/api', noStore);
  app.use(express.json());
  app.get('/api/ok', (req, res) => res.json({ ok: true, requestId: req.requestId }));
  app.get('/api/boom', () => { throw new Error('внутренняя деталь: SELECT * FROM Users'); });
  app.post('/api/echo', (req, res) => res.json(req.body));
  app.use('/api', apiNotFound);
  app.use(errorHandler);
  return app;
}

describe('Заголовки безопасности и ошибки API', () => {
  const logLines = [];
  let srv;

  before(async () => { srv = await listen(buildApp(logLines)); });
  after(() => srv.close());

  it('ответ API запрещает встраивание, кэширование и угадывание типа', async () => {
    const res = await fetch(`${srv.base}/api/ok`);
    assert.equal(res.status, 200);
    const csp = res.headers.get('content-security-policy');
    for (const part of ["default-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) {
      assert.ok(csp.includes(part), `в CSP нет ${part}: ${csp}`);
    }
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.match(res.headers.get('content-type'), /^application\/json; charset=utf-8$/);
  });

  it('неизвестный адрес API отвечает JSON 404, а не HTML-страницей', async () => {
    const res = await fetch(`${srv.base}/api/nothing-here`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal((await res.json()).code, 'NOT_FOUND');
  });

  it('TRACE не обрабатывается', async () => {
    const status = await new Promise((resolve, reject) => {
      const req = http.request(`${srv.base}/api/ok`, { method: 'TRACE' }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(status, 404);
  });

  it('номер запроса выдаёт сервер, подставить свой клиент не может', async () => {
    const res = await fetch(`${srv.base}/api/ok`, { headers: { 'X-Request-Id': 'attacker-chosen-id-123' } });
    const header = res.headers.get(REQUEST_ID_HEADER);
    assert.match(header, UUID_RE);
    assert.equal((await res.json()).requestId, header);
    assert.notEqual(header, 'attacker-chosen-id-123');
    const completed = logLines.find((l) => l.req?.id === header);
    assert.ok(completed, 'запрос не попал в журнал под серверным номером');
  });

  it('непредвиденная ошибка: общий текст и номер запроса, без подробностей', async () => {
    const res = await fetch(`${srv.base}/api/boom?search=${encodeURIComponent('Иванов')}`);
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.requestId, res.headers.get(REQUEST_ID_HEADER));
    assert.match(body.requestId, UUID_RE);
    assert.ok(!JSON.stringify(body).includes('SELECT'));
    assert.ok(!JSON.stringify(body).includes('stack'));

    const entry = logLines.find((l) => l.msg === 'ошибка обработки запроса' && l.requestId === body.requestId);
    assert.ok(entry, 'ошибка не записана в журнал с номером запроса');
    assert.equal(entry.err.message, 'внутренняя деталь: SELECT * FROM Users');
    assert.equal(entry.url, '/api/boom?search=…');
    assert.ok(!JSON.stringify(logLines).includes('Иванов'), 'поисковый запрос с ФИО попал в журнал');
  });

  it('повреждённое тело запроса — 400 с понятным текстом', async () => {
    const res = await fetch(`${srv.base}/api/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken": '
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.message, /повреждён/);
    assert.match(body.requestId, UUID_RE);
  });
});

describe('Генератор документов: тип только из своего списка', () => {
  for (const docType of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', ['pdn'], { a: 1 }]) {
    it(`отклоняет ${JSON.stringify(docType)} с кодом 400`, () => {
      assert.throws(() => generateDocument(docType, {}), (err) => err.status === 400 && /Неизвестный тип/.test(err.message));
    });
  }

  it('известный тип по-прежнему собирается', () => {
    const out = generateDocument('pdn', { rLast: 'Иванов', rBirth: '2015-01-01' });
    assert.ok(Buffer.isBuffer(out.buffer) && out.buffer.length > 0);
  });
});

describe('Имя сохранённого скана', () => {
  const base = {
    recipientId: 7, lastName: 'Иванов', firstName: 'Пётр', docTypeName: 'Паспорт',
    uploadedAt: new Date(2026, 11, 7, 10, 5, 3)
  };

  it('расширение берётся из определённого по содержимому типа, а не из имени', () => {
    assert.equal(buildScanFileName({ ...base, originalName: 'scan.exe', mimeType: 'application/pdf' }),
      '7_Иванов Пётр_Паспорт_2026-12-07_10-05-03.pdf');
    assert.equal(buildScanFileName({ ...base, originalName: 'photo.html', mimeType: 'image/png' }),
      '7_Иванов Пётр_Паспорт_2026-12-07_10-05-03.png');
  });

  it('без типа поведение прежнее', () => {
    assert.equal(buildScanFileName({ ...base, originalName: 'scan.PDF' }),
      '7_Иванов Пётр_Паспорт_2026-12-07_10-05-03.pdf');
  });
});

describe('Маскирование адреса в журнале', () => {
  it('значения параметров скрыты, имена оставлены', () => {
    assert.equal(maskQuery('/api/v1/recipients?search=Иванов&page=2'), '/api/v1/recipients?search=…&page=…');
    assert.equal(maskQuery('/api/v1/recipients'), '/api/v1/recipients');
    assert.equal(maskQuery('/api/v1/recipients?'), '/api/v1/recipients');
    assert.equal(maskQuery('/x?a=1&a=2'), '/x?a=…');
  });

  it('сериализатор запроса не пишет query', () => {
    const out = requestSerializer({ id: '1', method: 'GET', url: '/a?q=секрет', query: { q: 'секрет' } });
    assert.equal(out.url, '/a?q=…');
    assert.equal(out.query, undefined);
  });
});

describe('Лимит неудачных попыток входа', () => {
  let srv;

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/login', createAuthLimiter({ limit: 3 }));
    app.post('/login', (req, res) => (req.body?.ok === true
      ? res.json({ ok: true })
      : res.status(401).json({ message: 'Неверный e-mail или пароль' })));
    srv = await listen(app);
  });
  after(() => srv.close());

  const attempt = (ok) => fetch(`${srv.base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok })
  });

  it('успешные входы не расходуют лимит, неудачные — блокируются после порога', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await attempt(true)).status, 200);
    for (let i = 0; i < 3; i++) assert.equal((await attempt(false)).status, 401);
    const blocked = await attempt(false);
    assert.equal(blocked.status, 429);
    const body = await blocked.json();
    assert.equal(body.code, 'RATE_LIMITED');
    assert.match(body.message, /попыток входа/);
    assert.ok(blocked.headers.get('ratelimit') || blocked.headers.get('ratelimit-limit'));
    assert.equal((await attempt(true)).status, 429);
  });
});
