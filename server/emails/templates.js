const config = require('../config/env');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const layout = (title, bodyHtml) => `<!doctype html>
<html><body style="margin:0;background:#f5f7fa;font-family:Arial,Helvetica,sans-serif;color:#0f2547;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="480" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;border:1px solid #dde3ec;border-radius:8px;">
<tr><td style="padding:24px 28px;border-bottom:1px solid #dde3ec;font-weight:bold;font-size:16px;">Campus Internship and Job Portal</td></tr>
<tr><td style="padding:28px;"><h1 style="margin:0 0 16px;font-size:20px;">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #dde3ec;font-size:12px;color:#5b6b82;">This is an automated message. If you did not expect it, you can ignore it.</td></tr>
</table></td></tr></table></body></html>`;

const otpBlock = (otp) =>
  `<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:20px 0;color:#2457d6;">${esc(otp)}</p>`;

const OTP_COPY = {
  registration: { subject: 'Verify your email address', title: 'Verify your email', lead: 'Enter this code to finish creating your account.' },
  login: { subject: 'Your sign-in code', title: 'Your sign-in code', lead: 'Enter this code to finish signing in.' },
  password_reset: { subject: 'Your password reset code', title: 'Reset your password', lead: 'Enter this code to continue resetting your password.' },
};

function otpEmail(purpose, firstName, otp) {
  const copy = OTP_COPY[purpose];
  const html = layout(copy.title,
    `<p>Hi ${esc(firstName)},</p><p>${copy.lead}</p>${otpBlock(otp)}
     <p>This code expires in ${config.otpTtlMinutes} minutes and can be used once. Never share it with anyone.</p>`);
  const text = `Hi ${firstName},\n\n${copy.lead}\n\nCode: ${otp}\n\nThis code expires in ${config.otpTtlMinutes} minutes and can be used once. Never share it with anyone.`;
  return { subject: copy.subject, html, text, devSummary: `${copy.subject} -> OTP ${otp}` };
}

function passwordChangedEmail(firstName) {
  const html = layout('Your password was changed',
    `<p>Hi ${esc(firstName)},</p><p>The password for your account was just changed. All active sessions were signed out.</p>
     <p>If this was not you, reset your password immediately and contact your campus administrator.</p>`);
  const text = `Hi ${firstName},\n\nThe password for your account was just changed. All active sessions were signed out.\nIf this was not you, reset your password immediately and contact your campus administrator.`;
  return { subject: 'Your password was changed', html, text, devSummary: 'Password changed notice' };
}

function accountCreatedEmail(firstName, role, clientUrl) {
  const label = role === 'admin' ? 'administrator' : 'staff/employer';
  const html = layout('Your account is ready',
    `<p>Hi ${esc(firstName)},</p><p>An administrator created a ${label} account for you on the Campus Internship and Job Portal.</p>
     <p>To choose your password, open the sign-in page, select <strong>Forgot password?</strong> and enter this email address. We will send you a verification code.</p>
     <p><a href="${esc(clientUrl)}/forgot-password">Set your password</a></p>`);
  const text = `Hi ${firstName},\n\nAn administrator created a ${label} account for you on the Campus Internship and Job Portal.\nTo choose your password, go to ${clientUrl}/forgot-password and enter this email address. We will send you a verification code.`;
  return { subject: 'Your portal account is ready', html, text, devSummary: `Account created (${label}) -> set password at ${clientUrl}/forgot-password` };
}

const link = (path) => `${config.clientUrl}${path}`;
const button = (href, label) => `<p style="margin:24px 0;"><a href="${esc(href)}" style="background:#2457d6;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold;">${esc(label)}</a></p>`;
const day = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

function applicationSubmittedEmail({ firstName, jobTitle, organization, reference, applicationId }) {
  const url = link(`/student/applications/${applicationId}`);
  return {
    subject: `Application received: ${jobTitle}`,
    html: layout('We received your application',
      `<p>Hi ${esc(firstName)},</p><p>Your application for <strong>${esc(jobTitle)}</strong> at ${esc(organization)} was submitted successfully.</p>
       <p>Reference number: <strong>${esc(reference)}</strong></p><p>Status: Pending review</p>${button(url, 'Track your application')}`),
    text: `Hi ${firstName},\n\nYour application for ${jobTitle} at ${organization} was submitted.\nReference number: ${reference}\nStatus: Pending review\n\nTrack it: ${url}`,
    devSummary: `Application received ${reference}`,
  };
}

function newApplicationEmail({ firstName, applicantName, jobTitle, reference, applicationId }) {
  const url = link(`/employer/applicants/${applicationId}`);
  return {
    subject: `New application: ${jobTitle}`,
    html: layout('You have a new application',
      `<p>Hi ${esc(firstName)},</p><p><strong>${esc(applicantName)}</strong> applied for <strong>${esc(jobTitle)}</strong>.</p>
       <p>Reference number: <strong>${esc(reference)}</strong></p>${button(url, 'Review the application')}`),
    text: `Hi ${firstName},\n\n${applicantName} applied for ${jobTitle}.\nReference number: ${reference}\n\nReview it: ${url}`,
    devSummary: `New application ${reference}`,
  };
}

