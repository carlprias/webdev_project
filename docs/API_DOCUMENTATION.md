# API Documentation

Base path: `/api`. All bodies are JSON. Authentication uses HTTP-only cookies (`access_token`, `refresh_token`).
Errors look like `{ "message": "...", "code": "SOME_CODE", "errors": { "field": "..." } }`.

## Authentication (implemented)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | none | Create and activate a student account immediately. Role is never read from the body. |
| POST | `/auth/login` | none | `{ email, password, rememberMe }`. Valid credentials immediately create session cookies and return `{ user, redirectTo }` based on the role stored in the database. |
| POST | `/auth/resend-otp` | none | `{ email, purpose: "password_reset" }`. Resends a password-reset code subject to cooldown and invalidates the earlier code. |
| POST | `/auth/forgot-password` | none | `{ email }`. Always returns the same response whether or not the account exists. |
| POST | `/auth/verify-reset-otp` | none | `{ email, otp }`. Returns a short-lived single-use `resetToken`. |
| POST | `/auth/reset-password` | none | `{ email, resetToken, password, confirmPassword }`. Revokes all sessions and emails a confirmation. |
| POST | `/auth/refresh` | refresh cookie | Rotates the refresh token and issues a new access token. |
| POST | `/auth/logout` | cookie | Revokes the session and clears cookies. |
| GET | `/auth/me` | any signed-in role | Returns the current user. |

Notable error codes: `VALIDATION_ERROR`, `INVALID_CREDENTIALS`, `EMAIL_EXISTS`, `ACCOUNT_LOCKED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_DEACTIVATED`, `OTP_INCORRECT`, `OTP_EXPIRED`, `OTP_INVALID`, `OTP_LOCKED`, `OTP_COOLDOWN`, `RATE_LIMITED`, `RESET_TOKEN_INVALID`.

## Security behavior

- Passwords: bcrypt (12 rounds). Password-reset codes and reset tokens: HMAC-SHA256 with a server-side pepper; only hashes are stored.
- Password-reset code: 6 digits, 10 minute expiry, single use, 5 attempts, 60 second resend cooldown (all configurable).
- Login lockout after 5 wrong passwords for 15 minutes, plus per-IP rate limits on login and password-reset code endpoints.
- Access token: 15 minutes. Sessions are stored server-side so logout and password reset invalidate them immediately.

## Account settings (any signed-in role)

| Method | Path | Purpose |
|---|---|---|
| PUT | `/account/profile` | Update own name, age, sex, address, city, contact number. Email and role are never changed here. |
| PUT | `/account/password` | `{ currentPassword, newPassword, confirmPassword }`. Signs out all other sessions and emails a notice. |

## Applicant profile (roles: student or employer)

| Method | Path | Purpose |
|---|---|---|
| GET | `/students/profile` | Education, skills, work experience, certifications, `hasResume`, `hasPhoto`. |
| PUT | `/students/profile` | Replace education, skills, experience and certifications. Validated per entry; errors are keyed like `educationalBackground.0`. |
| POST | `/students/resume` | Multipart field `file`. PDF/DOC/DOCX, max 5 MB. Replaces and deletes the previous file. |
| POST | `/students/photo` | Multipart field `file`. JPG/PNG/WebP, max 2 MB. |

## Employer organization profile (role: employer)

| Method | Path | Purpose |
|---|---|---|
| GET | `/employer/profile` | Organization name, description, address, contact person, `hasLogo`, contact email and number. |
| PUT | `/employer/profile` | Update the organization details (`organizationName` required). |
| POST | `/employer/logo` | Multipart field `file`. JPG/PNG/WebP, max 2 MB. |

## Protected files (any signed-in role, with checks)

