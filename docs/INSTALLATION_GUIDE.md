# Installation Guide

## 1. Requirements
- Node.js 18 or newer and npm
- PostgreSQL 14 or newer
- An SMTP account for real email (required in production; optional in development)

## 2. Get the code and install
```
npm install
```

## 3. Create the database
```
createdb campus_portal
createuser portal_user --pwprompt        # or use an existing role
```
Grant the role ownership of the database. The tests create and delete rows, so use a separate disposable database for them (`DATABASE_URL` in `.env`).

## 4. Configure
Copy `.env.example` to `.env` (project root) and set at least:

| Setting | Meaning |
|---|---|
| `DATABASE_URL` | `postgres://user:password@localhost:5432/campus_portal` |
| `JWT_SECRET`, `OTP_PEPPER` | Long random strings. Generate each with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CLIENT_URL` | The address of the website, for cookies, CORS and links in emails |
| `PORT` | API port (default 4000) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Outgoing email |
| `UPLOAD_DIR` | Where uploaded files live (default `uploads/` in the project root) |
| `AUTO_CLOSE_INTERVAL_MINUTES`, `REMINDER_INTERVAL_MINUTES` | Background jobs, `0` turns one off |

## 5. Create tables and the first administrator
```
npm run migrate
npm run create-admin
npm run create-admin -- --role=employer
```
Migrations are recorded, so `npm run migrate` is safe to run again after an update.

## 6. Run
Development: `npm run dev` (or `npm run server` and `npm run client` in separate terminals), then open http://localhost:5173.

Production: set `NODE_ENV=production`, run `npm run build`, serve `dist/` from a web server that forwards `/api` to the Node process (HTTPS is required for secure cookies), and start the API with `npm start`. Production refuses to start without SMTP settings.

## 7. Check the installation
```
npm test
```
Expected: every server and client test passes (see `docs/TEST_REPORT.md`).

## 8. Backups and updates
- Back up the database and the uploads folder together.
- To update: pull the new code, `npm install`, `npm run migrate`, rebuild the client, restart the API.

## 9. Troubleshooting
| Symptom | Likely cause |
|---|---|
| `ECONNREFUSED` on port 5432 | PostgreSQL is not running or `DATABASE_URL` is wrong |
| No password-reset code arrives | SMTP is not configured. In development the code is printed in the server console |
| Browser shows sign-in loops | `CLIENT_URL` does not match the address in the browser, or the site is not on HTTPS in production |
| Uploads fail with a permissions error | The server user cannot write to `UPLOAD_DIR` |
