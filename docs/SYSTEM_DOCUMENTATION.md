# System Documentation
Roles: student (public registration); employer and admin (provisioned by an administrator or npm run create-admin). The login page has no role selector; the role stored in the database decides the dashboard. Full documentation is completed in Phase 12.


## Phase 3 behavior notes
- Administrator-created accounts have no admin-chosen password. They are created verified and active, and the user sets a password with the normal Forgot password flow.
- Changing a user's role or status signs them out everywhere, so their next sign-in picks up the new role.
- Email addresses cannot be edited after registration (no unverified-address risk). An administrator can create a replacement account if needed.
- Students' resumes are visible only to the student and administrators until applications exist (Phase 6/7 adds employer access limited to applicants of their own postings).

## Phase 4 behavior notes
- Browsing is public. Anyone can search and read published postings; applying will require a student account (Phase 6).
- The Apply button is added in Phase 6 together with the application flow. Until then, a posting page shows details and, for visitors who are not signed in, a prompt to sign in.
- Search state is kept in the page URL, so a filtered search can be bookmarked or shared and the browser back button works.
- Dates (deadlines, opening dates) are plain calendar dates. "Today" is the database server's current date.

## Phase 5 behavior notes
- Postings have four states shown to employers: Draft, Scheduled (published, opening date in the future), Open, and Closed (closed by hand or past its deadline). Stored status is draft, open or closed.
- Employers can only see and change their own postings. Administrators can oversee all postings through the same endpoints; a dedicated admin postings screen arrives in Phase 9.
- Postings that received applications are never deleted, so students' application records are preserved. Close them instead.

## Phase 6 behavior notes
- The Apply Now button appears for signed-in students on open postings they have not applied to (or may resubmit). Visitors who are not signed in see "Sign in to apply", and after signing in a student lands back on that posting.
- The application keeps its own copy of the resume, so later changes to the profile resume never alter a submitted application.
- A written cover letter can satisfy a posting's "Cover letter" requirement, so students are not forced to attach a second file.
- The submitted application is shown with its reference number on the confirmation screen. The student's application list, status timeline and the employer's review screens are Phase 7.

## Phase 7 behavior notes
- The timeline a student sees is built only from recorded history, so a status that never happened never appears. A resubmission shows as its own entry.
- Administrators can see every application but cannot change a status. This keeps responsibility for reviewing applicants with the employer.
- Employers see only recruitment-relevant details about an applicant, and can download that applicant's resume and documents only for their own postings.
- Status changes create an in-system notification row now; the notification panel and email delivery come in Phase 8.

## Phase 8 behavior notes
- Students and employers have a Notifications page and an unread badge in the navigation. The badge refreshes every minute and immediately when a notification is read. Administrators do not receive notifications.
- Opening the related application or posting from a notification marks it as read.
- Reminders are targeted on purpose: reminding every student about every posting would be noise, so only students whose profile matches and who have not applied are reminded.
- Without SMTP settings (development only) emails are printed to the server console instead of being sent. Production refuses to start without SMTP configured.

## Phase 9 behavior notes
- The administrator dashboard counts every posting, including drafts, in the job and internship totals. Open, closed (including removed), drafts and scheduled always add up to the total, and the role counts always add up to the number of users.
- Administrators oversee but do not decide applications: they can see every application and every status change, and control resubmission, but only the owning employer changes a status.
- Posting removal is reversible and keeps every application. This is deliberate: deleting a posting would destroy students' records.
- The System Settings page shows the real configuration read-only and never displays secrets, passwords or keys.

## Phase 10 behavior notes
- Saving is for students only and works on any posting the public can see, including a closed one. A saved posting that is later removed by an administrator, or whose employer is deactivated, disappears from the list and returns if it is restored.
- The document library is a convenience, not a record. Submitting an application copies the chosen files, so deleting or replacing a library document never alters what an employer already received.
- Organization pages are public and show only active employers, their description, address, contact person and open positions. Contact email and phone stay private.
- Student-facing pages live under `/student/...` so students keep their sidebar; visitors use the same pages under `/organizations`.

## Phase 11 behavior notes
- Employers see numbers for their own postings only. Applicant skills are shown as counts, never with names. Administrators see portal-wide totals.
- "Time to first decision" is measured from submission to the first status change made by the posting's employer. Applications with no decision yet are left out rather than counted as zero.
- Rates use the applications received in the chosen period; the per-posting table is all-time.
- CSV exports are limited to 20,000 rows, neutralise spreadsheet formulas, and are logged.

## Phase 12: finishing
- Added the Help and Privacy and terms pages and the footer links.
- Complete installation guide and test report: `docs/INSTALLATION_GUIDE.md`, `docs/TEST_REPORT.md`.
