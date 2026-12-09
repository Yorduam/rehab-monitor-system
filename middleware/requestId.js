import crypto from 'node:crypto';

export const REQUEST_ID_HEADER = 'X-Request-Id';

export function genRequestId(req, res) {
  const id = crypto.randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

export const requestId = (req, res, next) => {
  req.requestId = req.id || genRequestId(req, res);
  next();
};
