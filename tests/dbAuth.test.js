import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dbAuthOptions } from '../config/dbAuth.js';

test('локальная база: разрешено получить ключ сервера', () => {
  for (const host of ['localhost', '127.0.0.1', '::1', ' LocalHost ']) {
    const { mode, options } = dbAuthOptions({ DB_HOST: host });
    assert.equal(mode, 'key-retrieval');
    assert.equal(typeof options.authPlugins.caching_sha2_password, 'function');
  }
});

test('без DB_HOST считается локальной', () => {
  assert.equal(dbAuthOptions({}).mode, 'key-retrieval');
});

test('удалённая база без настроек: строгий режим', () => {
  const { mode, options } = dbAuthOptions({ DB_HOST: 'db.example.org' });
  assert.equal(mode, 'strict');
  assert.deepEqual(options, {});
});

test('удалённая база с явным разрешением', () => {
  const { mode } = dbAuthOptions({ DB_HOST: 'db.example.org', DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true' });
  assert.equal(mode, 'key-retrieval');
});

test('TLS важнее остальных настроек и проверяет сертификат', () => {
  const { mode, options } = dbAuthOptions({ DB_HOST: 'localhost', DB_SSL: 'true' });
  assert.equal(mode, 'tls');
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.authPlugins, undefined);
});

test('проверку сертификата можно отключить только явно', () => {
  const { options } = dbAuthOptions({ DB_SSL: 'true', DB_SSL_REJECT_UNAUTHORIZED: 'false' });
  assert.equal(options.ssl.rejectUnauthorized, false);
});

test('плагин выставляет разрешение на соединении перед авторизацией', () => {
  const { options } = dbAuthOptions({ DB_HOST: 'localhost' });
  const connection = { config: {} };
  const handler = options.authPlugins.caching_sha2_password({ connection, command: {} });
  assert.equal(connection.config.allowPublicKeyRetrieval, true);
  assert.equal(typeof handler, 'function');
});
