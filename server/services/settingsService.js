const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { logActivity } = require('./activityService');

// Every setting that can be changed from the System Settings page. Anything not listed here cannot be set.
const REGISTRY = {
  registrationEnabled: { key: 'registration_enabled', default: true },
  deadlineRemindersEnabled: { key: 'deadline_reminders_enabled', default: true },
};

async function getAll() {
  const { rows } = await query('SELECT key, value FROM system_settings');
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(Object.entries(REGISTRY).map(([name, def]) => [name, stored[def.key] === undefined ? def.default : stored[def.key]]));
}

async function get(name) {
  return (await getAll())[name];
}

async function update(actor, body = {}, ip) {
  const changes = {};
  for (const [name, def] of Object.entries(REGISTRY)) {
    if (body[name] === undefined) continue;
    if (typeof body[name] !== 'boolean') throw new HttpError(400, `${name} must be true or false.`, 'VALIDATION_ERROR', { [name]: 'Must be true or false.' });
    changes[name] = { def, value: body[name] };
  }
  if (!Object.keys(changes).length) throw new HttpError(400, 'No settings were provided.', 'VALIDATION_ERROR');
  const before = await getAll();
  for (const [name, { def, value }] of Object.entries(changes)) {
    await query(
      `INSERT INTO system_settings (key, value, updated_by) VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [def.key, JSON.stringify(value), actor.id]
    );
    if (before[name] !== value) {
      await logActivity({ userId: actor.id, action: 'SETTINGS_CHANGED', description: `Changed setting ${name} from ${before[name]} to ${value}.`, ip });
    }
  }
  return getAll();
}

module.exports = { getAll, get, update };
