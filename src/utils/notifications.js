export const TYPE_LABELS = {
  application_submitted: 'Application',
  application_status: 'Application',
  new_application: 'Application',
  resubmission_allowed: 'Application',
  deadline_reminder: 'Deadline',
  posting_closed: 'Posting',
};

/** Where a notification leads, depending on who is reading it. */
export function notificationLink(n, role) {
  if (role === 'employer') {
    if (n.relatedApplicationId) return { to: `/employer/applicants/${n.relatedApplicationId}`, label: 'Review application' };
    if (n.relatedJobPostingId) return { to: `/employer/postings/${n.relatedJobPostingId}/edit`, label: 'Open posting' };
    return null;
  }
  if (n.relatedApplicationId) return { to: `/student/applications/${n.relatedApplicationId}`, label: 'View application' };
  if (n.relatedJobPostingId) return { to: `/student/opportunities/${n.relatedJobPostingId}`, label: 'View opportunity' };
  return null;
}

export const badgeText = (n) => (n > 99 ? '99+' : String(n));
