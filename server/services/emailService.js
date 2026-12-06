const nodemailer = require('nodemailer');
const config = require('../config/env');
const templates = require('../emails/templates');

let transporter = null;
if (config.smtp.host) {
  if (config.smtp.user && !config.smtp.pass) {
    console.warn('[EMAIL WARNING] SMTP_USER is set but SMTP_PASS is empty; SMTP authentication will fail until SMTP_PASS is configured.');
  }
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure || config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

async function send(to, message) {
  if (!transporter) {
    // Development only (SMTP_HOST is required in production): print instead of sending.
    console.log(`\n[DEV EMAIL - not sent, SMTP not configured]\n  To: ${to}\n  ${message.devSummary}\n`);
    return;
  }
  await transporter.sendMail({ from: config.smtp.from, to, subject: message.subject, text: message.text, html: message.html });
}

/** Email failures are logged but never reveal details to the client; users can request a resend. */
async function safeSend(to, message) {
  try {
    await send(to, message);
    return true;
  } catch (err) {
    console.error(`Email delivery failed for ${message.subject}:`, err.message);
    return false;
  }
}

module.exports = {
  sendOtpEmail: (to, purpose, firstName, otp) => safeSend(to, templates.otpEmail(purpose, firstName, otp)),
  sendAccountCreatedEmail: (to, firstName, role) => safeSend(to, templates.accountCreatedEmail(firstName, role, config.clientUrl)),
  sendApplicationSubmittedEmail: (to, d) => safeSend(to, templates.applicationSubmittedEmail(d)),
  sendNewApplicationEmail: (to, d) => safeSend(to, templates.newApplicationEmail(d)),
  sendStatusChangeEmail: (to, d) => safeSend(to, templates.statusChangeEmail(d)),
  sendDeadlineReminderEmail: (to, d) => safeSend(to, templates.deadlineReminderEmail(d)),
  sendPostingRemovedEmail: (to, d) => safeSend(to, templates.postingRemovedEmail(d)),
  sendPostingClosedEmail: (to, d) => safeSend(to, templates.postingClosedEmail(d)),
  sendResubmissionAllowedEmail: (to, d) => safeSend(to, templates.resubmissionAllowedEmail(d)),
  sendPasswordChangedEmail: (to, firstName) => safeSend(to, templates.passwordChangedEmail(firstName)),
};
