# Database

PostgreSQL 14 or newer. Extensions used: `pgcrypto`, `citext` (both ship with the standard PostgreSQL contrib packages).

- `migrations/` holds ordered SQL files. `npm run migrate` applies any that are not yet recorded in the `schema_migrations` table.
- `schema.sql` is the full schema as of the latest migration, for reference or one-shot setup with `psql -f`.
- `seeds/` is reserved for optional seed data. No accounts are seeded; create the first administrator with `npm run create-admin`.

## Create the database

```sql
CREATE USER portal_user WITH PASSWORD 'choose-a-strong-password';
CREATE DATABASE campus_portal OWNER portal_user;
```

Then set `DATABASE_URL` in `.env` and run `npm run migrate` from the project root.
