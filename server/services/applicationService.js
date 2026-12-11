const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const files = require('./fileService');
const { logActivity } = require('./activityService');
const emailService = require('./emailService');
const { createNotification } = require('./notificationService');
const { validateApplicationInput, missingRequiredDocuments } = require('../validators/applicationValidators');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid transcription mistakes
const randomCode = (n) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

async function newReference(db) {
  const year = new Date().getFullYear();
  for (let i = 0; i < 8; i += 1) {
    const ref = `CIJ-${year}-${randomCode(6)}`;
    if (!(await db.query('SELECT 1 FROM applications WHERE application_reference = $1', [ref])).rowCount) return ref;
  }
  throw new Error('Could not generate a unique application reference.');
}

const allFiles = (f) => Object.values(f || {}).flat();

async function submitApplication(student, body, uploaded, ip) {
  const copied = []; // files we created that must be removed if anything goes wrong
  try {
    const preliminaryJobId = String(body.jobPostingId || '');
    if (/^\d{1,18}$/.test(preliminaryJobId)) {
      const owner = await query('SELECT employer_id FROM job_postings WHERE id = $1', [preliminaryJobId]);
      if (owner.rows[0] && String(owner.rows[0].employer_id) === String(student.id)) {
        throw new HttpError(403, 'You cannot apply to your own organization’s posting.', 'OWN_ORGANIZATION_APPLICATION');
      }
    }
    const input = validateApplicationInput(body, uploaded);
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT j.id, j.title, j.employer_id, j.required_documents, j.posting_status, j.deadline, j.opening_date, ep.organization_name,
                (j.opening_date <= CURRENT_DATE AND u.account_status = 'active' AND j.posting_status <> 'draft' AND j.removed_at IS NULL) AS visible,
                (j.posting_status = 'open' AND j.deadline >= CURRENT_DATE) AS is_open
           FROM job_postings j JOIN users u ON u.id = j.employer_id JOIN employer_profiles ep ON ep.user_id = j.employer_id
          WHERE j.id = $1 FOR SHARE OF j`,
        [input.jobPostingId]
      );
      const job = rows[0];
      if (!job || !job.visible) throw new HttpError(404, 'This opportunity was not found.', 'NOT_FOUND');
      if (String(student.id) === String(job.employer_id)) throw new HttpError(403, 'You cannot apply to your own organization’s posting.', 'OWN_ORGANIZATION_APPLICATION');
      if (!job.is_open) throw new HttpError(409, 'This posting is closed or past its deadline and is no longer accepting applications.', 'POSTING_CLOSED');

      const existing = (await client.query(
        'SELECT id, application_reference, application_status, resume_path, resubmission_allowed FROM applications WHERE student_id = $1 AND job_posting_id = $2 FOR UPDATE',
        [student.id, job.id]
      )).rows[0];
      if (existing && !existing.resubmission_allowed) {
        throw new HttpError(409, 'You have already applied to this opportunity.', 'DUPLICATE_APPLICATION', { reference: existing.application_reference });
      }

      // Documents picked from the student's library: copied, so later changes to the library never alter a submission.
      let libraryDocs = [];
      if (input.libraryDocumentIds.length) {
        libraryDocs = (await client.query('SELECT id, label, original_name, document_path FROM student_documents WHERE student_id = $1 AND id = ANY($2::bigint[])', [student.id, input.libraryDocumentIds])).rows;
        if (libraryDocs.length !== input.libraryDocumentIds.length) throw new HttpError(400, 'Please complete the required items.', 'VALIDATION_ERROR', { documents: 'A saved document you selected no longer exists.' });
      }
      const missing = missingRequiredDocuments(job.required_documents, { ...input, documents: [...input.documents, ...libraryDocs.map((d) => ({ label: d.label }))] });
      const errors = {};
      if (missing.length) errors.documents = `Missing required document${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`;

      let resumePath;
      if (input.resumeSource === 'upload') {
        resumePath = uploaded.resume[0].relativePath;
      } else {
        const profile = (await client.query('SELECT resume_path FROM student_profiles WHERE user_id = $1', [student.id])).rows[0];
        if (!profile || !profile.resume_path) errors.resume = 'Your profile has no resume yet. Upload one for this application.';
        else if (!Object.keys(errors).length) { resumePath = await files.copyStored(profile.resume_path, 'application'); copied.push(resumePath); }
      }
      if (Object.keys(errors).length) throw new HttpError(400, 'Please complete the required items.', 'VALIDATION_ERROR', errors);

      let applicationId; let reference; let previousStatus = null;
      let oldFiles = [];
      if (existing) {
        // Resubmission permitted by an administrator: the same application is refreshed and its history continues.
        reference = existing.application_reference;
        previousStatus = existing.application_status;
        applicationId = existing.id;
        oldFiles = [existing.resume_path, ...(await client.query('SELECT document_path FROM application_documents WHERE application_id = $1', [existing.id])).rows.map((r) => r.document_path)];
        await client.query('DELETE FROM application_documents WHERE application_id = $1', [existing.id]);
        await client.query(
          `UPDATE applications SET cover_letter = $2, additional_information = $3, resume_path = $4, application_status = 'pending',
                  resubmission_allowed = FALSE, applied_at = NOW() WHERE id = $1`,
          [existing.id, input.coverLetter, input.additionalInformation, resumePath]
        );
      } else {
        reference = await newReference(client);
        const ins = await client.query(
          `INSERT INTO applications (student_id, job_posting_id, application_reference, cover_letter, additional_information, resume_path, application_status)
           VALUES ($1,$2,$3,$4,$5,$6,'pending') RETURNING id`,
          [student.id, job.id, reference, input.coverLetter, input.additionalInformation, resumePath]
        );
        applicationId = ins.rows[0].id;
      }

      for (const d of libraryDocs) {
        const copy = await files.copyStored(d.document_path, 'application');
        copied.push(copy);
        input.documents.push({ originalName: d.original_name, relativePath: copy, label: d.label, fromLibrary: true });
      }
      for (const d of input.documents) {
        await client.query(
          'INSERT INTO application_documents (application_id, document_name, document_path, document_type) VALUES ($1,$2,$3,$4)',
          [applicationId, d.originalName.slice(0, 255), d.relativePath, d.label]
        );
      }
      await client.query(
        'INSERT INTO application_documents (application_id, document_name, document_path, document_type) VALUES ($1,$2,$3,$4)',
        [applicationId, input.selfie.originalname.slice(0, 255), input.selfie.relativePath, 'Applicant selfie']
      );
      await client.query(
        `INSERT INTO application_status_history (application_id, previous_status, new_status, changed_by, remarks) VALUES ($1,$2,'pending',$3,$4)`,
        [applicationId, previousStatus, student.id, existing ? 'Application resubmitted' : 'Application submitted']
      );
      await logActivity({ userId: student.id, action: existing ? 'APPLICATION_RESUBMITTED' : 'APPLICATION_SUBMITTED', description: `Applied to posting #${job.id} "${job.title}" (${reference}).`, ip }, client);

      const applicantName = `${student.firstName} ${student.lastName}`;
      await createNotification(client, {
        userId: student.id, type: 'application_submitted', title: 'Application submitted', applicationId, jobId: job.id,
        message: `Your application for ${job.title} at ${job.organization_name} was ${existing ? 'resubmitted' : 'submitted'}. Reference number: ${reference}.`,
      });
      await createNotification(client, {
        userId: job.employer_id, type: 'new_application', title: existing ? 'Application resubmitted' : 'New application', applicationId, jobId: job.id,
        message: `${applicantName} ${existing ? 'resubmitted an application' : 'applied'} for ${job.title}. Reference number: ${reference}.`,
      });

      const appliedAt = (await client.query('SELECT applied_at FROM applications WHERE id = $1', [applicationId])).rows[0].applied_at;
      const docs = (await client.query('SELECT id, document_name, document_type FROM application_documents WHERE application_id = $1 ORDER BY id', [applicationId])).rows;
      return {
        oldFiles,
        mail: { employerId: job.employer_id, jobTitle: job.title, organization: job.organization_name, reference, applicationId, applicantName },
        application: {
          id: applicationId, reference, status: 'pending', appliedAt, resubmitted: !!existing,
          job: { id: job.id, title: job.title, organizationName: job.organization_name },
          documents: docs.map((d) => ({ id: d.id, name: d.document_name, type: d.document_type })),
        },
      };
    });
    await Promise.all(result.oldFiles.map((p) => files.deleteStored(p)));

    // Emails go out after the commit and can never undo or fail a submission.
    const m = result.mail;
    await emailService.sendApplicationSubmittedEmail(student.email, { firstName: student.firstName, jobTitle: m.jobTitle, organization: m.organization, reference: m.reference, applicationId: m.applicationId });
    const employer = (await query('SELECT email, first_name FROM users WHERE id = $1', [m.employerId])).rows[0];
    if (employer) await emailService.sendNewApplicationEmail(employer.email, { firstName: employer.first_name, applicantName: m.applicantName, jobTitle: m.jobTitle, reference: m.reference, applicationId: m.applicationId });
    return result.application;
  } catch (err) {
    // Nothing was committed, so no file belonging to this request may remain on disk.
    await Promise.all([...allFiles(uploaded).map((f) => files.deleteStored(f.relativePath)), ...copied.map((p) => files.deleteStored(p))]);
    if (err.code === '23505' && err.constraint === 'applications_student_id_job_posting_id_key') {
      throw new HttpError(409, 'You have already applied to this opportunity.', 'DUPLICATE_APPLICATION');
    }
    throw err;
  }
}

