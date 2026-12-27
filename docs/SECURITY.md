# Security

## Implemented and tested
- **Passwords:** bcrypt (cost 12). Login returns one generic error for an unknown account or a wrong password and spends equal time on both. Password rules: 8+ characters with a letter and a number.
- **Sessions with real revocation:** signed JWT (HS256) carrying the user's `tokenVersion`. Changing or resetting a password, "sign out of all devices", and a moderator restricting an account bump that version, so every older token stops working immediately. Roles and account status are re-read from the database on every request.
- **Password reset:** the emailed token is random (256 bit), stored only as a SHA-256 hash, valid 1 hour, single use, and the response is identical whether or not the email exists (no account enumeration). Without SMTP no email is sent and the UI says so.
- **Authorization on the server:** `requirePermission()` plus ownership checks in handlers (captain, organizer, party to a contract, party to a dispute, buyer/seller of an order, recipient of a prize). Hiding a button is cosmetic; the test suites assert 401/403/404 on the API.
- **Privacy by design:** private profiles and draft tournaments return 404; in-game UIDs are masked publicly; room credentials only reach the organizer, admins and approved participants; agreements are visible only to their parties (staff only through an assigned dispute, and that access is audit logged); reporters are never shown to the reported party; moderator notes are staff-only.
- **Contracts and disputes are not legal documents:** every agreement screen and record carries the disclaimer that they are electronic records, not legal advice and not automatically legally binding. Acceptance stores content hash, consent version, timestamp, IP and user agent. Appeals must be reviewed by a different moderator than the original decision.
- **Uploads:** only PNG, JPEG, WebP and PDF; the file's real content (magic bytes) must match its declared type; 5 MB limit; stored in a private bucket (Supabase) or local disk in development and **disabled in production without credentials**; served only to the uploader or to parties and staff of the dispute/report it is attached to, with `nosniff`, `no-store` and a sandboxing CSP.
- **Money:** EsportsGrid never processes, holds or moves money and never delivers in-game currency. Prizes and marketplace orders are *records* of what the parties report. Top-up sellers must be identity-verified and confirm legitimate sourcing; every marketplace listing is moderated before it is live and edits return it to review.
- **Validation:** every body and query is parsed with Zod; 100 KB JSON limit (413 above that, not a 500); LIKE patterns escaped; malformed ids return 404, never reach SQL.
- **Integrity:** unique constraints and partial indexes prevent duplicate registrations, UIDs, orders, reviews, prizes; state changes use compare-and-set updates so double clicks and races cannot skip steps.
- **Database defence in depth:** migration `0006_enable_rls.sql` enables row level security on every table with no policies, so Supabase's public Data API (`anon`/`authenticated` keys) can read nothing. The API connects as the database owner and is unaffected. A test fails if any table lacks RLS, so new tables cannot slip through. **When you add a table, add a migration that enables RLS on it.**
- **Rate limiting:** global, stricter on `/auth`, and extra limits on uploads, contact form (plus honeypot) and reports. **Headers:** helmet. **CORS:** explicit allow-list.
- **Audit log:** role changes, suspensions, restrictions, verification, status changes, results, contracts, disputes, appeals, prizes, listings, settings, exports and deletions (actor, before/after, IP).
- **Account control:** self-service data export (JSON) and deletion by anonymisation (blocked while you still captain a team, own an organization, run an unfinished tournament, or have open orders/disputes). Records other people rely on are kept, attached to "Deleted user".
- **Secrets:** environment only, validated at boot; `.env` is git-ignored; the web bundle contains no keys. Supabase service key is server-side only.
- **Errors:** no stack traces in production; unexpected errors are logged as one JSON line and optionally posted to `ERROR_WEBHOOK_URL`.
- **Dependencies:** `npm audit --omit=dev` reported 0 vulnerabilities for server and web when last run; CI repeats it.

## Known limitations (read before launch)
1. **JWT in `localStorage`.** An XSS bug could steal a token. Mitigations: React escaping, no `dangerouslySetInnerHTML` (article text is rendered by a small safe renderer), helmet. Before large-scale launch consider HttpOnly secure cookies plus CSRF protection.
2. **No MFA.**
3. **No email verification of sign-up addresses.** Reset links go to the address on file.
4. **No malware scanning of uploads** (type and content checks only).
5. **Rate limiting is in-memory per API instance.** Use a shared store (Redis) if you run several instances. The reminder scheduler is safe with several instances (de-duplicated by database key).
6. **No independent penetration test has been done.** The automated checks here are not a substitute.
7. **Not connected / not verified here:** Supabase Storage, SMTP email and the error webhook are implemented behind configuration but have **not** been exercised against real services from this build environment. Test them in your own deployment.
8. Marketplace and prize flows are bookkeeping only; disputes are decided by human moderators. Nothing here is legal, financial or tax advice.

## Reporting
Open a private security advisory on the repository or contact the project owner; do not file public issues for vulnerabilities.
