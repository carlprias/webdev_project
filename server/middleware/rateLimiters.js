const rateLimit = require('express-rate-limit');

// Defaults protect production; the env overrides exist so automated tests can exercise many flows from one IP.
const envInt = (name, fallback) => parseInt(process.env[name], 10) || fallback;

const make = (windowMinutes, max, message) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message, code: 'RATE_LIMITED' },
  });

module.exports = {
  apiLimiter: make(15, 600, 'Too many requests. Please slow down and try again shortly.'),
  loginLimiter: make(15, envInt('LOGIN_RATE_LIMIT_MAX', 10), 'Too many sign-in attempts. Please wait 15 minutes and try again.'),
  refreshLimiter: make(15, envInt('REFRESH_RATE_LIMIT_MAX', 60), 'Too many session refresh attempts. Please wait and try again.'),
  registerLimiter: make(60, envInt('REGISTER_RATE_LIMIT_MAX', 10), 'Too many registration attempts. Please try again later.'),
  passwordResetLimiter: make(60, envInt('RESET_RATE_LIMIT_MAX', 10), 'Too many password reset requests. Please try again later.'),
};
