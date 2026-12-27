# EsportsGrid

**Compete. Connect. Build your legacy.** An esports ecosystem and tournament-management platform. First game: Garena Free Fire. First market: Bangladesh (BDT ৳, Asia/Dhaka).

All seven planned phases are implemented. Read [docs/STATUS.md](docs/STATUS.md) for exactly what is tested, what is only bookkeeping, and what has **not** been connected to real external services.

## What it does

| System | Features |
|---|---|
| **Identity & Trust** | Unique EsportsGrid ID with QR verification page, masked in-game UIDs, verification requests, achievements (claimed or auto-issued by results, moderator reviewed), transparent Trust Passport score with a visible breakdown, privacy controls |
| **Network & Recruitment** | Follow organizations, connections, recruitment / tryout / substitute posts and applications, availability and calendar, explained player recommendations |
| **Tournaments** | Solo / duo / squad tournaments, registration with roster and UID validation, matches with restricted room credentials, result entry and verification, configurable Free Fire scoring, standings, leaderboards, prize records, reminders |
| **Contracts & Disputes** | Agreement templates and drafts, tamper-evident acceptance records, disputes with evidence and a one-time appeal reviewed by a different moderator, reports with evidence, public risk warnings, secure uploads |
| **Marketplaces** | Services, crew hire (with bookings and conflict checks) and verified top-up sellers; moderated listings, orders, reviews. **No payments are processed** |
| **Management & Platform** | Organization staff and analytics, Career Academy, notification settings, data export and account deletion, password reset and session revocation, admin overview / users / verification / moderation / finance records / settings / contact inbox, audit log |

Every permission is enforced on the server (RBAC plus ownership checks), never only in the UI.

## Stack
- Web: React 19, Vite, TypeScript, Tailwind CSS v4, Radix primitives, Lucide, React Router, TanStack Query, React Hook Form, Zod, Framer Motion.
- API: Node.js 22, Express 5, TypeScript, Zod, Drizzle ORM, JWT, bcrypt, helmet, rate limiting.
- Database: PostgreSQL 14+ (Supabase-compatible), 47 tables, SQL migrations, row level security on every table.
- Tests: Vitest + Supertest against a real PostgreSQL (67 API tests).

## Quick start (one command)
Needs Node.js 22.12+. No PostgreSQL install needed.
```bash
npm run setup && npm start      # Windows: double-click start.bat
```
Open http://localhost:5173 and log in with `demo_admin@demo.esportsgrid.test` / `DemoPass123`.
If `server/.env` has a `DATABASE_URL`, that database is used instead.

## Manual start
```bash
cp server/.env.example server/.env      # set DATABASE_URL and JWT_SECRET
cd server && npm install
npm run migrate                          # migrations + roles/permissions
npm run seed:demo                        # optional, DEMO DATA ONLY (refuses in production)
npm run dev                              # http://localhost:4000

cd ../web && npm install && npm run dev   # http://localhost:5173
```
First real administrator (production-safe):
```bash
cd server && ADMIN_EMAIL=you@example.com ADMIN_USERNAME=admin ADMIN_PASSWORD='a-long-password' npm run create-admin
```
Demo accounts after `seed:demo` (password `DemoPass123`): `demo_admin@`, `demo_organizer@`, `demo_rr1@`, `demo_pp1@` + `demo.esportsgrid.test`.

## Checks
```bash
cd server && npm run typecheck && npm test
cd web && npx tsc -b && npm run build
./scripts/backup.sh                      # pg_dump with retention (needs DATABASE_URL)
DATABASE_URL=... python3 scripts/gen-docs.py   # regenerates DATABASE_SCHEMA.md and API_ENDPOINTS.md
```
CI (`.github/workflows/ci.yml`) runs typecheck, tests, build and `npm audit`. `render.yaml` is a deploy blueprint.

## Documentation
[STATUS](docs/STATUS.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [PROJECT_STRUCTURE](docs/PROJECT_STRUCTURE.md) · [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md) · [API_DOCUMENTATION](docs/API_DOCUMENTATION.md) · [API_ENDPOINTS](docs/API_ENDPOINTS.md) · [SETUP_GUIDE](docs/SETUP_GUIDE.md) · [DEPLOYMENT_GUIDE](docs/DEPLOYMENT_GUIDE.md) · [SECURITY](docs/SECURITY.md) · [TESTING](docs/TESTING.md)
