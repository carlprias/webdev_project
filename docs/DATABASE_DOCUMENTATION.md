# Database Documentation
Schema: database/migrations/001_initial_schema.sql. Tables: users, otp_verifications, sessions, student_profiles, employer_profiles, job_postings, applications, application_documents, application_status_history, notifications, activity_logs. Later migrations add the tables and columns described below.

Migrations: `001_initial_schema.sql` (tables), `002_job_search_indexes.sql` (browse and skill-match indexes), `003_posting_drafts.sql` (draft support: `description`, `employment_type`, `work_location` and `deadline` become nullable, and `chk_published_has_required_fields` requires them for every non-draft posting).

Application files are stored on disk under `uploads/applications` (random names); `applications.resume_path` and `application_documents.document_path` hold the relative paths. The unique constraint on `(student_id, job_posting_id)` is what makes duplicate applications impossible even under concurrent requests.

`004_deadline_reminders.sql` adds `deadline_reminders` (`user_id`, `job_posting_id`, `days_before`, unique together). The unique constraint is the claim that guarantees each reminder is sent only once.

`005_admin_monitoring.sql` adds `removed_at`, `removed_by` and `removal_reason` to `job_postings` (soft removal), the `system_settings` key/value table, and an index for activity-log searches by user and date.

`006_saved_and_documents.sql` adds `saved_jobs` (primary key `(student_id, job_posting_id)`, so a posting can be saved only once per student) and `student_documents` (`label`, `original_name`, `document_path`, `size_bytes`). Library files are stored under `uploads/documents`. Both tables cascade when the student or posting is deleted. Submitting an application copies library files into `uploads/applications`, so `application_documents` never points at a library file.

`015_interview_schedule.sql` adds `interview_scheduled_at` to `application_status_history`. A scheduled interview is stored with the shortlist event and returned in application history for the student and employer.

**Rules enforced by the database.** Unique `(student_id, job_posting_id)` on applications; unique reminder claims; unique `(student_id, job_posting_id)` on saved jobs; `chk_published_has_required_fields` on postings; `size_bytes >= 0` on library documents.

**Backups.** Back up the database and the `uploads` folder together; a database restored without its files leaves resumes and documents unreadable.
