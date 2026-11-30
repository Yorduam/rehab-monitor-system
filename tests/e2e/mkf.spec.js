import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import { categoriesFor, blockProgress } from '../../src/utils/mkf.js';

const CSRF = crypto.randomBytes(32).toString('base64url');
const ADMIN = { id: 1, email: 'admin@test.local', role: 'admin', lastName: 'Админов', firstName: 'Олег' };
const RECIPIENT = { id: 65, lastName: 'Карпов', firstName: 'Илья', middleName: 'Иванович', birthDate: '2006-05-20', diagnosis: 'ДЦП' };
const AGE = '18+';

const json = (route, status, body, headers = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
const readBody = (req) => (req.postData() ? JSON.parse(req.postData()) : null);

function block(id, sessionId, profileKey, extra = {}) {
  return {
    id,
    diagnosticSessionId: sessionId,
    direction: { id, name: profileKey, profileKey },
    profileKey,
    specialistUserId: 2,
    specialistName: 'Иванова Анна',
    blockStatus: 'assigned',
    date: '2026-11-06',
    completedAt: null,
    isMine: false,
    canEdit: true,
    results: null,
    comment: null,
    resultsHidden: false,
    format: 'mkf',
    ...extra
  };
}

function view(s) {
  const blocks = s.blocks.map((b) => ({ ...b, progress: blockProgress(b.profileKey, b.results, AGE) }));
  const completed = blocks.filter((b) => b.blockStatus === 'completed').length;
  return {
    recipientId: RECIPIENT.id,
    recipient: RECIPIENT,
    age: 20,
    ageGroup: AGE,
    ageGroupLabel: '18 лет и старше',
    canDownloadProtocol: true,
    date: '2026-11-06',
    missingStages: [],
    canViewAll: true,
    canConclude: true,
    conclusion: null,
    hasBaseline: !!s.baseline,
    baseline: null,
    ...s,
    observation: s.kind !== 'primary',
    blocks,
    total: blocks.length,
    completed,
    fullyCompleted: blocks.length > 0 && completed === blocks.length,
    readyForConclusion: blocks.length > 0 && completed === blocks.length
  };
}

async function mockApi(page, sessions, extra = {}) {
  const api = { requests: [] };
  await page.route('**/api/**', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const body = readBody(req);
    api.requests.push({ method: req.method(), path, body });
    if (path === '/auth/csrf') return json(route, 200, { csrfToken: CSRF }, { 'set-cookie': `csrf_token=${CSRF}; Path=/; SameSite=Strict` });
    if (path === '/auth/me') return json(route, 200, ADMIN);
    if (path === `/recipients/${RECIPIENT.id}`) return json(route, 200, RECIPIENT);
    if (path === '/recipients') return json(route, 200, { data: [RECIPIENT] });
    if (path === '/schedule/sessions' && req.method() === 'GET') return json(route, 200, sessions.map(view));
    const patch = path.match(/^\/schedule\/assignments\/(\d+)$/);
    const complete = path.match(/^\/schedule\/assignments\/(\d+)\/complete$/);
    const find = (id) => sessions.flatMap((s) => s.blocks).find((b) => b.id === Number(id));
    if (patch && req.method() === 'PATCH') {
      const b = find(patch[1]);
      b.results = { ...body.results, ageGroup: AGE };
      return json(route, 200, { ...b });
    }
    if (complete) {
      const b = find(complete[1]);
      b.results = { ...body.results, ageGroup: AGE };
      b.blockStatus = 'completed';
      b.completedAt = new Date().toISOString();
      return json(route, 200, { assignment: { ...b }, session: {} });
    }
    const evalMatch = path.match(/^\/schedule\/sessions\/(\d+)\/evaluation$/);
    if (evalMatch && extra.preview) return json(route, 200, extra.preview);
    const concl = path.match(/^\/schedule\/sessions\/(\d+)\/conclusion$/);
    if (concl) {
      const s = sessions.find((x) => x.id === Number(concl[1]));
      s.status = 'completed';
      s.conclusion = { id: 1, verdict: body.verdict || null, summary: body.summary, recommendations: body.recommendations, evaluation: extra.storedEvaluation || null, authorName: 'Админов Олег', issuedAt: new Date().toISOString() };
      return json(route, 201, view(s));
    }
    return json(route, 200, req.method() === 'GET' ? [] : {});
  });
  return api;
}

