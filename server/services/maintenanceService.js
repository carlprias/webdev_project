const config = require('../config/env');
const HttpError = require('../utils/httpError');
const settings = require('./settingsService');
const { logActivity } = require('./activityService');
const { closeExpiredPostings, lastRun: autoCloseLastRun } = require('../jobs/autoCloseJob');
const { sendDeadlineReminders, lastRun: reminderLastRun } = require('../jobs/deadlineReminderJob');

/** Editable settings plus a read-only view of how the system is configured. Secrets and credentials are never included. */
async function getSettingsOverview() {
  return {
    settings: await settings.getAll(),
    runtime: {
      environment: config.nodeEnv,
      emailConfigured: !!config.smtp.host,
      autoCloseIntervalMinutes: config.autoCloseIntervalMinutes,
      reminderIntervalMinutes: config.reminderIntervalMinutes,
      accessTokenMinutes: config.accessTokenTtlMinutes,
      otpExpiryMinutes: config.otpTtlMinutes,
      otpMaxAttempts: config.otpMaxAttempts,
      otpResendCooldownSeconds: config.otpResendCooldownSeconds,
      maxFailedLogins: config.maxFailedLogins,
      lockoutMinutes: config.lockoutMinutes,
      uploadLimits: { resumeMB: 5, applicationFileMB: 5, imageMB: 2 },
    },
    lastRuns: { autoClose: autoCloseLastRun(), reminders: reminderLastRun() },
  };
}

async function runCloseExpired(actor, ip) {
  const closed = await closeExpiredPostings();
  await logActivity({ userId: actor.id, action: 'MAINTENANCE_RUN', description: `Closed expired postings manually (${closed} closed).`, ip });
  return { closed };
}

async function runReminders(actor, ip) {
  if (!(await settings.get('deadlineRemindersEnabled'))) throw new HttpError(409, 'Deadline reminders are turned off. Turn them on first.', 'REMINDERS_DISABLED');
  const sent = await sendDeadlineReminders();
  await logActivity({ userId: actor.id, action: 'MAINTENANCE_RUN', description: `Sent deadline reminders manually (${sent} sent).`, ip });
  return { sent };
}

module.exports = { getSettingsOverview, runCloseExpired, runReminders };
