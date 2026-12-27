# Testing

```bash
cd server
npm run typecheck
npm test                    # 67 integration tests, real PostgreSQL
```
Tests run against a separate `esportsgrid_test` database that is migrated and wiped for each run; the runner refuses any database whose name does not end in `_test`. Set `TEST_DATABASE_URL` to use another server. Tests call the real Express app through Supertest, so routing, validation, auth, RBAC and SQL are all exercised together. Email is captured in an in-memory outbox (`services/mailer.ts`), and uploads use local disk.

| File | Covers |
|---|---|
| `api.test.ts` | Auth, profiles, teams, organizations, tournaments, registration rules, results, standings, admin RBAC |
| `identity.test.ts` | Identity card, UID masking, trust score, achievements, verification, privacy |
| `recruitment.test.ts` | Follows, connections, recruitment and applications, availability |
| `safety.test.ts` | Agreements (consent, hash, party-only access), disputes and appeals (different moderator), reports and warnings, restriction, uploads (spoofed files, access) |
| `marketplace.test.ts` | Moderated listings, top-up seller rules, order state machine and roles, booking conflicts, price snapshot, reviews, order disputes |
| `platform.test.ts` | Password change/reset, token revocation, export, deletion rules, notification preferences, reminders (sent once), prize flow, staff and analytics, Academy, settings, contact |
| `security.test.ts` | RLS on every table, headers, 413/400 handling, SQL metacharacters, malformed ids, no secret leakage, forged tokens |

## Manual / browser checks performed
Pages were opened in headless Chromium with a signed-in admin and checked for console errors and HTTP 5xx; key screens were inspected visually. This is a smoke test, not a full accessibility or cross-browser audit.

## Not covered
Load/performance tests, real SMTP and Supabase Storage, cross-browser matrix, screen-reader testing, penetration testing.
