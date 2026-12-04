import fs from 'node:fs';
import mysql2 from 'mysql2';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

const keyRetrievalPlugin = () => {
  const base = mysql2.authPlugins.caching_sha2_password();
  return (ctx) => {
    ctx.connection.config.allowPublicKeyRetrieval = true;
    return base(ctx);
  };
};

export function dbAuthOptions(env = process.env) {
  if (env.DB_SSL === 'true') {
    const ssl = { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' };
    if (env.DB_SSL_CA) ssl.ca = fs.readFileSync(env.DB_SSL_CA, 'utf8');
    return { mode: 'tls', options: { ssl } };
  }

  if (env.DB_SERVER_PUBLIC_KEY) {
    const serverPublicKey = fs.readFileSync(env.DB_SERVER_PUBLIC_KEY, 'utf8');
    return {
      mode: 'pinned-key',
      options: { authPlugins: { caching_sha2_password: mysql2.authPlugins.caching_sha2_password({ serverPublicKey }) } }
    };
  }

  const host = String(env.DB_HOST || 'localhost').trim().toLowerCase();
  if (LOOPBACK_HOSTS.has(host) || env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true') {
    return { mode: 'key-retrieval', options: { authPlugins: { caching_sha2_password: keyRetrievalPlugin() } } };
  }

  return { mode: 'strict', options: {} };
}
