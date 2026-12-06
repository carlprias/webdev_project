const app = require('./app');
const config = require('./config/env');
const { pool } = require('./config/db');
const { startAutoCloseScheduler } = require('./jobs/autoCloseJob');
const { startReminderScheduler } = require('./jobs/deadlineReminderJob');

const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (${config.nodeEnv})`);
});

const stopAutoClose = startAutoCloseScheduler(config.autoCloseIntervalMinutes);
const stopReminders = startReminderScheduler(config.reminderIntervalMinutes);

const shutdown = () => { stopAutoClose(); stopReminders(); server.close(() => pool.end().then(() => process.exit(0))); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
