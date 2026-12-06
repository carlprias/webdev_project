/*
 * Securely provisions an administrator (or employer) account from the command line.
 *   npm run create-admin                       -> prompts for details, creates an admin
 *   npm run create-admin -- --role=employer    -> creates an employer (prompts for organization name)
 * The password is typed at a hidden prompt, hashed with bcrypt, and never written to disk or logs.
 */
const readline = require('readline');
const { withTransaction, pool } = require('../config/db');
const { hashPassword } = require('./password');
const { passwordProblems, isValidEmail, normalizeEmail } = require('../validators/common');

const roleArg = (process.argv.find((a) => a.startsWith('--role=')) || '--role=admin').split('=')[1];
if (!['admin', 'employer'].includes(roleArg)) {
  console.error('Role must be admin or employer.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let muted = false;
rl._writeToOutput = function writeToOutput(str) { if (!muted || str.includes('\n') || str.includes('\r')) rl.output.write(str); };

const ask = (q, { hidden = false } = {}) => new Promise((resolve) => {
  muted = false;
  rl.question(q, (a) => { muted = false; resolve(a.trim()); });
  muted = hidden;
});

(async () => {
  try {
    const firstName = await ask('First name: ');
    const lastName = await ask('Last name: ');
    const email = normalizeEmail(await ask('Email: '));
    if (!isValidEmail(email)) throw new Error('Invalid email address.');
    const contactNumber = await ask('Contact number: ');
    const address = await ask('Address: ');
    const city = await ask('City: ');
    const orgName = roleArg === 'employer' ? await ask('Organization name: ') : null;
    const password = await ask('Password (hidden): ', { hidden: true });
    console.log('');
    const confirm = await ask('Confirm password (hidden): ', { hidden: true });
    console.log('');
    if (password !== confirm) throw new Error('Passwords do not match.');
    const problems = passwordProblems(password);
    if (problems.length) throw new Error(`Password needs ${problems.join(', ')}.`);
    if (!firstName || !lastName || !contactNumber || !address || !city) throw new Error('All fields are required.');
    if (roleArg === 'employer' && !orgName) throw new Error('Organization name is required.');

    const hash = await hashPassword(password);
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (first_name, last_name, address, city, contact_number, sex, gender, email, age, password_hash, role, email_verified, account_status)
         VALUES ($1,$2,$3,$4,$5,'male','prefer_not_to_say',$6,30,$7,$8,TRUE,'active') RETURNING id`,
        [firstName, lastName, address, city, contactNumber.replace(/[\s\-().]/g, ''), email, hash, roleArg]
      );
      if (roleArg === 'employer') {
        await client.query('INSERT INTO employer_profiles (user_id, organization_name) VALUES ($1, $2)', [rows[0].id, orgName]);
      }
      await client.query(
        `INSERT INTO activity_logs (user_id, action, description) VALUES ($1, 'ACCOUNT_CREATED', $2)`,
        [rows[0].id, `${roleArg} account provisioned from the command line.`]
      );
    });
    console.log(`\n${roleArg} account created for ${email}. Sign in on the unified login page.`);
  } catch (err) {
    console.error(`\nFailed: ${err.code === '23505' ? 'that email is already registered.' : err.message}`);
    process.exitCode = 1;
  } finally {
    rl.close();
    await pool.end();
  }
})();
