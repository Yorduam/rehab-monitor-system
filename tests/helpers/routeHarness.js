import express from 'express';
import { once } from 'node:events';

export function isolateDatabase() {
  process.env.DB_HOST = '127.0.0.1';
  process.env.DB_NAME = 'asvs_tests_no_such_db';
  process.env.DB_USER = 'asvs_tests_no_such_user';
  process.env.DB_PASSWORD = 'asvs-tests-not-a-password';
  delete process.env.DB_SSL;
  delete process.env.DB_SERVER_PUBLIC_KEY;
}

export function fakeAuth(router, authMiddleware) {
  let current = null;
  const fake = (req, res, next) => {
    if (!current) return res.status(401).json({ message: 'Вы не вошли в систему' });
    req.user = current;
    return next();
  };
  for (const layer of router.stack) {
    for (const inner of layer.route?.stack || []) {
      if (inner.handle === authMiddleware) inner.handle = fake;
    }
  }
  return { as: (user) => { current = user; } };
}

export async function serve(mount, router) {
  const app = express();
  app.use(express.json());
  app.use(mount, router);
  app.use((err, req, res, next) => res.status(500).json({ message: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: (path = '') => `http://127.0.0.1:${server.address().port}${mount}${path}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

export function createStubs() {
  const restore = [];
  return {
    set(target, name, impl) {
      const had = Object.hasOwn(target, name);
      const original = target[name];
      target[name] = impl;
      restore.push(() => {
        if (had) target[name] = original;
        else delete target[name];
      });
    },
    restoreAll() {
      while (restore.length) restore.pop()();
    }
  };
}

export const json = async (response) => ({ status: response.status, body: await response.json(), headers: response.headers });

export const send = (url, method, body) => fetch(url, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body)
}).then(json);
