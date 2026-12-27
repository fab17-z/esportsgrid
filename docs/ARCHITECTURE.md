# EsportsGrid Architecture

First written for Phase 1; sections 5, 8 and 9 and the module lists reflect the full system (phases 1-7). The ER diagram in section 2 shows the original core tables; the complete, generated schema is in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## 1. System architecture

```mermaid
flowchart LR
  subgraph Client["Browser (Vercel)"]
    W["React + Vite + TS<br/>Tailwind, React Router,<br/>TanStack Query, RHF + Zod,<br/>Framer Motion"]
  end
  subgraph API["API (Render / Railway)"]
    MW["Middleware<br/>helmet, cors, rate-limit,<br/>auth (JWT), RBAC, Zod validation"]
    RT["Routers<br/>auth, account, users, teams, orgs,<br/>tournaments, matches, identity, network,<br/>recruitment, contracts, disputes, reports,<br/>uploads, marketplace, ops, admin"]
    SV["Services<br/>scoring, standings, trust score,<br/>audit, notify (+email), storage,<br/>reminders, error reporting"]
    MW --> RT --> SV
  end
  subgraph Data["Supabase"]
    PG[("PostgreSQL")]
    ST[["Private Storage bucket (optional)"]]
  end
  W -- "REST /api/v1 (Bearer JWT)" --> MW
  SV -- "Drizzle ORM (node-postgres)" --> PG
  SV -.-> ST
```

Responsibilities: the web app never talks to the database directly; every
read/write passes through the API, which authenticates, authorizes (RBAC and
ownership checks), validates (Zod), then uses Drizzle ORM (transactions for critical
operations). Secrets live only in server environment variables.

## 2. Database relationships (Phase 1)

```mermaid
erDiagram
  User ||--o| UserProfile : has
  User ||--o{ UserRole : has
  Role ||--o{ UserRole : grants
  Role ||--o{ RolePermission : has
  Permission ||--o{ RolePermission : in
  User ||--o{ GameAccount : links
  User ||--o{ Organization : owns
  Organization ||--o{ OrganizationMember : has
  Organization ||--o{ Team : has
  User ||--o{ Team : captains
  Team ||--o{ TeamMember : has
  Team ||--o{ TeamInvite : invites
  User ||--o{ Tournament : organizes
  Tournament ||--|| ScoringConfig : "scored by"
  Tournament ||--o{ TournamentRegistration : receives
  TournamentRegistration ||--o{ RegistrationMember : roster
  Tournament ||--o{ Match : schedules
  Match ||--o{ MatchResult : records
  TournamentRegistration ||--o{ MatchResult : earns
  Tournament ||--o{ LeaderboardEntry : ranks
  User ||--o{ Notification : receives
  User ||--o{ AuditLog : performs
```

Constraints worth noting: `TournamentRegistration(tournamentId, teamId)` and
`(tournamentId, userId)` are unique (duplicate prevention at DB level);
`MatchResult(matchId, registrationId)` unique; `TeamMember(teamId, userId)`
unique; usernames/emails unique (case-insensitive via lower-casing in the API).

## 3. Folder structure (see PROJECT_STRUCTURE.md for the current tree)

```
esportsgrid/
  docs/                 architecture and design docs
  server/
    drizzle/            generated SQL migrations
    scripts/            create-admin, seed-demo
    src/
      config/           env validation (Zod)
      lib/              auth (bcrypt, JWT), rbac, errors, http helpers
      middleware/       auth, rbac, validate, rate-limit, error handler
      modules/          auth, users, teams, orgs, tournaments, matches,
                        results, leaderboards, notifications, admin
      services/         scoring, standings, audit, notify
      app.ts, index.ts
    tests/              vitest + supertest integration tests
  web/
    src/
      components/ui/    design-system primitives
      components/       layout, shared
      pages/            public / app / admin
      lib/              api client, auth context, utils
      hooks/            TanStack Query hooks
```

## 4. API architecture

