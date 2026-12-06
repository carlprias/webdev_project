# Test Report

Run after every page and function of Phases 1 to 11 was finished. Environment: Node.js 22, PostgreSQL 16, real HTTP against the real API and a real database (no mocked database).

## Result
| Suite | Files | Tests | Passed | Failed |
|---|---|---|---|---|
| Server API (end to end) | 11 | 123 | 123 | 0 |
| Client (components and flows) | 11 | 182 | 182 | 0 |
| **Total** | **22** | **305** | **305** | **0** |

The client also builds for production without errors (`npm run build`).

## Server suites
| File | Tests | Covers |
|---|---|---|
| auth.flow | 8 | Registration, one-time codes, sign-in, sessions, password reset |
| profile.admin | 11 | Profiles, photos, resumes, user management |
| jobs.discovery | 13 | Search, filters, sorting, recommendations, dashboard |
| postings | 11 | Employer postings, drafts, status, deletion rules |
| applications | 10 | Submission, documents, duplicates, closed postings, file access |
| tracking | 14 | Status changes, history, employer review, resubmission |
| notifications | 8 | Notifications, email, deadline reminders |
| admin.monitoring | 11 | Admin dashboard, removal and restore, activity log, settings |
| phase10 | 15 | Saved opportunities, document library, library documents in applications, organization pages |
| phase11 | 12 | Employer and admin analytics, CSV exports |
| serial/system | 9 | Background jobs and system-wide settings |

## Client suites
phase3 (9), phase4 (19), phase5 (16), phase6 (15), phase7 (21), phase8 (14), phase9 (29), phase10 (28), phase11 (19), ui (10), modal (2).

## What Phases 10 and 11 tests prove
- **Access control:** every new endpoint refuses visitors (401) and the wrong role (403); another student's saved items and documents are invisible and answer exactly like missing ones (404).
- **Input safety:** malformed ids, SQL-looking input, `%` wildcards, impossible dates, wrong periods, oversize and fake files are rejected cleanly; rejected uploads leave nothing on disk.
- **Limits:** 200 saved postings, 20 library documents, 8 documents per application (library files included).
- **Data accuracy:** employer analytics are checked against exact seeded numbers (totals, rates, average decision time, per-posting counts, saves, skills), including that other employers' data and drafts are excluded and the daily series has no gaps.
- **Privacy:** analytics and organization pages never contain names, emails or phone numbers where they should not; employer CSVs never contain age, sex, gender or address; exports never contain password hashes.
- **CSV safety:** formulas such as `=HYPERLINK(...)` are neutralised; commas and quotes are quoted.
- **Application integrity:** a library document satisfies a required document, is copied, and the employer can still download it after the student deletes the original.
- **User interface:** saving with rollback on failure, delete confirmation, form validation, empty and error states, period switching, report date range checks, navigation per role, and role-based route protection.

## Defects found by these tests and fixed
1. *Admin analytics query* failed with a SQL grouping error (found by the first run against the database).
2. *Applicant skill counts* counted applications instead of distinct students, so one student applying twice was counted twice.
3. *Report dates* such as `2026-02-31` produced a server error (500) instead of a validation error (400).

## Not covered
- Sending real email through an SMTP provider (the tests read the development email output).
- Visual layout in real browsers and on phones; only behaviour and accessibility roles are tested.
- Load and penetration testing.
