const bcrypt = require('bcrypt');

const ROUNDS = 12;
// Valid bcrypt hash used to keep login timing similar when the email is unknown.
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-not-a-real-password', ROUNDS);

const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);
const verifyPassword = async (plain, hash) => {
  // A malformed legacy/corrupted hash must not turn a normal sign-in attempt
  // into an unhandled bcrypt rejection (and a 500 response).
  try {
    return await bcrypt.compare(plain, hash || DUMMY_HASH);
  } catch {
    return false;
  }
};

module.exports = { hashPassword, verifyPassword };
