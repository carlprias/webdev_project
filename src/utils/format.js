export const TYPE_LABELS = { job: 'Job', internship: 'Internship' };
export const EMPLOYMENT_LABELS = { internship: 'Internship', full_time: 'Full-time', part_time: 'Part-time', temporary: 'Temporary' };
export const ARRANGEMENT_LABELS = { on_site: 'On-site', remote: 'Remote', hybrid: 'Hybrid' };

// Dates from the API are plain 'YYYY-MM-DD' strings; parse them as local dates so they never shift a day.
const parseDate = (v) => {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
};

export const formatDate = (v) => {
  const d = parseDate(v);
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
};

export const daysUntil = (v, now = new Date()) => {
  const d = parseDate(v);
  if (!d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d - today) / 86400000);
};

/** { text, urgent } describing how long an opportunity stays open. */
export function deadlineInfo(deadline, status, now = new Date()) {
  if (status === 'closed') return { text: `Closed (deadline ${formatDate(deadline)})`, urgent: false };
  const n = daysUntil(deadline, now);
  if (n === null) return { text: '', urgent: false };
  if (n < 0) return { text: `Closed (deadline ${formatDate(deadline)})`, urgent: false };
  if (n === 0) return { text: 'Closes today', urgent: true };
  if (n === 1) return { text: 'Closes tomorrow', urgent: true };
  return { text: `${n} days left · ${formatDate(deadline)}`, urgent: n <= 3 };
}

export function postedAgo(iso, now = new Date()) {
  const d = new Date(iso);
  const days = Math.floor((now - d) / 86400000);
  if (days <= 0) return 'Posted today';
  if (days === 1) return 'Posted yesterday';
  if (days < 30) return `Posted ${days} days ago`;
  return `Posted ${formatDate(iso.slice(0, 10))}`;
}
