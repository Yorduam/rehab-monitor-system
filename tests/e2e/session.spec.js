import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';

const USER = { id: 7, email: 'teacher@test.local', role: 'teacher', firstName: 'Анна', lastName: 'Иванова' };
const CSRF = crypto.randomBytes(32).toString('base64url');
const EXPIRED = 'Ваша сессия истекла. Войдите заново.';
const IDLE_MS = 30 * 60 * 1000;

const json = (route, status, body, headers = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });

async function mockApi(page, { me = 'authed' } = {}) {
  const api = { requests: [], me, lastActiveAt: 0, now: () => 0 };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const active = req.headers()['x-user-active'] === '1';
    api.requests.push({ method: req.method(), path, active });

    if (path === '/auth/csrf') {
      return json(route, 200, { csrfToken: CSRF }, { 'set-cookie': `csrf_token=${CSRF}; Path=/; SameSite=Strict` });
    }
    if (path === '/auth/me') {
      if (api.me === 'authed') return json(route, 200, USER);
      if (api.me === 'expired') return json(route, 401, { code: 'SESSION_EXPIRED', message: EXPIRED });
      return json(route, 401, { message: 'Вы не вошли в систему' });
    }
    if (path === '/auth/logout') {
      api.me = 'guest';
      return json(route, 200, { message: 'Вы вышли из системы' });
    }
    if (path === '/auth/session') {
      const now = await page.evaluate(() => Date.now());
      if (active) api.lastActiveAt = now;
      const remaining = api.lastActiveAt + IDLE_MS - now;
      if (remaining <= 0) return json(route, 401, { code: 'SESSION_EXPIRED', message: EXPIRED });
      return json(route, 200, { idleTimeoutMs: IDLE_MS, idleRemainingMs: remaining, absoluteRemainingMs: 6 * 3600 * 1000 });
    }
    return json(route, 200, req.method() === 'GET' ? [] : {});
  });
  return api;
}

const start = async (page, api) => {
  await page.clock.install({ time: new Date('2026-12-07T09:00:00+03:00') });
  await page.goto('/');
  await expect(page.locator('.sidebar-teacher')).toBeVisible();
  api.lastActiveAt = await page.evaluate(() => Date.now());
};

test('30 минут без действий — экран входа с текстом «сессия истекла»', async ({ page }) => {
  const api = await mockApi(page);
  await start(page, api);

  await page.clock.runFor('29:00');
  await expect(page.locator('.sidebar-teacher')).toBeVisible();
  expect(api.requests.filter((r) => r.path === '/auth/session')).toHaveLength(0);

  await page.clock.runFor('01:30');
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('.lg-notice')).toHaveText(EXPIRED);
  await expect(page.locator('.sidebar-teacher')).toHaveCount(0);
  const checks = api.requests.filter((r) => r.path === '/auth/session');
  expect(checks.length).toBeGreaterThan(0);
  expect(checks.every((r) => !r.active)).toBe(true);
});

test('пока человек работает, сессия не заканчивается, а фоновые запросы её не продлевают', async ({ page }) => {
  const api = await mockApi(page);
  await start(page, api);

  for (let i = 0; i < 6; i += 1) {
    await page.clock.runFor('09:00');
    await page.mouse.move(200 + i * 10, 300);
    await page.mouse.move(260 + i * 10, 320);
  }
  await page.clock.runFor('02:00');
  await expect(page.locator('.sidebar-teacher')).toBeVisible();
  expect(api.requests.some((r) => r.path === '/auth/session' && r.active)).toBe(true);

  const from = api.requests.length;
  await page.clock.runFor('31:00');
  const polls = api.requests.slice(from).filter((r) => r.path !== '/auth/session');
  expect(polls.length).toBeGreaterThan(0);
  expect(polls.every((r) => !r.active)).toBe(true);
  await expect(page.locator('.lg-notice')).toHaveText(EXPIRED);
});

test('сервер уже закрыл сессию — при открытии сайта экран входа с текстом', async ({ page }) => {
  await mockApi(page, { me: 'expired' });
  await page.goto('/');
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('.lg-notice')).toHaveText(EXPIRED);
});

test('браузер закрыли и открыли снова — вход заново с текстом, после «Выйти» — без текста', async ({ page }) => {
  const api = await mockApi(page);
  await page.goto('/');
  await expect(page.locator('.sidebar-teacher')).toBeVisible();

  api.me = 'guest';
  await page.reload();
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('.lg-notice')).toHaveText(EXPIRED);

  api.me = 'authed';
  await page.reload();
  await expect(page.locator('.sidebar-teacher')).toBeVisible();
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.locator('#login-email')).toBeVisible();
  await page.reload();
  await expect(page.locator('#login-email')).toBeVisible();
  await expect(page.locator('.lg-notice')).toHaveCount(0);
});
