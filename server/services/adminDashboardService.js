const { query } = require('../config/db');
const { DISPLAY_STATUS } = require('./postingService');

/** Each group below comes from a single SQL statement, so the numbers inside a group always add up. */
async function getDashboard() {
  const [users, postings, apps, recentActivity, week, top] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE role = 'student')::int AS students,
                  COUNT(*) FILTER (WHERE role = 'employer' OR EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=users.id AND ea.status='approved'))::int AS employers,
                  COUNT(*) FILTER (WHERE role = 'admin')::int AS admins,
                  COUNT(*) FILTER (WHERE account_status = 'pending_verification')::int AS pending_verification,
                  COUNT(*) FILTER (WHERE account_status IN ('deactivated', 'suspended'))::int AS inactive
             FROM users`),
    query(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE j.opportunity_type = 'job')::int AS jobs,
                  COUNT(*) FILTER (WHERE j.opportunity_type = 'internship')::int AS internships,
                  COUNT(*) FILTER (WHERE s = 'open')::int AS open,
                  COUNT(*) FILTER (WHERE s IN ('closed', 'removed'))::int AS closed,
                  COUNT(*) FILTER (WHERE s = 'draft')::int AS drafts,
                  COUNT(*) FILTER (WHERE s = 'scheduled')::int AS scheduled,
                  COUNT(*) FILTER (WHERE s = 'removed')::int AS removed,
                  COUNT(*) FILTER (WHERE s = 'open' AND j.deadline <= CURRENT_DATE + 7)::int AS closing_soon
             FROM (SELECT j.*, ${DISPLAY_STATUS} AS s FROM job_postings j) j`),
    query(`SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE application_status = 'pending')::int AS pending,
                  COUNT(*) FILTER (WHERE application_status = 'shortlisted')::int AS shortlisted,
                  COUNT(*) FILTER (WHERE application_status = 'accepted')::int AS accepted,
                  COUNT(*) FILTER (WHERE application_status = 'rejected')::int AS rejected
             FROM applications`),
    query(`SELECT l.id, l.action, l.description, l.created_at, u.first_name, u.last_name, u.role
             FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.created_at DESC, l.id DESC LIMIT 10`),
    query(`SELECT (SELECT COUNT(*)::int FROM users WHERE created_at >= NOW() - INTERVAL '7 days') AS new_users,
                  (SELECT COUNT(*)::int FROM applications WHERE applied_at >= NOW() - INTERVAL '7 days') AS new_applications,
                  (SELECT COUNT(*)::int FROM job_postings WHERE created_at >= NOW() - INTERVAL '7 days' AND posting_status <> 'draft') AS new_postings`),
    query(`SELECT j.id, j.title, ep.organization_name, COUNT(a.id)::int AS applicants
             FROM job_postings j JOIN employer_profiles ep ON ep.user_id = j.employer_id JOIN applications a ON a.job_posting_id = j.id
            GROUP BY j.id, ep.organization_name ORDER BY applicants DESC, j.id DESC LIMIT 5`),
  ]);
  const u = users.rows[0]; const p = postings.rows[0]; const a = apps.rows[0]; const w = week.rows[0];
  return {
    users: { total: u.total, students: u.students, employers: u.employers, admins: u.admins, pendingVerification: u.pending_verification, inactive: u.inactive },
    postings: { total: p.total, jobs: p.jobs, internships: p.internships, open: p.open, closed: p.closed, drafts: p.drafts, scheduled: p.scheduled, removed: p.removed, closingSoon: p.closing_soon },
    applications: { total: a.total, pending: a.pending, shortlisted: a.shortlisted, accepted: a.accepted, rejected: a.rejected },
    lastSevenDays: { newUsers: w.new_users, newApplications: w.new_applications, newPostings: w.new_postings },
    topPostings: top.rows.map((r) => ({ id: r.id, title: r.title, organizationName: r.organization_name, applicants: r.applicants })),
    recentActivity: recentActivity.rows.map((r) => ({
      id: r.id, action: r.action, description: r.description, createdAt: r.created_at,
      user: r.first_name ? { name: `${r.first_name} ${r.last_name}`, role: r.role } : null,
    })),
  };
}

module.exports = { getDashboard };
