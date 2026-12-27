# Project structure

```
esportsgrid/
  README.md
  docs/                         all documentation (DATABASE_SCHEMA and API_ENDPOINTS are generated)
  scripts/                      backup.sh, gen-docs.py
  .github/workflows/ci.yml      typecheck, tests, build, audit
  render.yaml                   deploy blueprint
  server/                       Express API
    .env.example
    drizzle/                    SQL migrations 0000-0006 (+ meta/); 0006 enables RLS
    drizzle.config.ts
    scripts/
      create-admin.ts           first Super Administrator (production-safe)
      seed-demo.ts              DEMO DATA ONLY; refuses NODE_ENV=production
    src/
      index.ts                  process entry, listens on PORT
      app.ts                    middleware, route mounting, /health
      config/env.ts             Zod-validated environment
      db/schema.ts              tables, enums, constraints, indexes
      db/client.ts              pg Pool + Drizzle (SSL via DATABASE_SSL)
      db/migrate.ts             applies migrations and syncs RBAC
      lib/                      auth (bcrypt/JWT), rbac matrix, errors, http helpers
      middleware/               authenticate, requireAuth, requirePermission, error handler
      modules/                  auth, account, users(+players), teams, organizations, tournaments,
                                matches, leaderboards, notifications, admin, identity, network,
                                recruitment, contracts, safety (disputes/reports/uploads),
                                marketplace, ops (staff, analytics, prizes, academy, settings, contact)
      services/                 scoring, standings, audit, notify, identity/trust, recommend,
                                storage, mailer, reminders, errorReport, contractTemplates
    tests/                      Vitest + Supertest integration tests (real Postgres)
  web/                          React SPA
    vercel.json                 SPA rewrite
    src/
      App.tsx                   routes (public / app / admin), lazy-loaded pages
      components/ui/            design-system primitives (Button, Card, Dialog, Form fields...)
      components/layout/        PublicLayout, AppLayout (sidebar + mobile drawer)
      components/tournament/    register modal, manage panel, standings table, awards, prizes
      components/identity|network|safety   identity card, follow/connect buttons, report + evidence upload
      lib/                      api client, auth context, hooks, types, utils
      pages/public|auth|app|admin
```

Frontend and backend are separate packages with no shared runtime code; the web app reaches data only through the REST API.
