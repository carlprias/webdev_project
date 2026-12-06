const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/tokens');

/** Requires a valid access-token cookie (or Bearer header), a live session, and an active verified account. */
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies.access_token || (header && header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) throw new HttpError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.', 'TOKEN_EXPIRED');
  }

  const { rows } = await query(
    `SELECT u.id, u.role, u.email, u.first_name, u.last_name, u.account_status, u.email_verified,
            EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved') AS employer_approved
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
    [payload.sid, payload.sub]
  );
  const user = rows[0];
  if (!user) throw new HttpError(401, 'Your session is no longer valid. Please sign in again.', 'SESSION_INVALID');
  if (!user.email_verified || user.account_status !== 'active') {
    throw new HttpError(403, 'This account cannot access the system.', 'ACCOUNT_INACTIVE');
  }
  // Role always comes from the database, never from the token alone.
  const roles = user.role === 'admin' ? ['admin'] : user.role === 'employer' ? ['employer'] : ['student', ...(user.employer_approved ? ['employer'] : [])];
  req.user = { id: user.id, role: user.role, roles, email: user.email, firstName: user.first_name, lastName: user.last_name, sessionId: payload.sid };
  next();
});

/** Attaches req.user when a valid session exists, but never rejects. For public pages that personalize for signed-in users. */
const optionalAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies.access_token || (header && header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token);
    const { rows } = await query(
      `SELECT u.id, u.role, u.email, u.first_name, u.last_name,
              EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved') AS employer_approved
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW()
          AND u.email_verified = TRUE AND u.account_status = 'active'`,
      [payload.sid, payload.sub]
    );
    if (rows[0]) {
      const u = rows[0];
      const roles = u.role === 'admin' ? ['admin'] : u.role === 'employer' ? ['employer'] : ['student', ...(u.employer_approved ? ['employer'] : [])];
      req.user = { id: u.id, role: u.role, roles, email: u.email, firstName: u.first_name, lastName: u.last_name, sessionId: payload.sid };
    }
  } catch { /* invalid or expired token: treat as anonymous */ }
  return next();
});

/** Backend role-based access control: authorize('admin'), authorize('employer', 'admin'), ... */
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in to continue.', 'UNAUTHENTICATED'));
  const availableRoles = req.user.roles || [req.user.role];
  const matched = roles.find((role) => role === req.user.role) || roles.find((role) => availableRoles.includes(role));
  if (!matched) return next(new HttpError(403, 'You do not have permission to do that.', 'FORBIDDEN'));
  // APIs run within the role context they authorize so shared service logic remains scoped correctly.
  req.user.role = matched;
  next();
};

module.exports = { authenticate, optionalAuth, authorize };