test('первичная по МКФ: бланк АФК заполняется, сдаётся с целями и планом занятий', async ({ page }) => {
  const sessions = [{ id: 40, kind: 'primary', kindLabel: 'Первичная', kindTitle: 'Первичная (входящая) диагностика', status: 'in_progress', blocks: [block(400, 40, 'afk')] }];
  const api = await mockApi(page, sessions);
  await page.goto('/#/diagnostics?recipientId=65&sessionId=40');

  const stage = page.locator('#dg-stage-afk');
  await expect(stage.locator('.mkf-row')).toHaveCount(categoriesFor('afk', AGE).length);
  await expect(page.locator('.dg-eyebrow')).toContainText('Первичная (входящая) диагностика');

  const rows = stage.locator('.mkf-row');
  for (let i = 0; i < await rows.count(); i++) await rows.nth(i).getByRole('radio', { name: '2', exact: true }).click();
  await expect(stage.locator('.mkf-progress-text')).toContainText('Оценено 4 из 4');

  await stage.getByRole('button', { name: 'Сдать этап' }).click();
  await expect(stage.locator('.dg-errors')).toContainText('Укажите, сколько занятий');
  await expect(stage.locator('.dg-errors')).toContainText('хотя бы одну цель');
  expect(api.requests.some((r) => r.path.endsWith('/complete'))).toBe(false);

  await stage.getByRole('button', { name: 'Добавить цель' }).click();
  await stage.getByRole('textbox', { name: 'Цель 1' }).fill('Улучшить координацию движений');
  await stage.getByLabel('Сколько занятий планируется на курс').fill('12');
  await stage.getByRole('button', { name: 'Сдать этап' }).click();
  await expect(stage.locator('.dg-pill')).toHaveText('Сдан');

  const sent = api.requests.find((r) => r.path === '/schedule/assignments/400/complete').body.results;
  expect(sent.format).toBe('mkf-1');
  expect(Object.values(sent.scores)).toEqual([2, 2, 2, 2]);
  expect(sent.plannedSessions).toBe(12);
  expect(sent.goals).toHaveLength(1);
  expect(sent.goals[0].text).toBe('Улучшить координацию движений');
  expect(sent.goals[0].id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
});

test('повторная: динамика к первичной, статусы целей и расчёт K в заключении', async ({ page }) => {
  const baselineScores = Object.fromEntries(categoriesFor('afk', AGE).map((c) => [c.code, 2]));
  const baseline = { sessionId: 40, date: '2026-09-01', ageGroup: AGE, profiles: { afk: { scores: baselineScores, goals: [{ id: 'g1', text: 'Координация' }], plannedSessions: 12, specialists: ['Иванова Анна'] } } };
  const sessions = [{ id: 41, kind: 'final', kindLabel: 'Повторная', kindTitle: 'Повторная (контрольная) диагностика', status: 'in_progress', baseline, blocks: [block(410, 41, 'afk')] }];
  const preview = {
    R: { a: 4, b: 3, percent: 75, level: 'Высокий', points: 2 },
    C: { total: 1, achieved: 1, partial: 0, not: 0, points: 2, goals: [{ id: 'g1', text: 'Координация', status: 'achieved' }] },
    sessionsPlanned: 12,
    sessionsDoneAuto: 12,
    missingProfiles: [],
    baselineDate: '2026-09-01',
    baselineSessionId: 40
  };
  const api = await mockApi(page, sessions, { preview });
  await page.goto('/#/diagnostics?recipientId=65&sessionId=41');

  const stage = page.locator('#dg-stage-afk');
  await expect(stage.locator('.mkf-was')).toHaveCount(4);
  const rows = stage.locator('.mkf-row');
  await rows.nth(0).getByRole('radio', { name: '1', exact: true }).click();
  await rows.nth(1).getByRole('radio', { name: '3', exact: true }).click();
  await rows.nth(2).getByRole('radio', { name: '2', exact: true }).click();
  await rows.nth(3).getByRole('radio', { name: '0', exact: true }).click();
  await expect(rows.nth(0).locator('.mkf-dyn')).toHaveText('Лучше');
  await expect(rows.nth(1).locator('.mkf-dyn')).toHaveText('Хуже');
  await expect(rows.nth(2).locator('.mkf-dyn')).toHaveText('Без изм.');

  await stage.getByRole('button', { name: 'Сдать этап' }).click();
  await expect(stage.locator('.dg-errors')).toContainText('по каждой цели');
  await stage.locator('.mkf-goal-status').getByRole('radio', { name: 'Достигнута', exact: true }).click();
  await stage.getByRole('button', { name: 'Сдать этап' }).click();
  await expect(stage.locator('.dg-pill')).toHaveText('Сдан');
  const sent = api.requests.find((r) => r.path === '/schedule/assignments/410/complete').body.results;
  expect(sent.goals).toEqual([{ id: 'g1', text: 'Координация', status: 'achieved' }]);

  const fin = page.locator('#dg-stage-final');
  if (await fin.locator('.dg-stage-body').isHidden()) await fin.locator('.dg-stage-head').click();
  await expect(fin.locator('.mev-total-value')).toHaveText('—');
  await fin.getByLabel('Информирование').check();
  await fin.getByLabel('Консультирование').check();
  await fin.getByRole('radio', { name: /Частично удовлетворён/ }).click();
  await expect(fin.locator('.mev-total-value')).toHaveText('7');
  await expect(fin.locator('.mev-total-text')).toContainText('Курс результативен');

  await fin.getByLabel('Заключение', { exact: true }).fill('Курс завершён, есть положительная динамика');
  await fin.getByRole('button', { name: 'Выдать заключение' }).click();
  await expect.poll(() => api.requests.some((r) => r.path === '/schedule/sessions/41/conclusion')).toBe(true);
  const conclusion = api.requests.find((r) => r.path === '/schedule/sessions/41/conclusion').body;
  expect(conclusion.verdict).toBeUndefined();
  expect(conclusion.evaluation).toMatchObject({ informing: true, consulting: true, practice: true, satisfaction: 1 });
});
