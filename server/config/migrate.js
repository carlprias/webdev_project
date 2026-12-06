/* Applies SQL files in database/migrations in filename order and records them in schema_migrations. */
const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

const MIGRATIONS_DIR = path.resolve(__dirname, '../../database/migrations');

// Older copies of this project may have been initialized before the migration
// ledger existed. Detect completed changes by their schema objects, then record
// them so the runner can safely continue with genuinely missing migrations.
async function detectExistingMigration(file) {
  const checks = {
    '001_initial_schema.sql': `
      SELECT to_regclass('public.users') IS NOT NULL
        AND to_regclass('public.student_profiles') IS NOT NULL
        AND to_regclass('public.employer_profiles') IS NOT NULL
        AND to_regclass('public.job_postings') IS NOT NULL
        AND to_regclass('public.applications') IS NOT NULL
        AND to_regclass('public.application_documents') IS NOT NULL
        AND to_regclass('public.activity_logs') IS NOT NULL AS present`,
    '002_job_search_indexes.sql': `SELECT COUNT(*) = 3 AS present FROM pg_indexes WHERE schemaname='public' AND indexname IN ('idx_jobs_created','idx_jobs_opening','idx_jobs_skills')`,
    '003_posting_drafts.sql': `SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.job_postings') AND conname='chk_published_has_required_fields') AS present`,
    '004_deadline_reminders.sql': `SELECT to_regclass('public.deadline_reminders') IS NOT NULL AS present`,
    '005_admin_monitoring.sql': `SELECT to_regclass('public.system_settings') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='job_postings' AND column_name='removed_at') AS present`,
    '006_saved_and_documents.sql': `SELECT to_regclass('public.saved_jobs') IS NOT NULL AND to_regclass('public.student_documents') IS NOT NULL AS present`,
    '007_employer_applications.sql': `SELECT to_regclass('public.employer_applications') IS NOT NULL AS present`,
    '008_date_of_birth.sql': `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='date_of_birth') AS present`,
  };
  if (!checks[file]) return false;
  const { rows } = await pool.query(checks[file]);
  return rows[0].present;
}

async function migrate() {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const applied = new Set((await pool.query('SELECT filename FROM schema_migrations')).rows.map((r) => r.filename));

  if (applied.size === 0) {
    for (const file of files) {
      if (await detectExistingMigration(file)) {
        await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
        applied.add(file);
        console.log(`Recorded existing migration: ${file}`);
      }
    }
  }

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied migration: ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`Migration failed (${file}): ${err.message}`);
      process.exitCode = 1;
      break;
    } finally {
      client.release();
    }
  }
  if (!process.exitCode) console.log('Database is up to date.');
  await pool.end();
}

migrate().catch((err) => { console.error(err); process.exit(1); });