| Method | Path | Who may read it |
|---|---|---|
| GET | `/files/resume/:userId` | The student themself or an administrator. Sent as an attachment. (Employer access to an applicant's resume is added with application ownership checks in Phase 7.) |
| GET | `/files/photo/:userId` | The student themself or an administrator. |
| GET | `/files/logo/:userId` | Anyone. Logos are public branding shown on public postings. |

Files are sent with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.

## Administration (role: admin)

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/users` | Query: `search` (name, email, organization), `role`, `status`, `page`, `limit` (max 50). Returns `{ users, pagination }`. |
| POST | `/admin/users` | Create an employer or admin account. Requires date of birth and Philippine province, city/municipality, and barangay; age is calculated from date of birth. No password is supplied; the user is emailed to set one through Forgot password. |
| GET | `/admin/users/:id` | User details. |
| PUT | `/admin/users/:id` | Edit personal information (not email or role). |
| PATCH | `/admin/users/:id/status` | `{ status: active | deactivated | suspended }`. Non-active statuses revoke the user's sessions. |
| PATCH | `/admin/users/:id/role` | `{ role, organizationName? }`. Revokes sessions. Blocked for an employer who still owns postings. |
| DELETE | `/admin/users/:id` | Permanently delete an account and its uploaded files. The acting admin cannot delete their own account; accounts that own job postings must have them removed or reassigned first. |

An administrator cannot change their own status or role. Every action is written to the activity log. Responses never contain password hashes or OTPs.

## Opportunities (public; signed-in students and employers also get their own application)

| Method | Path | Purpose |
|---|---|---|
| GET | `/jobs` | Browse and search published opportunities. Returns `{ jobs, pagination }`. |
| GET | `/jobs/:id` | Full details of one posting, including organization info and required documents. A signed-in student or employer also receives their own `application` and `saved` status. |

`GET /jobs` query parameters (all optional):

| Parameter | Values |
|---|---|
| `q` | Keywords. Every word must appear in the title, description, responsibilities, qualifications, company name, location or a required skill. |
| `location`, `company` | Partial text match. |
| `skills` | Comma-separated; matches postings that require any of them. |
| `type` | `job` or `internship` (the category). |
| `employmentType` | Comma-separated: `internship`, `full_time`, `part_time`, `temporary`. |
| `arrangement` | Comma-separated: `on_site`, `remote`, `hybrid`. |
| `postedWithin` | Days (1 to 365). |
| `deadlineWithin` | Days (1 to 365). |
| `status` | `open` (default), `closed` (closed by the employer or past deadline) or `all`. |
| `sort` | `recent` (default), `oldest`, `deadline`, `alphabetical`. |
| `page`, `limit` | Default 10, maximum 50. |

Invalid filter values return `400`. A posting is public only when it is not a draft, its opening date has arrived and its employer account is active. A posting counts as open only while its status is open and its deadline has not passed (the database date, so the server's time zone applies).

## Student dashboard (role: student)

`GET /students/dashboard` returns:
- `stats`: open internships, open jobs, and the student's application counts (total, pending, shortlisted, accepted, rejected).
- `recentlyPosted`, `upcomingDeadlines` (open postings closing within 14 days, soonest first), each with an `applied` flag.
- `recommended`: up to 6 openings with `matchScore` and `matchReasons` (see below).
- `profileHints`: skill count, whether education and a resume exist.

### Recommendation rules
Postings the student already applied to are excluded, and only postings with a score above zero are shown.

| Points | Rule |
|---|---|
| +3 each (max 5 skills) | A student skill appears in the posting's required skills. |
| +1 each (max 3) | Another student skill appears as a whole word in the posting's title, description, qualifications or responsibilities. |
| +2 (once) | A keyword from the student's degree or field of study appears in the posting's education requirements, qualifications or title. |
| +1 | The posting is an internship and the student is still studying (an education entry with no end year, or ending this year or later). |

Ties are broken by the nearest deadline.

## Posting management (roles: employer, admin)

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/jobs` | employer | Create a posting. `publish: true` publishes immediately; otherwise it is saved as a draft. |
| PUT | `/jobs/:id` | owner employer, admin | Update a posting. On a draft, `publish: true` also publishes it. |
| PATCH | `/jobs/:id/status` | owner employer, admin | `{ status: "open" | "closed", deadline? }`. Publishes a draft, closes an open posting, or reopens a closed one. |
| DELETE | `/jobs/:id` | owner employer, admin | Deletes a posting that has no applications. |
| GET | `/employer/jobs` | employer | Own postings, including drafts. Query: `status` (`draft`, `scheduled`, `open`, `closed`, `all`), `type`, `search`, `page`, `limit`. Each row has `applicantCount` and `pendingCount`. |
| GET | `/employer/jobs/:id` | employer | One of the employer's own postings, with every field (for editing). |
| GET | `/employer/dashboard` | employer | Posting counts (job, internship, active, closed, draft), application counts by status, and the 8 most recent applications to the employer's postings. |

**Posting fields:** `title`, `opportunityType` (`job` | `internship`), `employmentType`, `workLocation`, `workArrangement`, `description`, `responsibilities`, `qualifications`, `educationalRequirements`, `requiredSkills[]`, `requiredDocuments[]`, `salaryFrom`, `salaryTo`, `availablePositions`, `internshipDuration`, `openingDate`, `deadline`. Compensation bounds are optional non-negative whole PHP amounts, but must be provided together; responses expose the formatted range as `salaryOrAllowance` (for example, `PHP 5,000 - PHP 12,000`).

**Rules**
- A draft needs only `title` and `opportunityType`. Publishing, reopening, and editing anything already published require: description, responsibilities, qualifications, educational requirements, employment type, work location, deadline and at least one required skill. The database also enforces that a non-draft posting has a description, employment type, location and deadline.
- An internship must use the `internship` employment type; a job must be `full_time`, `part_time` or `temporary`.
- The deadline cannot be before the opening date, and an open posting's deadline cannot be in the past. A posting with a future opening date is `scheduled` and not shown to students until that date.
- Reopening a closed posting whose deadline has passed returns `409 DEADLINE_PASSED` unless a new `deadline` is supplied.
- Allowed status moves: draft to open (publish), open to closed, closed to open (reopen). A draft cannot be closed, and nothing returns to draft.
- A posting with applications cannot be deleted (close it instead) and its category cannot be changed.
- An employer who requests another employer's posting receives `404`, as if it did not exist. Administrators can edit, close, reopen and delete any posting; their actions are logged under their own account.
- Free-text fields have HTML tags removed. Line breaks in descriptions are kept.

**Automatic closing:** a background job (every `AUTO_CLOSE_INTERVAL_MINUTES`, default 60, `0` disables it) sets `closed` on open postings whose deadline has passed and records `POSTING_AUTO_CLOSED` in the activity log. Browsing already treats a posting as closed the moment its deadline passes, so the job only keeps stored status and the audit trail in step. A posting stays open through the whole deadline day.

## Applications (Phase 6)

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/applications` | student or employer | Submit an application (multipart form, see below). |
| PATCH | `/applications/:id/resubmission` | admin | `{ allowed: true | false }`. Permits (or revokes) one resubmission by the student. |
| GET | `/applications/:id/resume` | the applicant, the posting's employer, or an admin | Download the resume submitted with that application. |
| GET | `/applications/:id/documents/:docId` | same | Download one supporting document. |

**`POST /applications` form fields**

| Field | Notes |
|---|---|
| `jobPostingId` | Required. |
| `resumeSource` | `profile` (a private copy of the resume on the student's profile is made for this application) or `upload` (send the file in `resume`). |
| `resume` | One file, only with `resumeSource=upload`. |
| `documents` + `documentLabels` | Up to 8 supporting files. `documentLabels` is sent once per file, in the same order, and names the document (for example "School endorsement letter"). |
| `coverLetter` | Optional text, up to 5,000 characters. |
| `additionalInformation` | Optional text, up to 2,000 characters. |

Files: PDF, DOC, DOCX, JPG or PNG, up to 5 MB each. The server checks the type, size and actual file contents, and the extra or oversized files cause the whole request to be rejected.

**Required documents.** A posting's required documents must be provided. The resume satisfies "Resume" or "CV". A written cover letter satisfies "Cover letter" (or attach a file labelled "Cover letter"). Every other required document must be attached with a matching label.

**What happens on success (one database transaction):** the application is stored with a unique reference like `CIJ-2026-K7Q3WM` and status `pending`, the document records are saved, the first entry is written to the status history (no previous status, changed by the student, "Application submitted"), and the submission is added to the activity log. If anything fails, nothing is saved and every file from the request is deleted.

**Rules (all enforced on the server)**
- Only students may apply. The posting must be published, its opening date must have arrived, its employer must be active, and it must be open with a deadline that has not passed. Closed or expired postings return `409 POSTING_CLOSED`; hidden postings return `404`.
- One application per student per posting. A second attempt returns `409 DUPLICATE_APPLICATION` with the existing reference, even if two requests arrive at the same moment.
- After an administrator permits a resubmission, the student can submit again once. The same application and reference are kept, the status returns to `pending`, the old files are deleted, and the history records the resubmission.
- Files are stored under random names in a private folder and are only returned through the download endpoints above. Everyone else is told the file does not exist. Downloads are recorded in the activity log.

## Application tracking and status management (Phase 7)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/applications` | student, employer, admin | List applications, scoped by role: a student sees their own, an employer sees applicants to their own postings, an admin sees all. |
| GET | `/students/applications`, `/students/applications/:id` | student or employer | The same data for the caller's own applications. An employer's outgoing applications are separate from the applicants to their postings. |
| GET | `/employer/jobs/:id/applications` | employer (owner) | Applicants of one posting. Someone else's posting returns `404`. |
| GET | `/applications/:id` | the student, the posting's employer, or an admin | Full details: documents, cover letter, history, and for employers/admins the applicant's contact details and recruitment profile. |
| GET | `/applications/:id/history` | same | The recorded status history. |
| PATCH | `/applications/:id/status` | the posting's employer only | `{ status: "shortlisted" | "accepted" | "rejected", remarks?, interviewScheduledAt? }`. An application starts as pending and cannot be moved back to pending. |

`GET /applications` query parameters: `status`, `jobId`, `q` (reference number, posting title, organization, and for employers/admins the applicant's name or email), `sort` (`recent`, `oldest`, `updated`, `title`, and `name` for employers/admins), `studentId` (admins only), `page`, `limit`. The response also includes `counts` per status for the current search and posting filters, which drive the status tabs.

**List and detail fields:** reference number, job title and organization, date applied (`appliedAt`), current `status`, `lastStatusUpdate` (the latest history entry), `documentCount`. Employers and admins also receive `applicant` (`name`, `email`, `contactNumber`).

**Privacy.** Employers receive the applicant's name, email, contact number, education, skills, work experience and certifications. They never receive age, sex or home address. Students are shown who acted on a history entry as themselves ("You"), the organization, or "Administrator", never a person's name or email.

**Status changes**
- Only the employer who owns the posting can change a status. Students cannot, other employers get `404`, and administrators can monitor but not decide, so reviewing applicants stays the employer's responsibility.
- Employers may set an application to shortlisted, accepted or rejected, but cannot move it back to pending. Shortlisting requires a future UTC ISO 8601 `interviewScheduledAt` value (for example, `2030-01-02T15:30:00.000Z`); it is recorded in the status history and shown to the student in their application timeline. Other status changes must not include an interview schedule. Setting the status it already has returns `400`. Remarks are optional, up to 1000 characters, and have HTML removed. Applicants to a closed posting can still be decided.
- Each change runs in one transaction that locks the application, updates its status, adds a history row (previous status, new status, who, when, remarks), creates the student's in-system notification (`notification_type = application_status`) and writes the activity log. Two simultaneous changes are applied one after the other, so the history is always an unbroken chain.
- The student's tracking page reflects the change immediately. Email delivery and the notification panel are added in Phase 8.

## Notifications and email (Phase 8)

| Method | Path | Purpose |
|---|---|---|
| GET | `/notifications` | The signed-in user's notifications, newest first. Query: `unread=true`, `page`, `limit` (default 15, maximum 50). Returns `notifications`, `unreadCount` and `pagination`. |
| GET | `/notifications/unread-count` | `{ unreadCount }`, used for the navigation badge. |
| PATCH | `/notifications/:id/read` | Marks one of your notifications read (safe to repeat). Someone else's notification returns `404`. Returns the new `unreadCount`. |
| PATCH | `/notifications/read-all` | Marks all of your notifications read. |

Each notification has `title`, `message`, `type`, `isRead`, `createdAt`, `relatedApplicationId` and `relatedApplicationReference`, and `relatedJobPostingId` and `relatedJobTitle`.

**What creates notifications and emails**

| Event | In-system notification | Email |
|---|---|---|
| Password reset | none | the reset code |
| Password changed | none | confirmation |
| Administrator creates an account | none | instructions to set a password |
| Student submits (or resubmits) an application | student: "Application submitted" with the reference number. Employer: "New application". | student: confirmation with the reference. Employer: new application alert. |
| Employer changes an application's status | student, with the employer's remarks | student |
| Administrator allows a resubmission | student | student |
| Administrator closes a posting | the posting's employer | the posting's employer |
| A posting's deadline passes | the posting's employer ("closed automatically") | the posting's employer |
| A matching posting is about to close | student ("Application deadline approaching") | student |

In-system notifications are written in the same database transaction as the event that causes them, so a notification never exists for something that did not happen. Emails are sent after the transaction commits. If the mail server is down, the action still succeeds and the in-system notification is still there; the failure is only written to the server log.

**Deadline reminders.** A student is reminded 3 days and again 1 day before an open posting closes, but only if the posting matches their profile (the same rules as "Recommended for you") and they have not applied. Postings that are drafts, scheduled, closed, or from an inactive employer are ignored. Each reminder is recorded in `deadline_reminders` and claimed before sending, so it is sent at most once per student per posting, even if the job runs on several servers at the same time. A student who first becomes eligible one day before the deadline receives one reminder, not two.

**Email content.** Every email has an HTML and a plain-text version, escapes any user-supplied text, and links back into the portal.

## Administration and monitoring (Phase 9, role: admin)

All endpoints below are admin-only. Students, employers and anonymous visitors receive `403` or `401`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/dashboard` | Users (total, students, employers, administrators, inactive), postings (total, jobs, internships, open, closed, drafts, scheduled, removed, closing within 7 days), applications (total and by status), the last seven days, the five postings with the most applicants, and the ten most recent activity entries. |
| GET | `/admin/jobs` | Every posting, drafts included. Query: `q` (title), `company`, `employerId`, `type`, `status` (`draft`, `scheduled`, `open`, `closed`, `removed`), `deadlineWithin` (open postings closing within N days), `sort` (`recent`, `oldest`, `deadline`, `applicants`, `title`), `page`, `limit`. |
| GET | `/admin/jobs/:id` | Full details of any posting, including the employer's contact email and removal information. |
| POST | `/admin/jobs/:id/remove` | `{ reason }` (5 to 500 characters). Soft removal, described below. |
| POST | `/admin/jobs/:id/restore` | Brings a removed posting back (it stays closed until reopened). |
| DELETE | `/admin/jobs/:id` | Permanently deletes the posting, its applications, submitted documents, and saved entries. Uploaded application files are also removed. |
| GET | `/admin/applications` | All applications. Query: `status`, `jobId`, `studentId`, `q`, `sort`, `page`, `limit`. Same shape as the employer list, plus `resubmissionAllowed`. |
| GET | `/admin/status-changes` | Every status change, newest first, with the application, opportunity, student, who acted, from and to status, and remarks. Query: `status` (new status), `kind` (`decisions` for employer decisions, `submissions`), `q`, `page`, `limit`. |
| GET | `/admin/activity-logs` | The audit log, newest first, with the user's name, email and role, the details and the IP address. Query: `q`, `action`, `userId`, `from` and `to` (YYYY-MM-DD), `page`, `limit` (maximum 100). Also returns every action name that exists, for filter menus. |
| GET / PUT | `/admin/settings` | `GET` returns the editable switches, a read-only view of the configuration (no secrets or credentials) and when each background job last ran. `PUT` accepts `registrationEnabled` and `deadlineRemindersEnabled` (booleans). Unknown keys are refused. |
| POST | `/admin/maintenance/close-expired` | Closes expired postings now and returns `{ closed }`. |
| POST | `/admin/maintenance/send-reminders` | Sends deadline reminders now and returns `{ sent }`. Returns `409` while reminders are switched off. |
| GET | `/settings/public` | Public: `{ registrationEnabled }`. The registration page uses it. |

Existing endpoints that administrators also use: `PUT /jobs/:id` (edit any posting), `PATCH /jobs/:id/status` (close or reopen), `GET /applications/:id` (application details), `PATCH /applications/:id/resubmission` (allow or withdraw a resubmission), and the user management endpoints from Phase 3.

**Removing a posting.** Removing is not deleting. The posting disappears from browsing, search, recommendations and reminders, and new applications to it are refused. Its employer can no longer edit, close, reopen or delete it (`409 POSTING_REMOVED`) and is told why by notification and email, but still sees the applicants and can still decide them. Students keep their application records. An open posting is also closed; a draft stays a draft. An administrator can restore it. Employers may permanently delete only postings without applications; administrators can permanently delete any posting, which also removes its applications and uploaded files.

**Settings.** `registrationEnabled = false` makes `POST /auth/register` return `403 REGISTRATION_CLOSED`; existing users can still sign in. `deadlineRemindersEnabled = false` stops the reminder job and the manual run. Every real change is written to the activity log.

## Saved opportunities, document library and organizations (Phase 10)

### Saved opportunities (role: student or employer)

| Method | Path | Purpose |
|---|---|---|
| GET | `/students/saved` | The caller's saved postings, newest save first. Query: `status` (`all`, `open`, `closed`), `page`, `limit` (maximum 50). Each item is a normal opportunity card plus `saved: true`, `savedAt` and `applied`. Postings that were removed, or whose employer is no longer active, are left out; closed postings stay. |
| PUT | `/students/saved/:jobId` | Saves a posting. Idempotent. Returns `{ saved: true, savedCount }`. `404` for drafts, scheduled, removed or unknown postings; `409 SAVED_LIMIT` after 200 saved postings. |
| DELETE | `/students/saved/:jobId` | Removes it. Idempotent. Returns `{ saved: false, savedCount }`. |

Students also receive a boolean `saved` on every card in `GET /jobs` and on the dashboard lists, and on `GET /jobs/:id`. Visitors, employers and administrators never receive the field. The student dashboard `stats` gains `savedJobs`.

### Document library (role: student or employer)

| Method | Path | Purpose |
|---|---|---|
| GET | `/students/documents` | `{ documents: [{ id, label, name, size, createdAt }], limit: 20 }`. The stored path is never returned. |
| POST | `/students/documents` | Multipart: `file` (PDF, DOC, DOCX, JPG, PNG, up to 5 MB, contents verified) and `label` (2 to 100 characters, markup removed). `201`. `409 LIBRARY_FULL` at 20 documents. A rejected upload is deleted from disk. |
| GET | `/students/documents/:id/download` | The owner only. Another user's document answers `404`, exactly like a missing one. |
| DELETE | `/students/documents/:id` | Deletes the row and the file. Applications that used it are not affected. |

**Using the library in an application.** `POST /applications` accepts `libraryDocumentIds` (repeat the field, one id each). Each chosen document is copied into the application, takes the library label as its type, and counts toward the "required documents" check and the 8-document limit. An id that does not belong to the student gives `400` with `errors.documents`. Because the application keeps its own copy, deleting a library document later never changes a submission, and the employer can still download it.

### Organizations (public)

| Method | Path | Purpose |
|---|---|---|
| GET | `/organizations` | Active employers. Query: `q` (name; `%` and `_` are matched literally), `hasOpenings=true`, `page`, `limit` (maximum 50). Each item: `id`, `name`, `hasLogo`, `address`, a short `description`, `openPostings`. |
| GET | `/organizations/:id` | `{ organization: { ..., description, contactPerson }, openings: [cards] }`. Only open, public postings are listed. Deactivated employers, non-employers and unknown or malformed ids give `404`. Email addresses and phone numbers are never included. |

## Analytics and reports (Phase 11)

Periods are 7, 30, 90 or 365 days (`days`, default 30); anything else is `400`. Daily series contain one entry for every calendar day, with zeros, so charts have no gaps.

### Employer (role: employer, own postings only)

| Method | Path | Purpose |
|---|---|---|
| GET | `/employer/analytics` | `totals` (applications in the period, by status, `decided`, `shortlistRate`, `acceptanceRate`), `averageDecisionHours` (submission to the employer's first decision; `null` when there is none), `applicationsPerDay`, `postings` (all-time per posting: applicants, status counts, `acceptanceRate`, `saves`, and `status` of `open`, `closed` or `removed`; drafts excluded) and `topApplicantSkills` (counts of distinct applicants per skill, case-insensitive, never names). |
| GET | `/employer/reports/applicants.csv` | CSV of applicants to the employer's postings: reference, name, email, contact number, posting, applied, status, last updated. Never includes age, sex or address. Query: `status`, `jobId`, `from`, `to` (YYYY-MM-DD). |

### Administrator (role: admin)

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/analytics` | `totals` (`newUsers`, `newApplications`, `newPostings`, applications by status, `acceptanceRate`), `averageDecisionHours`, `newUsersPerDay`, `applicationsPerDay`, `postingsPerDay`, `postingsByCategory`, `postingsByEmploymentType`, `topEmployers` (top 10 by applicants, with `responseRate`), `skillsInDemand` (open postings) and `studentSkills` (active students). |
| GET | `/admin/reports/:type.csv` | `type` is `users`, `postings`, `applications` or `activity`. Optional `from` and `to`. At most 20,000 rows. Unknown types give `404`. Password hashes, tokens and one-time codes are never exported. |

**CSV safety.** Files are UTF-8 with a byte-order mark (Excel shows names correctly), values with commas, quotes or line breaks are quoted, and any value starting with `=`, `+`, `-`, `@` or a tab gets a leading apostrophe so a spreadsheet cannot run it as a formula. Responses are sent with `Cache-Control: no-store`. Each export is written to the activity log (`REPORT_EXPORTED`). Invalid dates, including impossible ones such as `2026-02-31`, give `400`.
