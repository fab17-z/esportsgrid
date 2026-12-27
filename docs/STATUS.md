# Status: what is real, what is not

This page exists so nobody has to guess. "Tested" means an automated test in `server/tests` exercises it against a real PostgreSQL and passes (67 tests). "Browser-checked" means the page was opened in a real browser during development with no console errors or server errors.

## Fully implemented, tested and browser-checked
Accounts and sessions (including password change, sign-out everywhere, password reset flow with a captured test mailbox), profiles and game accounts, teams, organizations and verification, tournaments, registration, matches, results and standings, identity and QR page, trust passport and achievements, moderation queues, follow/connections/recruitment/availability, agreements, disputes and appeals, reports and risk warnings, uploads (local-disk mode), marketplace listings/orders/bookings/reviews, prize records, organization staff and analytics, Career Academy, platform settings, contact form, data export, account deletion, notification preferences, de-duplicated reminders, RLS and security baseline.

## Bookkeeping only (by design)
- **Money.** EsportsGrid does not process payments, hold funds, or deliver in-game currency. Prize "paid" and marketplace "delivered" are statements by the parties; recipients confirm or dispute. Admin "Finance records" are reports of those statements.
- **Contracts.** Electronic records with consent and a content fingerprint. Not legal advice and not presented as legally binding.
- **Disputes and reports.** Decided by human moderators; nothing is automatic.
- **Recommendations** are an explained points score, not machine learning.

## Implemented but NOT exercised against the real service
These work in tests with a stand-in (captured mailbox, local disk) but were **not** run against the real provider from the build environment. Test them once in your deployment:
- SMTP email (password reset and notification emails): set `SMTP_*`. Without it nothing is sent and the UI says so.
- Supabase Storage for uploads in production: set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Without them uploads are disabled in production.
- `ERROR_WEBHOOK_URL` error alerts.
- Deployment itself (Render / Vercel / Supabase). `render.yaml` and the guide are written but nothing was deployed.

## Not built
- Payment gateways, automated top-ups, or any game-publisher integration (none exist for this use and none are pretended).
- MFA, email verification at sign-up, malware scanning of uploads, HttpOnly-cookie sessions.
- Bangla interface (the language preference is stored; the UI is English).
- A native mobile app. The web app is responsive.
- Realtime updates (pages refetch; notifications poll).
- An independent security review or load test.

## Known rough edges
- The signed-in sidebar is long; consider grouping or collapsing sections.
- Public/private marketplace and Academy start empty on a fresh database (no seeded demo content for them).
