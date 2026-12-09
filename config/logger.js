import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-access-token"]',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
      'headers.cookie',
      'headers["set-cookie"]',
      'req.body.password',
      'req.body.currentPassword',
      'req.body.newPassword',
      'req.body.token',
      'req.body.signature',
      'req.body.nonce',
      'res.body.nonce',
      'req.body.base64',
      'req.body.scans'
    ],
    censor: '[скрыто]'
  },
  formatters: {
    bindings: (bindings) => ({ pid: bindings.pid, host: bindings.hostname }),
    level: (label) => ({ level: label })
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname' }
      }
});

export function maskQuery(url) {
  const text = String(url ?? '');
  const at = text.indexOf('?');
  if (at < 0) return text;
  const keys = [...new Set(new URLSearchParams(text.slice(at + 1)).keys())];
  return keys.length ? `${text.slice(0, at)}?${keys.map((k) => `${k}=…`).join('&')}` : text.slice(0, at);
}

export const requestSerializer = (req) => ({ ...req, url: maskQuery(req.url), query: undefined });

export default logger;