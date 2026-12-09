import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export function createUserLimiter({ prefix, windowMs, limit, message, onLimit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.limitKey
      ? `${prefix}:user:${req.limitKey}`
      : `${prefix}:ip:${ipKeyGenerator(req.ip || '')}`),
    handler: async (req, res, next, options) => {
      try {
        await onLimit?.(req);
      } catch (err) {
        req.log?.error({ err }, 'не удалось записать превышение лимита');
      }
      res.status(options.statusCode).json({
        code: 'RATE_LIMITED',
        message,
        retryAfterSec: Math.ceil(windowMs / 1000)
      });
    }
  });
}

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: 100, 
  message: { success: false, message: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

export const limitReached = (scope) => (req, res, next, options) => {
  req.log?.warn({ limiter: scope, ip: req.ip, path: req.path }, 'превышен лимит запросов');
  res.status(options.statusCode).send(options.message);
};

export const AUTH_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_MAX_FAILURES = 10;

export const createAuthLimiter = ({ windowMs = AUTH_WINDOW_MS, limit = AUTH_MAX_FAILURES } = {}) => rateLimit({
  windowMs,
  limit,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 'RATE_LIMITED',
    message: 'Слишком много неудачных попыток входа с этого адреса. Повторите примерно через 15 минут.'
  },
  handler: limitReached('login')
});

export const authLimiter = createAuthLimiter();