Base path `/api/v1`. JSON envelope: `{ "data": ..., "meta"?: ... }` on success,
`{ "error": { "code", "message", "details"? } }` on failure.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Profile | `GET/PATCH /users/me/profile`, `GET/POST/DELETE /users/me/game-accounts`, `GET /players`, `GET /players/:username` |
| Teams | `GET/POST /teams`, `GET/PATCH /teams/:id`, `POST /teams/:id/invites`, `GET /teams/invites/mine`, `POST /teams/invites/:id/respond`, `DELETE /teams/:id/members/:userId` |
| Orgs | `GET/POST /organizations`, `GET/PATCH /organizations/:id`, `POST /organizations/:id/verification` |
| Tournaments | `GET/POST /tournaments`, `GET/PATCH /tournaments/:id`, `POST /tournaments/:id/publish`, `POST /tournaments/:id/registrations`, `GET /tournaments/:id/registrations`, `PATCH /tournaments/:id/registrations/:rid` (approve/reject), `DELETE /tournaments/:id/registrations/:rid` (cancel) |
| Matches | `GET/POST /tournaments/:id/matches`, `GET/PATCH /matches/:id` (room details restricted to approved participants/organizer), `PUT /matches/:id/results` (submit), `POST /matches/:id/results/verify` |
| Leaderboards | `GET /tournaments/:id/standings`, `GET /leaderboards/teams` |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` |
| Admin | `GET /admin/overview`, `GET /admin/users`, `PATCH /admin/users/:id`, `PUT /admin/users/:id/roles`, `GET /admin/organizations`, `POST /admin/organizations/:id/verify`, `GET /admin/audit-logs` |

## 5. Authentication and permission design

- **Passwords:** bcrypt (cost 12). **Sessions:** signed JWT (HS256, 7 days) sent
  as `Authorization: Bearer` and carrying the user's `tokenVersion`. User status
  and roles are re-read from the DB on every request, so suspension and role
  changes take effect immediately, and bumping `tokenVersion` (password change
  or reset, sign out everywhere, account restriction) revokes all older tokens.
- **Rate limiting:** global limiter plus a stricter limiter on `/auth/*`.
- **Roles:** `PLAYER` (default), `TEAM_CAPTAIN`, `ORG_OWNER`, `ORGANIZER`,
  `COACH`, `SELLER`, `MODERATOR`, `SUPER_ADMIN`. Guest = unauthenticated.
  Captain status is granted automatically when a user creates a team; organizer
  and org-owner roles are granted by creating an organization / by admin.
- **Permissions:** fine-grained strings (e.g. `tournament:create`,
  `result:verify`, `admin:users`) mapped to roles in the DB
  (`role_permissions`) and enforced by `requirePermission()` middleware.
  `SUPER_ADMIN` holds all permissions.
- **Ownership checks (in services):** only the tournament organizer (or admin)
  manages that tournament; only the team captain manages a team and registers
  it; room credentials are returned only to the organizer/admin and to
  participants of approved registrations.
- **Audit:** role changes, verification decisions, tournament publish,
  registration decisions, and every result submit/verify/edit write an
  `audit_logs` row with before/after JSON.

## 6. Scoring engine

Scoring is stored per tournament in `ScoringConfig` (JSON validated by Zod):
`placementPoints` (position → points), `killPoints`, `booyahBonus`,
`tieBreakers` (ordered: `total`, `booyahs`, `kills`, `bestPlacement`,
`lastMatch`). Points are computed by one pure function
(`services/scoring.ts`) used for result entry and standings — never
hardcoded elsewhere. Defaults follow common Free Fire squad formats and can be
changed per tournament.

## 7. Phase 1 MVP checklist (all done)

- [x] Monorepo, env validation, Drizzle schema + migration
- [x] Auth (register, login, me), RBAC, rate limiting
- [x] Player profile + game accounts
- [x] Teams + invitations + roster
- [x] Organizations (create, edit, admin verification)
- [x] Tournaments (create, publish, list, details) with scoring config
- [x] Registration (solo/duo/squad), roster validation, UID, approve/cancel, duplicate prevention
- [x] Matches (schedule, room info restricted), results submit + verify
- [x] Standings/leaderboard
- [x] Notifications (in-app)
- [x] Admin dashboard (overview, users, org verification, audit logs)
- [x] Web: landing, auth, dashboard, profile, teams, tournaments, match center, leaderboard, admin
- [x] Integration tests, typecheck, production build
- [x] README / setup / deployment / security docs, `.env.example`

## 8. Systems added in phases 2-7

| System | Key design decisions |
|---|---|
| Identity & Trust | `esportsId` per user; public identity view built server-side so private fields never leave the API; UIDs masked; **trust score is computed on request from stored records** with a visible breakdown (identity 25, UID 10, tournaments 25, reliability 20, endorsements 10, achievements 10, minus 15 per public warning); only verified results count toward stats. |
| Network & Recruitment | Follows, connections, posts and applications with ownership checks; recommendations are an explained points score (max 100) that lists why a player matched. |
| Contracts & Disputes | A contract's content hash is fixed when sent; each acceptance stores hash, consent version, time, IP and user agent. Disputes: one appeal within 14 days, assigned to a different moderator. Moderators cannot decide cases they are party to. Reports need evidence; a warning creates a public risk warning; restriction needs a super administrator. |
| Uploads | `services/storage.ts` adapter: Supabase Storage (private bucket) or local disk in development; disabled in production without credentials. Magic-byte validation; access checked per request. |
| Marketplace | Listings (moderated) -> orders (state machine with compare-and-set transitions) -> reviews (buyer only, once, after completion). Price is snapshotted on the order. Booking conflicts are checked in SQL on accept. No payment or delivery integration. |
| Platform | Prize records (bookkeeping), organization staff/analytics, Career Academy (safe text renderer), settings (announcement, sign-ups), contact inbox, reminders with database de-duplication keys, notification preferences (security and moderation notices cannot be muted), optional SMTP. |

## 9. Hardening (Phase 7)
Row level security on every table (migration `0006`, enforced by a test), security headers, 413/400 handling for bad bodies, central error reporting hook, `scripts/backup.sh`, CI workflow, `render.yaml`, dependency audit. See [SECURITY.md](SECURITY.md) and [STATUS.md](STATUS.md).
