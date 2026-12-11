# Campus Internship and Job Portal

React (Vite) + Express.js + PostgreSQL. One unified password-only sign-in for students, staff/employers and administrators.

> Status: **All phases are complete.** 1 foundation and schema, 2 registration and authentication, 3 profiles and accounts, 4 student dashboard and job discovery, 5 posting management, 6 applications, 7 tracking and status management, 8 notifications and email, 9 administrator dashboard and monitoring, 10 saved opportunities, document library and organization pages, 11 analytics and CSV reports, 12 final documentation and full test pass. See `docs/TEST_REPORT.md` for results.

## Requirements
Node.js 18+, PostgreSQL 14+.

## Setup

1. **Install dependencies**: `npm install`
2. **Create the database** (see `database/README.md`).
3. **Configure the server**: copy `.env.example` to `.env` (project root) and fill in `DATABASE_URL`, `JWT_SECRET` and `OTP_PEPPER`. Generate each secret with
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
4. **Run migrations**: `npm run migrate`
5. **Create the first administrator** (hidden password prompt, nothing written to disk): `npm run create-admin`.
   Create an employer account the same way with `npm run create-admin -- --role=employer`.
5b. **Test logins** (development only): `npm run seed:accounts` creates (or resets) an admin `muammartiblani28+admin@gmail.com` / `Admin@12345` and an employer `muammartiblani28+employer@gmail.com` / `Employer@12345`. Remove with `npm run seed:accounts -- --remove`. Refuses to run when `NODE_ENV=production`.
6. **Optional demo data** (development only): `npm run seed:demo` adds sample employers and 11 sample postings so the browse and dashboard screens have something to show. Remove it with `npm run seed:demo -- --remove`. The script refuses to run when `NODE_ENV=production`.
7. **Start**: `npm run dev` (API on port 4000 and client on port 5173 together), or `npm run server` and `npm run client` in separate terminals. Open http://localhost:5173.

## Background jobs
Two jobs start with the server: closing postings whose deadline has passed (`AUTO_CLOSE_INTERVAL_MINUTES`, default 60) and sending deadline reminders (`REMINDER_INTERVAL_MINUTES`, default 360). Set either to `0` to turn it off.

## Email
Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` in `.env`. Account creation and sign-in do not require email verification; password-reset codes are still emailed. With `SMTP_HOST` empty and `NODE_ENV=development`, emails (including password-reset codes) are printed to the server console instead of being sent. Production refuses to start without SMTP configured.

## Tests
- `npm run test:server` runs the end-to-end API suites against a real PostgreSQL database. Most files run in parallel; the tests in `server/tests/serial` run afterwards, one file at a time, because they run the background jobs or change system-wide settings that every user shares. The suites spawn the API on ports 4100 to 4111 and read password-reset codes from the dev email output. Use a disposable database.
- `npm run test:client` runs component tests (Vitest and Testing Library) for the login, registration, route guards, profiles, admin screens, opportunity browsing, the student dashboard, posting management, the application flow, saved opportunities, the document library, organization pages and analytics.
- `npm test` runs both.

## Uploaded files
Resumes, profile photos, logos and application documents are saved under `uploads/` (override with `UPLOAD_DIR`), with random names. They are never served as static files: every download goes through an authenticated API endpoint that checks who is asking. Uploads are limited by type and size (resume: PDF/DOC/DOCX up to 5 MB; photo and logo: JPG/PNG/WebP up to 2 MB) and the file contents must match the extension. Back this folder up and keep it out of version control.

## Structure
`src/` React app (with `index.html`, `vite.config.js` and `public/` at the root), `server/` Express API, `database/` migrations and schema, `uploads/` stored files, `docs/` documentation.
