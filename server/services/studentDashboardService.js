const { query } = require('../config/db');
const { CARD_COLUMNS, FROM, VISIBLE, IS_OPEN, cardShape } = require('./jobService');
const { recommend } = require('./recommendationService');
const { markSaved, countSaved } = require('./savedJobService');

const STATUSES = ['pending', 'shortlisted', 'accepted', 'rejected'];

async function getDashboard(userId) {
  const [counts, apps, recent, deadlines, profileRow, candidates, applied] = await Promise.all([
    query(
      `SELECT j.opportunity_type, COUNT(*)::int AS n ${FROM} WHERE ${VISIBLE} AND ${IS_OPEN} GROUP BY j.opportunity_type`
    ),
    query('SELECT application_status AS status, COUNT(*)::int AS n FROM applications WHERE student_id = $1 GROUP BY application_status', [userId]),
    query(`SELECT ${CARD_COLUMNS} ${FROM} WHERE ${VISIBLE} AND ${IS_OPEN} ORDER BY j.created_at DESC, j.id DESC LIMIT 6`),
    query(
      `SELECT ${CARD_COLUMNS} ${FROM}
        WHERE ${VISIBLE} AND ${IS_OPEN} AND j.deadline <= CURRENT_DATE + 14
        ORDER BY j.deadline ASC, j.id ASC LIMIT 6`
    ),
    query('SELECT skills, educational_background, resume_path FROM student_profiles WHERE user_id = $1', [userId]),
    query(
      `SELECT ${CARD_COLUMNS}, j.description, j.responsibilities, j.qualifications, j.educational_requirements
         ${FROM} WHERE ${VISIBLE} AND ${IS_OPEN}
          AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_posting_id = j.id AND a.student_id = $1)
        ORDER BY j.created_at DESC LIMIT 300`,
      [userId]
    ),
    query('SELECT job_posting_id FROM applications WHERE student_id = $1', [userId]),
  ]);

  const byType = Object.fromEntries(counts.rows.map((r) => [r.opportunity_type, r.n]));
  const byStatus = Object.fromEntries(apps.rows.map((r) => [r.status, r.n]));
  const appliedIds = new Set(applied.rows.map((r) => String(r.job_posting_id)));
  const profile = profileRow.rows[0] || { skills: [], educational_background: [], resume_path: null };

  const profileForMatching = { skills: profile.skills, educationalBackground: profile.educational_background };
  const recommended = recommend(
    profileForMatching,
    candidates.rows.map((r) => ({
      id: r.id, title: r.title, opportunityType: r.opportunity_type, requiredSkills: r.required_skills, deadline: r.deadline,
      description: r.description, responsibilities: r.responsibilities, qualifications: r.qualifications,
      educationalRequirements: r.educational_requirements, row: r,
    })),
    6
  ).map(({ job, score, reasons }) => ({ ...cardShape(job.row), matchScore: score, matchReasons: reasons }));

  const [recentCards, deadlineCards, recommendedCards, savedJobs] = await Promise.all([
    markSaved(userId, recent.rows.map((r) => ({ ...cardShape(r), applied: appliedIds.has(String(r.id)) }))),
    markSaved(userId, deadlines.rows.map((r) => ({ ...cardShape(r), applied: appliedIds.has(String(r.id)) }))),
    markSaved(userId, recommended),
    countSaved(userId),
  ]);

  return {
    stats: {
      savedJobs,
      openInternships: byType.internship || 0,
      openJobs: byType.job || 0,
      totalApplications: STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0),
      pending: byStatus.pending || 0,
      shortlisted: byStatus.shortlisted || 0,
      accepted: byStatus.accepted || 0,
      rejected: byStatus.rejected || 0,
    },
    recentlyPosted: recentCards,
    recommended: recommendedCards,
    upcomingDeadlines: deadlineCards,
    profileHints: { skillCount: profile.skills.length, hasEducation: profile.educational_background.length > 0, hasResume: !!profile.resume_path },
  };
}

module.exports = { getDashboard };