const STATUS_SUBJECT = { shortlisted: 'shortlisted', accepted: 'accepted', rejected: 'not selected', pending: 'moved back to pending review' };
function statusChangeEmail({ firstName, jobTitle, organization, status, remarks, applicationId }) {
  const url = link(`/student/applications/${applicationId}`);
  const lead = {
    shortlisted: `Good news! You have been shortlisted for <strong>${esc(jobTitle)}</strong> at ${esc(organization)}.`,
    accepted: `Congratulations! Your application for <strong>${esc(jobTitle)}</strong> at ${esc(organization)} was accepted.`,
    rejected: `Thank you for applying for <strong>${esc(jobTitle)}</strong> at ${esc(organization)}. Unfortunately it was not selected this time.`,
    pending: `Your application for <strong>${esc(jobTitle)}</strong> at ${esc(organization)} was moved back to pending review.`,
  }[status];
  const plain = lead.replace(/<[^>]+>/g, '');
  return {
    subject: `Your application was ${STATUS_SUBJECT[status]}: ${jobTitle}`,
    html: layout('Update on your application',
      `<p>Hi ${esc(firstName)},</p><p>${lead}</p>${remarks ? `<p style="border-left:3px solid #dde3ec;padding-left:12px;white-space:pre-line;">${esc(remarks)}</p>` : ''}${button(url, 'View your application')}`),
    text: `Hi ${firstName},\n\n${plain}\n${remarks ? `\nEmployer remarks: ${remarks}\n` : ''}\nView it: ${url}`,
    devSummary: `Application status ${status}`,
  };
}

function deadlineReminderEmail({ firstName, jobTitle, organization, deadline, daysLeft, jobId }) {
  const url = link(`/student/opportunities/${jobId}`);
  const when = daysLeft <= 0 ? 'closes today' : daysLeft === 1 ? 'closes tomorrow' : `closes in ${daysLeft} days`;
  return {
    subject: `Closing soon: ${jobTitle}`,
    html: layout('An opening that suits you is closing soon',
      `<p>Hi ${esc(firstName)},</p><p><strong>${esc(jobTitle)}</strong> at ${esc(organization)} ${when} (deadline ${esc(day(deadline))}). It matches your profile and you have not applied yet.</p>${button(url, 'View and apply')}`),
    text: `Hi ${firstName},\n\n${jobTitle} at ${organization} ${when} (deadline ${day(deadline)}). It matches your profile and you have not applied yet.\n\nView and apply: ${url}`,
    devSummary: `Deadline reminder ${Math.max(daysLeft, 0)}d`,
  };
}

function postingClosedEmail({ firstName, jobTitle, reason, jobId }) {
  const url = link(`/employer/postings/${jobId}/edit`);
  const why = reason === 'deadline' ? 'its application deadline passed' : 'an administrator closed it';
  return {
    subject: `Posting closed: ${jobTitle}`,
    html: layout('A posting was closed',
      `<p>Hi ${esc(firstName)},</p><p>Your posting <strong>${esc(jobTitle)}</strong> is now closed because ${why}. Existing applications are kept. You can reopen it from your postings page.</p>${button(url, 'Open the posting')}`),
    text: `Hi ${firstName},\n\nYour posting ${jobTitle} is now closed because ${why}. Existing applications are kept. You can reopen it from your postings page.\n\n${url}`,
    devSummary: `Posting closed (${reason})`,
  };
}

function resubmissionAllowedEmail({ firstName, jobTitle, reference, jobId }) {
  const url = link(`/student/opportunities/${jobId}/apply`);
  return {
    subject: `You may resubmit your application: ${jobTitle}`,
    html: layout('You can resubmit your application',
      `<p>Hi ${esc(firstName)},</p><p>An administrator allowed you to resubmit your application <strong>${esc(reference)}</strong> for <strong>${esc(jobTitle)}</strong>. Your new submission replaces the earlier one.</p>${button(url, 'Resubmit application')}`),
    text: `Hi ${firstName},\n\nAn administrator allowed you to resubmit your application ${reference} for ${jobTitle}. Your new submission replaces the earlier one.\n\nResubmit: ${url}`,
    devSummary: `Resubmission allowed ${reference}`,
  };
}

function postingRemovedEmail({ firstName, jobTitle, reason }) {
  return {
    subject: `Posting removed: ${jobTitle}`,
    html: layout('A posting was removed',
      `<p>Hi ${esc(firstName)},</p><p>An administrator removed your posting <strong>${esc(jobTitle)}</strong>. It is no longer visible to students and cannot be edited.</p>
       <p style="border-left:3px solid #dde3ec;padding-left:12px;white-space:pre-line;">Reason: ${esc(reason)}</p>
       <p>Applications already received are kept. If you believe this was a mistake, contact a campus administrator.</p>`),
    text: `Hi ${firstName},\n\nAn administrator removed your posting ${jobTitle}. It is no longer visible to students and cannot be edited.\n\nReason: ${reason}\n\nApplications already received are kept. If you believe this was a mistake, contact a campus administrator.`,
    devSummary: 'Posting removed',
  };
}

module.exports = {
  postingRemovedEmail,
  otpEmail, passwordChangedEmail, accountCreatedEmail, applicationSubmittedEmail, newApplicationEmail, statusChangeEmail,
  deadlineReminderEmail, postingClosedEmail, resubmissionAllowedEmail,
};
