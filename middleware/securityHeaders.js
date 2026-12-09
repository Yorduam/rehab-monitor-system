import helmet from 'helmet';

export const API_CSP_DIRECTIVES = {
  'default-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"]
};

export const securityHeaders = helmet({
  contentSecurityPolicy: { useDefaults: false, directives: API_CSP_DIRECTIVES },
  frameguard: { action: 'deny' },
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
  referrerPolicy: { policy: 'no-referrer' }
});

export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

export function apiNotFound(req, res) {
  res.status(404).json({ code: 'NOT_FOUND', message: 'Такого адреса в API нет' });
}
