# Endpoint index

Generated from the route files by `scripts/gen-docs.py`. Base path `/api/v1`. **Access** shows what the route declares itself: `Auth` = signed-in user, a backticked name = RBAC permission, `see handler` = public or a router-level/ownership rule (see the module and [API_DOCUMENTATION.md](API_DOCUMENTATION.md)).

| Method | Path | Access | Module |
|---|---|---|---|
| GET | `/academy` | see handler | ops.ts |
| POST | `/academy` | `academy:write` | ops.ts |
| PATCH | `/academy/:id` | `academy:write` | ops.ts |
| POST | `/academy/:id/publish` | `academy:write` | ops.ts |
| POST | `/academy/:id/unpublish` | `academy:write` | ops.ts |
| GET | `/academy/:slug` | see handler | ops.ts |
| GET | `/academy/manage/list` | `academy:write` | ops.ts |
| POST | `/account/delete` | Auth | account.ts |
| GET | `/account/deletion-check` | Auth | account.ts |
| GET | `/account/export` | Auth | account.ts |
| GET | `/account/notification-preferences` | Auth | account.ts |
| PUT | `/account/notification-preferences` | Auth | account.ts |
| POST | `/achievements` | Auth | identity.ts |
| DELETE | `/achievements/:id` | Auth | identity.ts |
| GET | `/achievements/me` | Auth | identity.ts |
| GET | `/admin/audit-logs` | `admin:audit` | admin.ts |
| GET | `/admin/contact-messages` | `mod:review` | ops.ts |
| GET | `/admin/finance/summary` | `admin:finance` | ops.ts |
| GET | `/admin/organizations` | `admin:orgs` | admin.ts |
| POST | `/admin/organizations/:id/verify` | `admin:orgs` | admin.ts |
| GET | `/admin/overview` | `admin:access` | admin.ts |
| GET | `/admin/settings` | `admin:settings` | ops.ts |
| GET | `/admin/tournaments` | `admin:tournaments` | admin.ts |
| GET | `/admin/users` | `admin:users` | admin.ts |
| PATCH | `/admin/users/:id` | `admin:users` | admin.ts |
| PUT | `/admin/users/:id/roles` | `admin:roles` | admin.ts |
| POST | `/auth/change-password` | Auth | auth.ts |
| GET | `/auth/config` | see handler | auth.ts |
| POST | `/auth/forgot-password` | see handler | auth.ts |
| POST | `/auth/login` | see handler | auth.ts |
| POST | `/auth/logout-all` | Auth | auth.ts |
| GET | `/auth/me` | Auth | auth.ts |
| POST | `/auth/register` | see handler | auth.ts |
| POST | `/auth/reset-password` | see handler | auth.ts |
| GET | `/availability` | Auth | recruitment.ts |
| POST | `/availability` | Auth | recruitment.ts |
| DELETE | `/availability/:id` | Auth | recruitment.ts |
| GET | `/calendar` | Auth | recruitment.ts |
| POST | `/contact` | see handler | ops.ts |
| GET | `/contracts` | Auth | contracts.ts |
| POST | `/contracts` | Auth | contracts.ts |
| GET | `/contracts/:id` | Auth | contracts.ts |
| PATCH | `/contracts/:id` | Auth | contracts.ts |
| POST | `/contracts/:id/cancel` | Auth | contracts.ts |
| POST | `/contracts/:id/respond` | Auth | contracts.ts |
| POST | `/contracts/:id/send` | Auth | contracts.ts |
| GET | `/contracts/meta` | Auth | contracts.ts |
| GET | `/contracts/templates` | Auth | contracts.ts |
| POST | `/contracts/templates` | Auth | contracts.ts |
| DELETE | `/contracts/templates/:id` | Auth | contracts.ts |
| GET | `/disputes` | Auth | safety.ts |
| POST | `/disputes` | Auth | safety.ts |
| GET | `/disputes/:id` | Auth | safety.ts |
| POST | `/disputes/:id/appeal` | Auth | safety.ts |
| POST | `/disputes/:id/evidence` | Auth | safety.ts |
| POST | `/disputes/:id/messages` | Auth | safety.ts |
| GET | `/identity/:key` | see handler | identity.ts |
| GET | `/identity/me` | Auth | identity.ts |
| GET | `/leaderboards/teams` | see handler | leaderboards.ts |
| POST | `/marketplace/listings` | Auth | marketplace.ts |
| GET | `/marketplace/listings/:id` | see handler | marketplace.ts |
| PATCH | `/marketplace/listings/:id` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/ACTIVE` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/DRAFT` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/PAUSED` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/pause` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/resume` | Auth | marketplace.ts |
| POST | `/marketplace/listings/:id/submit` | Auth | marketplace.ts |
| GET | `/marketplace/meta` | see handler | marketplace.ts |
| GET | `/marketplace/mine/listings` | Auth | marketplace.ts |
| GET | `/marketplace/orders` | Auth | marketplace.ts |
| POST | `/marketplace/orders` | Auth | marketplace.ts |
| GET | `/marketplace/orders/:id` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/accept` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/cancel` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/complete` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/decline` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/deliver` | Auth | marketplace.ts |
| POST | `/marketplace/orders/:id/review` | Auth | marketplace.ts |
| GET | `/matches/:id` | see handler | matches.ts |
| PATCH | `/matches/:id` | Auth | matches.ts |
| PUT | `/matches/:id/results` | `result:submit` | matches.ts |
| POST | `/matches/:id/results/verify` | `result:verify` | matches.ts |
| GET | `/moderation/achievements` | `mod:review` | identity.ts |
| POST | `/moderation/achievements/:id/review` | `mod:review` | identity.ts |
| GET | `/moderation/disputes` | `mod:review` | safety.ts |
| POST | `/moderation/disputes/:id/assign` | `mod:review` | safety.ts |
| POST | `/moderation/disputes/:id/note` | `mod:review` | safety.ts |
| POST | `/moderation/disputes/:id/resolve` | `mod:review` | safety.ts |
| GET | `/moderation/market/listings` | `admin:marketplace` | marketplace.ts |
| POST | `/moderation/market/listings/:id/review` | `admin:marketplace` | marketplace.ts |
| POST | `/moderation/market/reviews/:id/hide` | `admin:marketplace` | marketplace.ts |
| GET | `/moderation/reports` | `mod:review` | safety.ts |
| POST | `/moderation/reports/:id/decide` | `mod:review` | safety.ts |
| DELETE | `/moderation/risk-warnings/:id` | `mod:review` | safety.ts |
| GET | `/moderation/summary` | `mod:review` | identity.ts |
| POST | `/moderation/trust-records` | `mod:review` | identity.ts |
| GET | `/moderation/verification-requests` | `mod:review` | identity.ts |
| POST | `/moderation/verification-requests/:id/review` | `mod:review` | identity.ts |
| GET | `/network/connections` | Auth | network.ts |
| POST | `/network/connections` | Auth | network.ts |
| DELETE | `/network/connections/:id` | Auth | network.ts |
| POST | `/network/connections/:id/respond` | Auth | network.ts |
| DELETE | `/network/follow/:orgId` | Auth | network.ts |
| POST | `/network/follow/:orgId` | Auth | network.ts |
| GET | `/network/following` | Auth | network.ts |
| GET | `/network/org/:orgId` | Auth | network.ts |
| GET | `/notifications` | Auth | notifications.ts |
| POST | `/notifications/:id/read` | Auth | notifications.ts |
| POST | `/notifications/read-all` | Auth | notifications.ts |
| GET | `/organizations` | see handler | organizations.ts |
| POST | `/organizations` | `org:create` | organizations.ts |
| GET | `/organizations/:id` | see handler | organizations.ts |
| PATCH | `/organizations/:id` | Auth | organizations.ts |
| GET | `/organizations/:id/analytics` | Auth | ops.ts |
| GET | `/organizations/:id/staff` | Auth | ops.ts |
| POST | `/organizations/:id/staff` | Auth | ops.ts |
| DELETE | `/organizations/:id/staff/:userId` | Auth | ops.ts |
| POST | `/organizations/:id/verification` | Auth | organizations.ts |
| GET | `/players` | see handler | users.ts |
| GET | `/players/:username` | see handler | users.ts |
| POST | `/prizes/:id/confirm` | Auth | ops.ts |
| POST | `/prizes/:id/dispute` | Auth | ops.ts |
| POST | `/prizes/:id/mark-paid` | Auth | ops.ts |
| GET | `/recruitment` | see handler | recruitment.ts |
| POST | `/recruitment` | Auth | recruitment.ts |
| GET | `/recruitment/:id` | see handler | recruitment.ts |
| PATCH | `/recruitment/:id` | Auth | recruitment.ts |
| GET | `/recruitment/:id/applications` | Auth | recruitment.ts |
| POST | `/recruitment/:id/apply` | Auth | recruitment.ts |
| GET | `/recruitment/:id/recommendations` | Auth | recruitment.ts |
| POST | `/recruitment/:id/withdraw` | Auth | recruitment.ts |
| PATCH | `/recruitment/applications/:appId` | Auth | recruitment.ts |
| GET | `/recruitment/mine/applications` | Auth | recruitment.ts |
| GET | `/recruitment/mine/posts` | Auth | recruitment.ts |
| POST | `/reports` | Auth | safety.ts |
| GET | `/reports/mine` | Auth | safety.ts |
| GET | `/settings/public` | see handler | ops.ts |
| GET | `/teams` | see handler | teams.ts |
| POST | `/teams` | `team:create` | teams.ts |
| DELETE | `/teams/:id` | Auth | teams.ts |
| GET | `/teams/:id` | see handler | teams.ts |
| PATCH | `/teams/:id` | Auth | teams.ts |
| POST | `/teams/:id/invites` | Auth | teams.ts |
| DELETE | `/teams/:id/invites/:inviteId` | Auth | teams.ts |
| DELETE | `/teams/:id/members/:userId` | Auth | teams.ts |
| POST | `/teams/invites/:inviteId/respond` | Auth | teams.ts |
| GET | `/teams/invites/mine` | Auth | teams.ts |
| GET | `/teams/mine` | Auth | teams.ts |
| GET | `/tournaments` | see handler | tournaments.ts |
| POST | `/tournaments` | `tournament:create` | tournaments.ts |
| GET | `/tournaments/:id` | see handler | tournaments.ts |
| PATCH | `/tournaments/:id` | Auth | tournaments.ts |
| POST | `/tournaments/:id/achievements` | Auth | identity.ts |
| POST | `/tournaments/:id/achievements/auto-issue` | Auth | identity.ts |
| GET | `/tournaments/:id/prizes` | see handler | ops.ts |
| PUT | `/tournaments/:id/prizes` | Auth | ops.ts |
| GET | `/tournaments/:id/registrations` | see handler | tournaments.ts |
| POST | `/tournaments/:id/registrations` | `tournament:register` | tournaments.ts |
| DELETE | `/tournaments/:id/registrations/:rid` | Auth | tournaments.ts |
| PATCH | `/tournaments/:id/registrations/:rid` | Auth | tournaments.ts |
| GET | `/tournaments/:id/standings` | see handler | tournaments.ts |
| POST | `/tournaments/:id/status` | Auth | tournaments.ts |
| GET | `/tournaments/me/registrations` | Auth | tournaments.ts |
| POST | `/trust/endorsements` | Auth | identity.ts |
| DELETE | `/trust/records/:id` | Auth | identity.ts |
| GET | `/uploads/:id/file` | Auth | safety.ts |
| GET | `/uploads/status` | Auth | safety.ts |
| GET | `/users/me/game-accounts` | Auth | users.ts |
| POST | `/users/me/game-accounts` | `profile:edit` | users.ts |
| DELETE | `/users/me/game-accounts/:id` | Auth | users.ts |
| PATCH | `/users/me/profile` | `profile:edit` | users.ts |
| POST | `/verification-requests` | Auth | identity.ts |
| GET | `/verification-requests/mine` | Auth | identity.ts |

174 routes.
