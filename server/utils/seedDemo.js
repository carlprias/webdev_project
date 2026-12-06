/*
 * DEVELOPMENT ONLY. Adds demo employers and postings so the browse and dashboard screens have data
 * before the posting-management screens (Phase 5) are used. Refuses to run in production.
 *   npm run seed:demo             add demo data (safe to run again)
 *   npm run seed:demo -- --remove delete everything this script created
 * Demo employer accounts have no usable password; real accounts are created by an administrator.
 */
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo data when NODE_ENV=production.');
  process.exit(1);
}
const crypto = require('crypto');
const config = require('../config/env');
const { withTransaction, pool, query } = require('../config/db');
const { hashPassword } = require('./password');

const DOMAIN = '@demo.campus-portal.test';

if (config.isProduction) {
  console.error('Refusing to seed demo data when NODE_ENV=production.');
  process.exit(1);
}

const ORGS = [
  { key: 'library', name: 'University Library', description: 'The campus library supports research and study with student assistant and internship programs.', address: 'Main Campus, Library Building' },
  { key: 'itsc', name: 'IT Services Center', description: 'Campus IT keeps the network, systems and learning platforms running.', address: 'Main Campus, Tech Hub' },
  { key: 'brightbyte', name: 'BrightByte Solutions', description: 'A local software company partnering with the university on internships and entry-level hiring.', address: '12 Rizal Street, Downtown' },
];

// [org, title, type, employment, arrangement, location, skills, deadline offset days, posted days ago, salary]
const JOBS = [
  ['itsc', 'Web Development Intern', 'internship', 'internship', 'hybrid', 'Main Campus', ['React', 'JavaScript', 'SQL'], 12, 1, 'PHP 6,000 monthly allowance'],
  ['itsc', 'Help Desk Student Assistant', 'job', 'part_time', 'on_site', 'Main Campus', ['Customer Service', 'Troubleshooting'], 5, 2, 'PHP 80/hour'],
  ['itsc', 'Network Operations Intern', 'internship', 'internship', 'on_site', 'Main Campus', ['Networking', 'Linux'], 25, 6, 'PHP 5,000 monthly allowance'],
  ['library', 'Library Student Assistant', 'job', 'part_time', 'on_site', 'Library Building', ['Organization', 'Customer Service'], 3, 3, 'PHP 75/hour'],
  ['library', 'Digital Archiving Intern', 'internship', 'internship', 'hybrid', 'Library Building', ['Excel', 'Attention to detail'], 18, 10, 'Stipend provided'],
  ['library', 'Event Support Staff (Book Fair)', 'job', 'temporary', 'on_site', 'Main Campus', ['Teamwork', 'Communication'], 8, 4, 'PHP 600/day'],
  ['brightbyte', 'Junior Backend Developer', 'job', 'full_time', 'hybrid', 'Downtown', ['Node.js', 'SQL', 'Git'], 20, 1, 'PHP 25,000 - 30,000 monthly'],
  ['brightbyte', 'UI/UX Design Intern', 'internship', 'internship', 'remote', 'Remote', ['Figma', 'Canva'], 14, 5, 'PHP 4,000 monthly allowance'],
  ['brightbyte', 'Data Analyst', 'job', 'full_time', 'remote', 'Remote', ['SQL', 'Excel', 'Python'], 30, 8, 'PHP 28,000 monthly'],
  ['brightbyte', 'QA Tester (Contract)', 'job', 'temporary', 'on_site', 'Downtown', ['Testing', 'Attention to detail'], 6, 12, 'PHP 22,000 monthly'],
  ['brightbyte', 'Social Media Intern', 'internship', 'internship', 'remote', 'Remote', ['Canva', 'Writing'], -3, 30, 'PHP 3,000 monthly allowance'],
];

async function remove() {
  const { rows } = await query(`SELECT id FROM users WHERE email LIKE $1`, [`%${DOMAIN}`]);
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await query('DELETE FROM job_postings WHERE employer_id = ANY($1)', [ids]);
    await query('DELETE FROM users WHERE id = ANY($1)', [ids]);
  }
  console.log(`Removed ${ids.length} demo employer account(s) and their postings.`);
}

async function add() {
  const ids = {};
  for (const o of ORGS) {
    const email = `${o.key}${DOMAIN}`;
    const existing = (await query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
    if (existing) { ids[o.key] = existing.id; continue; }
    const hash = await hashPassword(crypto.randomBytes(32).toString('hex'));
    ids[o.key] = await withTransaction(async (c) => {
      const u = await c.query(
        `INSERT INTO users (first_name,last_name,address,city,contact_number,sex,gender,email,age,password_hash,role,email_verified,account_status)
         VALUES ('Demo',$1,$2,'Demo City','09170000000','female','woman',$3,35,$4,'employer',TRUE,'active') RETURNING id`,
        [o.name, o.address, email, hash]
      );
      await c.query('INSERT INTO employer_profiles (user_id, organization_name, organization_description, organization_address, contact_person) VALUES ($1,$2,$3,$4,$5)',
        [u.rows[0].id, o.name, o.description, o.address, 'Hiring Team']);
      return u.rows[0].id;
    });
  }

  let created = 0;
  for (const [org, title, type, employment, arrangement, location, skills, dl, ago, pay] of JOBS) {
    const exists = (await query('SELECT 1 FROM job_postings WHERE employer_id = $1 AND title = $2', [ids[org], title])).rowCount;
    if (exists) continue;
    await query(
      `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,required_skills,
         required_documents,employment_type,work_location,work_arrangement,salary_or_allowance,available_positions,internship_duration,opening_date,deadline,posting_status,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, LEAST(CURRENT_DATE - $16::int, CURRENT_DATE + $17::int), CURRENT_DATE + $17::int, 'open', NOW() - ($16::int || ' days')::interval)`,
      [
        ids[org], title, type,
        `${title} at ${ORGS.find((o) => o.key === org).name}. This is demo data for development.\nYou will join a friendly team and learn on the job.`,
        '- Support day-to-day team tasks\n- Document your work\n- Report progress weekly',
        '- Good communication skills\n- Willing to learn\n- Reliable and organized',
        type === 'internship' ? 'Currently enrolled in a related degree program' : 'Senior student or graduate preferred',
        skills, type === 'internship' ? ['Resume', 'Cover letter', 'School endorsement letter'] : ['Resume', 'Cover letter'],
        employment, location, arrangement, pay, type === 'internship' ? 2 : 1, type === 'internship' ? '3 months' : null, ago, dl,
      ]
    );
    created += 1;
  }
  console.log(`Demo data ready: ${ORGS.length} employers, ${created} new postings (${JOBS.length} total defined).`);
  console.log(`Demo employer logins do not exist; remove with: npm run seed:demo -- --remove`);
}

(process.argv.includes('--remove') ? remove() : add())
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => pool.end());
