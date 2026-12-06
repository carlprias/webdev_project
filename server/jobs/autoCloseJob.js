const { withTransaction, query } = require('../config/db');
const { logActivity } = require('../services/activityService');
const { createNotification } = require('../services/notificationService');
const emailService = require('../services/emailService');

/**
 * Persists "closed" for every open posting whose deadline has passed, tells the employer, and audits it.
 * Browsing already treats such postings as closed the moment the deadline passes, so this keeps stored status in step.
 */
let last = { at: null, count: 0 };
const lastRun = () => ({ ...last });

async function closeExpiredPostings() {
  const closed = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE job_postings SET posting_status = 'closed'
        WHERE posting_status = 'open' AND deadline < CURRENT_DATE
        RETURNING id, title, employer_id`
    );
    for (const r of rows) {
      await createNotification(client, {
        userId: r.employer_id, type: 'posting_closed', title: 'Posting closed automatically', jobId: r.id,
        message: `Your posting "${r.title}" was closed because its application deadline passed. Existing applications are kept; you can reopen it with a new deadline.`,
      });
      await logActivity({ userId: null, action: 'POSTING_AUTO_CLOSED', description: `Posting #${r.id} "${r.title}" was closed automatically because its deadline passed.` }, client);
    }
    return rows;
  });
  for (const r of closed) {
    const owner = (await query('SELECT email, first_name FROM users WHERE id = $1', [r.employer_id])).rows[0];
    if (owner) await emailService.sendPostingClosedEmail(owner.email, { firstName: owner.first_name, jobTitle: r.title, reason: 'deadline', jobId: r.id });
  }
  last = { at: new Date().toISOString(), count: closed.length };
  return closed.length;
}

/** Runs once immediately, then every `minutes`. Returns a stop function. Pass 0 to disable. */
function startAutoCloseScheduler(minutes) {
  if (!minutes || minutes <= 0) return () => {};
  const run = () => closeExpiredPostings().then((n) => { if (n) console.log(`Auto-closed ${n} expired posting(s).`); }).catch((e) => console.error('Auto-close failed:', e.message));
  run();
  const timer = setInterval(run, minutes * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { closeExpiredPostings, startAutoCloseScheduler, lastRun };
