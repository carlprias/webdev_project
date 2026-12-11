const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

const signAccessToken = ({ userId, role, sessionId }) =>
  jwt.sign({ sub: String(userId), role, sid: String(sessionId) }, config.jwtSecret, {
    expiresIn: `${config.accessTokenTtlMinutes}m`,
    algorithm: 'HS256',
  });

const verifyAccessToken = (token) => jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });

const generateRefreshToken = () => crypto.randomBytes(48).toString('hex');
const hashRefreshToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const cookieBase = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: config.isProduction ? 'none' : 'lax',
};

const setAuthCookies = (res, { accessToken, refreshToken, rememberMe }) => {
  // Keep the access cookie as long as the refresh cookie so an expired JWT still reaches the server
  // and returns TOKEN_EXPIRED (triggering silent refresh) rather than disappearing as UNAUTHENTICATED.
  const sessionOpts = { ...cookieBase };
  if (rememberMe) sessionOpts.maxAge = config.refreshTokenRememberTtlDays * 24 * 60 * 60 * 1000;
  res.cookie('access_token', accessToken, { ...sessionOpts, path: '/' });
  res.cookie('refresh_token', refreshToken, { ...sessionOpts, path: '/api/auth' });
};

const clearAuthCookies = (res) => {
  res.clearCookie('access_token', { ...cookieBase, path: '/' });
  res.clearCookie('refresh_token', { ...cookieBase, path: '/api/auth' });
};

module.exports = {
  signAccessToken, verifyAccessToken, generateRefreshToken, hashRefreshToken, setAuthCookies, clearAuthCookies,
};
