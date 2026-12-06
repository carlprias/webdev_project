/*
 * DEVELOPMENT ONLY. Creates (or resets) ready-to-use test logins for the admin and employer roles.
 *   npm run seed:accounts             create the accounts, or reset their password if they exist
 *   npm run seed:accounts -- --remove delete them
 * Refuses to run when NODE_ENV=production.
 * The users table requires unique emails, so each account uses a Gmail "+tag" address. Gmail delivers all of
 * them to muammartiblani28@gmail.com, so every login OTP lands in that one inbox.
 *
 *   Admin     muammartiblani28+admin@gmail.com      Admin@12345
 *   Employer  muammartiblani28+employer@gmail.com   Employer@12345
 */
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to create test accounts when NODE_ENV=production.');
  process.exit(1);
}
const config = require('../config/env');
const { withTransaction, pool, query } = require('../config/db');
const { hashPassword } = require('./password');
const { passwordProblems } = require('../validators/common');

if (config.isProduction) {
  console.error('Refusing to create test accounts when NODE_ENV=production.');
  process.exit(1);
}

const ACCOUNTS = [
  { role: 'admin', first: 'Test', last: 'Admin', email: 'muammartiblani28+admin@gmail.com', password: 'Admin@12345' },
  { role: 'employer', first: 'Test', last: 'Employer', email: 'muammartiblani28+employer@gmail.com', password: 'Employer@12345', org: 'Test Employer Company' },
];

async function remove() {
  const emails = ACCOUNTS.map((a) => a.email);
  const { rowCount } = await query('DELETE FROM users WHERE email = ANY($1)', [emails]);
  console.log(`Removed ${rowCount} test account(s).`);
}

async function add() {
  // Clean up the placeholder emails from the first version of this script, if they were created.
  await query('DELETE FROM users WHERE email = ANY($1)', [['admin.test@campus-portal.test', 'employer.test@campus-portal.test']]);
  for (const a of ACCOUNTS) {
    const problems = passwordProblems(a.password);
    if (problems.length) throw new Error(`Test password for ${a.email} needs ${problems.join(', ')}.`);
    const hash = await hashPassword(a.password);
    const existing = (await query('SELECT id FROM users WHERE email = $1', [a.email])).rows[0];
    if (existing) {
      await query(
        `UPDATE users SET password_hash=$1, role=$2, email_verified=TRUE, account_status='active',
           failed_login_attempts=0, locked_until=NULL WHERE id=$3`,
        [hash, a.role, existing.id]
      );
      if (a.role === 'employer') {
        await query(
          `INSERT INTO employer_profiles (user_id, organization_name, contact_person) VALUES ($1,$2,$3)
           ON CONFLICT (user_id) DO NOTHING`, [existing.id, a.org, `${a.first} ${a.last}`]);
      }
      console.log(`Reset  ${a.role.padEnd(8)} ${a.email}`);
      continue;
    }
    await withTransaction(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO users (first_name,last_name,address,city,contact_number,sex,gender,email,age,password_hash,role,email_verified,account_status)
         VALUES ($1,$2,'Main Campus','Cagayan de Oro','09170000000','male','prefer_not_to_say',$3,30,$4,$5,TRUE,'active') RETURNING id`,
        [a.first, a.last, a.email, hash, a.role]
      );
      if (a.role === 'employer') {
        await c.query(
          'INSERT INTO employer_profiles (user_id, organization_name, organization_description, organization_address, contact_person) VALUES ($1,$2,$3,$4,$5)',
          [rows[0].id, a.org, 'Test employer account for development.', 'Main Campus', `${a.first} ${a.last}`]
        );
      }
    });
    console.log(`Created ${a.role.padEnd(8)} ${a.email}`);
  }
  console.log('\nTest logins (unified login page):');
  ACCOUNTS.forEach((a) => console.log(`  ${a.role.padEnd(8)} ${a.email}   ${a.password}`));
}

(process.argv.includes('--remove') ? remove() : add())
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => pool.end());
