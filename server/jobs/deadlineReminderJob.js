/*
 * Deadline reminders. A student is reminded about an opening that closes soon only if it matches their profile
 * (the same transparent rules as "Recommended for you") and they have not applied. Reminders go out 3 days and 1 day
 * before the deadline, each at most once per student per posting.
 */
const { query } = require('../config/db');
const { scoreJob } = require('../services/recommendationService');
const { createNotification } = require('../services/notificationService');
const emailService = require('../services/emailService');
const settings = require('../services/settingsService');

const WINDOWS = [3, 1]; // days before the deadline, largest first

const whenText = (n) => (n <= 0 ? 'closes today' : n === 1 ? 'closes tomorrow' : `closes in ${n} days`);

let last = { at: null, count: 0 };
const lastRun = () => ({ ...last });

async function sendDeadlineReminders() {
  if (!(await settings.get('deadlineRemindersEnabled'))) return 0;
  const postings = (await query(
    `SELECT j.id, j.title, j.opportunity_type, j.description, j.responsibilities, j.qualifications, j.educational_requirements, j.required_skills,
            j.deadline, (j.deadline - CURRENT_DATE)::int AS days_left, ep.organization_name
       FROM job_postings j JOIN users u ON u.id = j.employer_id JOIN employer_profiles ep ON ep.user_id = j.employer_id
      WHERE j.posting_status = 'open' AND j.removed_at IS NULL AND j.opening_date <= CURRENT_DATE AND j.deadline >= CURRENT_DATE AND j.deadline <= CURRENT_DATE + $1::int
        AND u.account_status = 'active'`, [WINDOWS[0]])).rows;
  if (!postings.length) return 0;

  const ids = postings.map((p) => p.id);
  const students = (await query(
    `SELECT u.id, u.email, u.first_name, sp.skills, sp.educational_background
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id
      WHERE u.role = 'student' AND u.account_status = 'active' AND u.email_verified = TRUE`)).rows;
  const applied = new Set((await query('SELECT student_id, job_posting_id FROM applications WHERE job_posting_id = ANY($1)', [ids])).rows.map((r) => `${r.student_id}:${r.job_posting_id}`));

  let sent = 0;
  for (const p of postings) {
    const job = {
      id: p.id, title: p.title, opportunityType: p.opportunity_type, requiredSkills: p.required_skills, description: p.description,
      responsibilities: p.responsibilities, qualifications: p.qualifications, educationalRequirements: p.educational_requirements,
    };
    const applicable = WINDOWS.filter((w) => p.days_left <= w);
    const target = Math.min(...applicable);
    for (const s of students) {
      if (applied.has(`${s.id}:${p.id}`)) continue;
      if (scoreJob({ skills: s.skills, educationalBackground: s.educational_background }, job).score <= 0) continue;

      // Claim every applicable window first. Only the caller that newly claims the smallest one sends the reminder,
      // so overlapping runs (or several servers) can never send it twice.
      const claimed = await query(
        `INSERT INTO deadline_reminders (user_id, job_posting_id, days_before)
         SELECT $1, $2, w FROM unnest($3::int[]) AS w
         ON CONFLICT DO NOTHING RETURNING days_before`,
        [s.id, p.id, applicable]
      );
      if (!claimed.rows.some((r) => r.days_before === target)) continue;

      await createNotification({ query }, {
        userId: s.id, type: 'deadline_reminder', title: 'Application deadline approaching', jobId: p.id,
        message: `${p.title} at ${p.organization_name} ${whenText(p.days_left)}. It matches your profile and you have not applied yet.`,
      });
      await emailService.sendDeadlineReminderEmail(s.email, {
        firstName: s.first_name, jobTitle: p.title, organization: p.organization_name, deadline: p.deadline, daysLeft: p.days_left, jobId: p.id,
      });
      sent += 1;
    }
  }
  last = { at: new Date().toISOString(), count: sent };
  return sent;
}

function startReminderScheduler(minutes) {
  if (!minutes || minutes <= 0) return () => {};
  const run = () => sendDeadlineReminders().then((n) => { if (n) console.log(`Sent ${n} deadline reminder(s).`); }).catch((e) => console.error('Deadline reminders failed:', e.message));
  run();
  const timer = setInterval(run, minutes * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { sendDeadlineReminders, startReminderScheduler, WINDOWS, lastRun };
