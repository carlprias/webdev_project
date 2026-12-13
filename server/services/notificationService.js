/*
 * In-system notifications. Rows are written inside the same database transaction as the event that causes them,
 * so a notification never exists for something that did not happen. Emails are sent after the commit.
 */
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, pageMeta } = require('../utils/pagination');

const STATUS_COPY = {
  shortlisted: { title: 'Application shortlisted', text: (j, o) => `Good news! Your application for ${j} at ${o} has been shortlisted.` },
  accepted: { title: 'Application accepted', text: (j, o) => `Congratulations! Your application for ${j} at ${o} has been accepted.` },
  rejected: { title: 'Application not selected', text: (j, o) => `Your application for ${j} at ${o} was not selected this time.` },
  pending: { title: 'Application back under review', text: (j, o) => `Your application for ${j} at ${o} was moved back to pending review.` },
};

async function createNotification(db, { userId, title, message, type, applicationId = null, jobId = null }) {
  await db.query(
    `INSERT INTO notifications (user_id, title, message, notification_type, related_application_id, related_job_posting_id)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [userId, title, message, type, applicationId, jobId]
  );
}

async function notifyStatusChange(client, { studentId, applicationId, jobId, jobTitle, organizationName, newStatus, remarks, interviewScheduledAt }) {
  const copy = STATUS_COPY[newStatus];
  const interviewNote = interviewScheduledAt ? ' An interview has been scheduled; see your application timeline for the date and time.' : '';
  const message = `${copy.text(jobTitle, organizationName)}${interviewNote}${remarks ? ` Employer remarks: ${remarks}` : ''}`;
  await createNotification(client, { userId: studentId, title: copy.title, message, type: 'application_status', applicationId, jobId });
}

const shape = (r) => ({
  id: r.id,
  title: r.title,
  message: r.message,
  type: r.notification_type,
  isRead: r.is_read,
  createdAt: r.created_at,
  relatedApplicationId: r.related_application_id,
  relatedApplicationReference: r.application_reference || null,
  relatedJobPostingId: r.related_job_posting_id,
  relatedJobTitle: r.job_title || null,
});

async function listNotifications(user, q = {}) {
  const pg = parsePagination(q, { defaultLimit: 15, maxLimit: 50 });
  const unreadOnly = q.unread === 'true' || q.unread === '1';
  const where = `n.user_id = $1${unreadOnly ? ' AND n.is_read = FALSE' : ''}`;
  const [total, unread, rows] = await Promise.all([
    query(`SELECT COUNT(*) FROM notifications n WHERE ${where}`, [user.id]),
    query('SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = FALSE', [user.id]),
    query(
      `SELECT n.*, a.application_reference, j.title AS job_title
         FROM notifications n
         LEFT JOIN applications a ON a.id = n.related_application_id
         LEFT JOIN job_postings j ON j.id = n.related_job_posting_id
        WHERE ${where} ORDER BY n.created_at DESC, n.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
      [user.id]
    ),
  ]);
  return { notifications: rows.rows.map(shape), unreadCount: Number(unread.rows[0].count), pagination: pageMeta(pg, Number(total.rows[0].count)) };
}

async function unreadCount(user) {
  return Number((await query('SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = FALSE', [user.id])).rows[0].count);
}

/** Only the owner can mark a notification read; to anyone else it does not exist. Marking twice is harmless. */
async function markRead(user, id) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Notification not found.', 'NOT_FOUND');
  const { rowCount } = await query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!rowCount) throw new HttpError(404, 'Notification not found.', 'NOT_FOUND');
  return { unreadCount: await unreadCount(user) };
}

async function markAllRead(user) {
  const { rowCount } = await query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [user.id]);
  return { updated: rowCount, unreadCount: 0 };
}

module.exports = { createNotification, notifyStatusChange, listNotifications, unreadCount, markRead, markAllRead };
