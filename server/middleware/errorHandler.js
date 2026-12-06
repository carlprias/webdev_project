const config = require('../config/env');
const crypto = require('crypto');

const notFound = (req, res) => res.status(404).json({ message: 'Resource not found.', code: 'NOT_FOUND' });

// Give each request a correlation id so a client-side 500 can be matched to
// the server log without logging credentials or request bodies.
const requestId = (req, res, next) => {
  req.requestId = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON body.', code: 'BAD_JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request body is too large.', code: 'TOO_LARGE' });
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ message: err.message, code: err.code, errors: err.details });
  }
  console.error('Unhandled API error', {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl,
    errorName: err.name,
    errorCode: err.code,
    message: err.message,
    stack: err.stack,
  });
  return res.status(500).json({
    message: 'Something went wrong on our side. Please try again.',
    code: 'SERVER_ERROR',
    requestId: req.requestId,
  });
};

module.exports = { notFound, errorHandler, requestId };