/** Administrators may permit one resubmission for a student's application. The student is told. */
async function setResubmission(actor, applicationId, allowed, ip) {
  if (typeof allowed !== 'boolean') throw new HttpError(400, 'allowed must be true or false.', 'VALIDATION_ERROR');
  if (!/^\d{1,18}$/.test(String(applicationId))) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
  const info = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE applications a SET resubmission_allowed = $2 FROM job_postings j, users u
        WHERE a.id = $1 AND j.id = a.job_posting_id AND u.id = a.student_id
        RETURNING a.id, a.application_reference, a.student_id, j.id AS job_id, j.title, u.email, u.first_name`,
      [applicationId, allowed]
    );
    const r = rows[0];
    if (!r) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
    if (allowed) {
      await createNotification(client, {
        userId: r.student_id, type: 'resubmission_allowed', title: 'You may resubmit your application', applicationId: r.id, jobId: r.job_id,
        message: `An administrator allowed you to resubmit your application ${r.application_reference} for ${r.title}.`,
      });
    }
    await logActivity({ userId: actor.id, action: 'RESUBMISSION_CHANGED', description: `${allowed ? 'Allowed' : 'Revoked'} resubmission for application ${r.application_reference}.`, ip }, client);
    return r;
  });
  if (allowed) await emailService.sendResubmissionAllowedEmail(info.email, { firstName: info.first_name, jobTitle: info.title, reference: info.application_reference, jobId: info.job_id });
  return { id: info.id, reference: info.application_reference, resubmissionAllowed: allowed };
}

/**
 * Who may open an application's files: the student who applied, the employer who owns the posting, or an administrator.
 * Anyone else is told the file does not exist.
 */
async function authorizeFileAccess(user, applicationId) {
  if (!/^\d{1,18}$/.test(String(applicationId))) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  const { rows } = await query(
    `SELECT a.id, a.student_id, a.resume_path, a.application_reference, j.employer_id, u.last_name
       FROM applications a JOIN job_postings j ON j.id = a.job_posting_id JOIN users u ON u.id = a.student_id WHERE a.id = $1`,
    [applicationId]
  );
  const a = rows[0];
  const roles = user.roles || [user.role];
  const allowed = a && (roles.includes('admin')
    || (roles.includes('student') && String(a.student_id) === String(user.id))
    || (roles.includes('employer') && String(a.employer_id) === String(user.id)));
  if (!allowed) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  return a;
}

async function getDocument(user, applicationId, documentId) {
  const a = await authorizeFileAccess(user, applicationId);
  if (!/^\d{1,18}$/.test(String(documentId))) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  const doc = (await query('SELECT document_name, document_path, document_type FROM application_documents WHERE id = $1 AND application_id = $2', [documentId, a.id])).rows[0];
  if (!doc) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  return doc;
}

async function removeSelfie(student, applicationId, ip) {
  if (!/^\d{1,18}$/.test(String(applicationId))) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
  const { rows } = await query(
    `SELECT a.id, a.application_reference, d.id AS document_id, d.document_path
       FROM applications a LEFT JOIN application_documents d ON d.application_id=a.id AND d.document_type='Applicant selfie'
      WHERE a.id=$1 AND a.student_id=$2`, [applicationId, student.id]
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
  if (!row.document_id) throw new HttpError(404, 'This application has no selfie to delete.', 'NOT_FOUND');
  await query('DELETE FROM application_documents WHERE id=$1 AND application_id=$2', [row.document_id, row.id]);
  await files.deleteStored(row.document_path);
  await logActivity({ userId: student.id, action: 'APPLICATION_SELFIE_DELETED', description: `Deleted selfie from application ${row.application_reference}.`, ip });
  return { applicationId: row.id, message: 'Your application selfie was deleted.' };
}

module.exports = { submitApplication, setResubmission, authorizeFileAccess, getDocument, removeSelfie };
