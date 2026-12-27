# Deployment guide

Target layout: **Supabase** (Postgres + private Storage) <- **Render or Railway** (API) <- **Vercel or Render static** (web). `render.yaml` at the repository root is a blueprint for Render. **Nothing here has been deployed from this repository**; follow the steps and verify each checkpoint.

## 1. Database (Supabase)
1. Create the project; copy the **pooler** connection string.
2. Apply migrations from your machine (no server needed):
   ```bash
   cd server && npm ci && npm run build
   DATABASE_URL='postgresql://...pooler...' DATABASE_SSL=true NODE_ENV=production npm run migrate:prod
   ```
   Migration `0006` enables row level security on every table, so the Supabase Data API (`anon` key) exposes nothing. Any table you add later needs its own `enable row level security`; a test fails if one is missed.
3. Create the first admin: `ADMIN_EMAIL=... ADMIN_USERNAME=... ADMIN_PASSWORD=... npm run create-admin`.
4. **Storage for evidence uploads:** Storage -> new **private** bucket named `esportsgrid-private` (no public access, no policies). Copy the project URL and the `service_role` key into the **API's** environment only. Never into the web app.
5. **Backups:** Supabase Pro has daily backups and PITR. On any plan you can run `DATABASE_URL=... ./scripts/backup.sh ./backups 14` on a schedule (cron / CI) and store dumps off the server. Restore with `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" file.dump`. A restore of a dump into a scratch database was verified during development; test yours.

## 2. API (Render example; Railway is equivalent)
- Web Service, root directory `server`. Build `npm ci && npm run build`. Start `npm run migrate:prod && npm start`. Health check `/health`.
- Required: `NODE_ENV=production`, `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET` (new random 48+ chars), `CORS_ORIGIN` (exact web origin, no trailing slash), `APP_URL` (same web URL, used in emailed links).
- Optional: `SMTP_HOST/PORT/USER/PASS/MAIL_FROM` (password reset and notification email), `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `SUPABASE_STORAGE_BUCKET` (uploads), `ERROR_WEBHOOK_URL` (error alerts), rate-limit tuning.
- Without SMTP the reset page tells users email isn't available. Without Storage credentials uploads are disabled in production (evidence links still work).
- Run **one** API instance unless you move rate limiting to a shared store. The reminder scheduler runs inside the API process and is safe to run twice.
- Checkpoint: `curl https://<api>/health` returns `{"status":"ok"}`.

## 3. Web (Vercel)
- Root directory `web`, framework Vite, build `npm run build`, output `dist`. `web/vercel.json` rewrites all routes to `index.html`.
- Environment: `VITE_API_URL=https://<api>/api/v1` (build time). Optional `VITE_CONTACT_EMAIL`.
- Put the web URL into the API's `CORS_ORIGIN` and `APP_URL`, then redeploy the API.

## 4. Post-deploy checklist
1. Register, log in, edit profile; confirm a refresh keeps the session.
2. Admin login; `/api/v1/admin/overview` returns 200 for admin and 403 for a player token.
3. Password reset: request a link, confirm the email arrives (if SMTP set), reset, confirm old sessions are signed out.
4. Upload a PNG as dispute evidence; open it as a party (works) and as another user (404). Skip if Storage isn't configured.
5. Create a marketplace listing, approve it from Moderation, place an order from another account.
6. Check the Supabase Data API with the `anon` key returns no rows for any table.
7. Run the backup script once and test a restore.

## 5. Operations
- Rotate `JWT_SECRET` to end every session at once.
- Watch the API logs for lines starting `{"level":"error"` and set `ERROR_WEBHOOK_URL` for alerts.
- Free-tier hosts sleep; the first request after idle is slow and reminders only run while the API is awake. For dependable reminders use a plan that does not sleep.
- Never run `seed:demo` in production (it refuses when `NODE_ENV=production`).
