# Setup guide

## Prerequisites
Node.js 20+ (developed on 22), npm, PostgreSQL 14+ (local or Supabase).

## 1. Database

### Option A - local PostgreSQL
```bash
sudo -u postgres psql -c "create role esports login password 'esports' createdb;"
sudo -u postgres createdb -O esports esportsgrid
```
`DATABASE_URL=postgresql://esports:esports@localhost:5432/esportsgrid`, `DATABASE_SSL=false`.

### Option B - Supabase
1. Create a project at supabase.com and save the database password.
2. Project Settings -> Database -> Connection string. For a hosted API (Render/Railway) use the **pooler** URI (transaction or session mode); locally you can use the direct URI.
3. URL-encode special characters in the password. Set `DATABASE_SSL=true`.
4. The web app never talks to Supabase and must never contain Supabase keys. Only the API uses the `service_role` key, and only for private Storage (optional).

## 2. API
```bash
cd server
cp .env.example .env        # set DATABASE_URL, JWT_SECRET (32+ random chars), CORS_ORIGIN
npm install
npm run migrate             # creates tables, syncs roles and permissions
npm run dev                 # http://localhost:4000, check /health
```
The process refuses to start if `DATABASE_URL` or `JWT_SECRET` is missing or weak.

## 3. Web
```bash
cd web
npm install
npm run dev                 # http://localhost:5173; /api is proxied to localhost:4000
```
To point at another API: `VITE_API_URL=https://host/api/v1` (see `web/.env.example`) or `VITE_PROXY_TARGET` for the dev proxy.

## 4. First administrator and demo data
```bash
cd server
ADMIN_EMAIL=you@example.com ADMIN_USERNAME=admin ADMIN_PASSWORD='long-unique-password' npm run create-admin
npm run seed:demo           # optional; demo accounts and a demo tournament; blocked in production
```

## 5. Tests
```bash
cd server && npm test
```
Uses a separate `esportsgrid_test` database on the same server (created automatically; it is wiped on every run and the runner refuses any database whose name does not end in `_test`). Set `TEST_DATABASE_URL` to use another server.

## Environment variables

| Variable | Where | Required | Purpose |
|---|---|---|---|
| `DATABASE_URL` | server | yes | Postgres connection string |
| `DATABASE_SSL` | server | no (`false`) | `true` for Supabase |
| `JWT_SECRET` | server | yes | Signing key, 32+ chars |
| `JWT_EXPIRES_IN` | server | no (`7d`) | Session lifetime |
| `CORS_ORIGIN` | server | yes in prod | Comma-separated allowed web origins |
| `PORT`, `NODE_ENV` | server | no | |
| `RATE_LIMIT_MAX`, `RATE_LIMIT_AUTH_MAX` | server | no | Rate-limit tuning |
| `APP_URL` | server | no | Public web URL used in emailed links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | server | no | Email. Without `SMTP_HOST` no email is sent |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | server | no | Private evidence storage. Server-side only |
| `UPLOAD_DIR`, `UPLOAD_MAX_BYTES` | server | no | Local-disk uploads in development; size limit |
| `ERROR_WEBHOOK_URL` | server | no | Receives unexpected 5xx error summaries |
| `VITE_API_URL` | web (build time) | yes in prod | Public API base URL incl. `/api/v1` |
| `VITE_CONTACT_EMAIL` | web | no | Optional mailto shown on recovery page |

No payment gateway variables exist because no payments are processed.

## Migrations
Edit `server/src/db/schema.ts`, run `npm run generate` (creates a SQL file in `server/drizzle/`), review it, then `npm run migrate`. Commit generated files. Migrations are additive. For production use `npm run build` then `npm run migrate:prod`. Remember to enable row level security on any new table.
