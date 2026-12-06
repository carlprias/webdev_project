/*
 * Transparent opportunity matching (no AI). Each rule adds a fixed number of points and a plain-language reason,
 * so a student can see exactly why an opening was suggested.
 *
 *   +3 for each of the student's skills that is listed in the posting's required skills (max 5 skills = 15)
 *   +1 for each other student skill mentioned in the posting's text (max 3)
 *   +2 if a study keyword (degree or field of study) appears in the posting's education requirements,
 *      qualifications or title
 *   +1 if the posting is an internship and the student is still studying (an education entry with no end year,
 *      or an end year this year or later)
 */
const MAX_SKILL_MATCHES = 5;
const MAX_MENTIONS = 3;
const STOPWORDS = new Set([
  'bachelor', 'bachelors', 'master', 'masters', 'science', 'sciences', 'degree', 'studies', 'study', 'college',
  'university', 'associate', 'diploma', 'general', 'program', 'course', 'with', 'and', 'the', 'major',
]);

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text, term) => new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}($|[^a-z0-9])`, 'i').test(text);

function studyKeywords(education) {
  const out = new Map();
  for (const e of education || []) {
    for (const source of [e.fieldOfStudy, e.degree]) {
      String(source || '').toLowerCase().split(/[^a-z0-9]+/).forEach((w) => {
        if (w.length >= 4 && !STOPWORDS.has(w) && !out.has(w)) out.set(w, true);
      });
    }
  }
  return [...out.keys()];
}

function scoreJob(profile, job, now = new Date()) {
  const reasons = [];
  let score = 0;

  const skills = [];
  const seen = new Set();
  for (const s of profile.skills || []) {
    const k = String(s).trim().toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); skills.push({ key: k, label: String(s).trim() }); }
  }

  const required = new Set((job.requiredSkills || []).map((s) => String(s).trim().toLowerCase()));
  const matched = skills.filter((s) => required.has(s.key)).slice(0, MAX_SKILL_MATCHES);
  if (matched.length) {
    score += 3 * matched.length;
    reasons.push(`Matches your skills: ${matched.slice(0, 4).map((s) => s.label).join(', ')}`);
  }

  const text = [job.title, job.description, job.qualifications, job.responsibilities].filter(Boolean).join(' ');
  const matchedKeys = new Set(matched.map((s) => s.key));
  const mentioned = skills.filter((s) => !matchedKeys.has(s.key) && s.key.length >= 2 && mentions(text, s.key)).slice(0, MAX_MENTIONS);
  if (mentioned.length) {
    score += mentioned.length;
    reasons.push(`Mentions your skills: ${mentioned.map((s) => s.label).join(', ')}`);
  }

  const eduText = [job.educationalRequirements, job.qualifications, job.title].filter(Boolean).join(' ').toLowerCase();
  const hit = studyKeywords(profile.educationalBackground).find((k) => mentions(eduText, k));
  if (hit) {
    score += 2;
    reasons.push(`Related to your studies: ${hit}`);
  }

  const year = now.getFullYear();
  const studying = (profile.educationalBackground || []).some((e) => e.endYear === null || e.endYear === undefined || e.endYear === '' || Number(e.endYear) >= year);
  if (job.opportunityType === 'internship' && studying) {
    score += 1;
    reasons.push('Internship opening for current students');
  }

  return { score, reasons };
}

function recommend(profile, jobs, limit = 6) {
  return jobs
    .map((job) => ({ job, ...scoreJob(profile, job) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || String(a.job.deadline).localeCompare(String(b.job.deadline)) || a.job.id - b.job.id)
    .slice(0, limit);
}

module.exports = { scoreJob, recommend, studyKeywords };
