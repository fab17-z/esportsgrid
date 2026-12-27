# API documentation

Base URL: `/api/v1` (local: `http://localhost:4000/api/v1`). Health check: `GET /health`.

**Auth:** `Authorization: Bearer <jwt>` (from `POST /auth/login` or `/auth/register`). Roles and account status are re-read from the database on every request.

**Success:** `{ "data": ..., "meta"?: ... }` (`201` on creation). **Error:** `{ "error": { "code", "message", "details"? } }`.

| Status | Meaning |
|---|---|
| 400 `VALIDATION_ERROR` | Zod validation failed; `details` has per-field messages |
| 401 | Missing/invalid/expired token or bad credentials |
| 403 | Authenticated but not permitted (RBAC or ownership); `ACCOUNT_SUSPENDED` |
| 404 | Not found (also used for private drafts, to avoid leaking existence) |
| 409 | Uniqueness/conflict (`EMAIL_TAKEN`, `USERNAME_TAKEN`, `UID_TAKEN`, `DUPLICATE_REGISTRATION`, `DUPLICATE_UID`, ...) |
| 429 | Rate limited (global 300/min per IP; auth 30 failed attempts / 15 min) |

Legend - Access: **Public** = no token; **Auth** = any signed-in user; `perm` = requires that permission; **Owner** = ownership check in the handler (e.g. team captain, tournament organizer) with admin override where noted.

## Auth
| Method & path | Access | Notes |
|---|---|---|
| `POST /auth/register` | Public | `email, username, displayName, password` (8+ chars, letter + number). Returns user + token. |
| `POST /auth/login` | Public | Same generic error for unknown email and wrong password. |
| `GET /auth/me` | Auth | Current user, roles, permissions. |
| `POST /auth/logout` | Auth | Client discards its token. |
| `POST /auth/logout-all` | Auth | Revokes every token (bumps `tokenVersion`); returns a fresh token for this device. |
| `POST /auth/change-password` | Auth | `currentPassword`, `newPassword`; revokes other sessions, returns a fresh token. |
| `GET /auth/config` | Public | `{ passwordResetEmail }`: whether reset email can be delivered. |
| `POST /auth/forgot-password` | Public | Same response whether or not the email exists. |
| `POST /auth/reset-password` | Public | `token`, `newPassword`; single-use, 1 hour, revokes sessions. |

## Profiles and players
| Method & path | Access | Notes |
|---|---|---|
| `PATCH /users/me/profile` | `profile:edit` | displayName, bio, city, preferredRole, language (`en`/`bn`), isPublic. |
| `GET /users/me/game-accounts` | Auth | |
| `POST /users/me/game-accounts` | `profile:edit` | Free Fire UID + in-game name; UID globally unique. |
| `DELETE /users/me/game-accounts/:id` | Owner | Soft delete. |
| `GET /players` | Public | Search/pagination; only `isPublic` profiles. |
| `GET /players/:username` | Public | Public profile only; private profiles are 404. |

## Teams
| Method & path | Access | Notes |
|---|---|---|
| `GET /teams`, `GET /teams/mine`, `GET /teams/:id` | Public / Auth | |
| `POST /teams` | `team:create` | Creator becomes captain and gains `TEAM_CAPTAIN`. |
| `PATCH /teams/:id`, `DELETE /teams/:id` | Owner (captain) | |
| `POST /teams/:id/invites` | Owner (captain) | By username. |
| `DELETE /teams/:id/invites/:inviteId` | Owner (captain) | Revoke. |
| `GET /teams/invites/mine` | Auth | |
| `POST /teams/invites/:inviteId/respond` | Owner (invitee) | `{ "accept": true }` or `{ "accept": false }`. |
| `DELETE /teams/:id/members/:userId` | Owner (captain removes a member, or a member leaves) | The captain cannot leave (`CAPTAIN_CANNOT_LEAVE`); disband instead. |

## Organizations
| Method & path | Access | Notes |
|---|---|---|
| `GET /organizations`, `GET /organizations/:id` | Public | `:id` accepts id or slug. |
| `POST /organizations` | `org:create` | Grants `ORG_OWNER` and `ORGANIZER`. |
| `PATCH /organizations/:id` | Owner | |
| `POST /organizations/:id/verification` | Owner | Submits a verification request. |

## Tournaments
| Method & path | Access | Notes |
|---|---|---|
| `GET /tournaments` | Public | Filters, pagination. Drafts hidden except to their organizer/admin. |
| `POST /tournaments` | `tournament:create` | Includes `scoring` config (placement points, kill points, booyah bonus, tie-breakers). |
| `GET /tournaments/:id` | Public (drafts: Owner) | id or slug. |
| `PATCH /tournaments/:id` | Owner | |
| `POST /tournaments/:id/status` | Owner / admin | Allowed: DRAFT -> REGISTRATION_OPEN / CANCELLED; REGISTRATION_OPEN <-> REGISTRATION_CLOSED, either -> LIVE / CANCELLED; LIVE -> COMPLETED / CANCELLED. Opening requires a future deadline. Invalid moves return 409 `INVALID_TRANSITION`. |
| `POST /tournaments/:id/registrations` | `tournament:register` | Solo: own UID. Duo/squad: captain's team + roster with UIDs. Validates capacity, deadline, roster size, linked members, duplicates. |
| `GET /tournaments/:id/registrations` | Public (approved) / Owner (all) | |
| `PATCH /tournaments/:id/registrations/:rid` | Owner | Approve / reject with note; notifies the captain. |
| `DELETE /tournaments/:id/registrations/:rid` | Owner (captain) or organizer | Cancel. |
| `GET /tournaments/me/registrations` | Auth | |
| `GET /tournaments/:id/standings` | Public | Computed from **verified** results only. |
| `GET /tournaments/:id/matches` | Public | Room ID/password included only for the organizer, admins and approved participants. |
| `POST /tournaments/:id/matches` | Owner | Schedule a match. |

## Matches and results
| Method & path | Access | Notes |
|---|---|---|
| `GET /matches/:id` | Public | Same room restriction as above. |
| `PATCH /matches/:id` | Owner | Schedule, room details, status. |
| `PUT /matches/:id/results` | `result:submit` + Owner | Placement + kills per approved registration; points computed server-side from the tournament scoring config. Only while the tournament is LIVE (`TOURNAMENT_NOT_LIVE` otherwise). Re-submitting is audited (before/after) and sets results back to submitted, so standings only change after re-verification. |
| `POST /matches/:id/results/verify` | `result:verify` + Owner | Locks results into standings; audit logged. |

## Leaderboards, notifications
| Method & path | Access |
|---|---|
| `GET /leaderboards/teams` | Public |
| `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` | Auth (own only) |

## Admin (`admin:access` required for the whole router)
| Method & path | Permission |
|---|---|
| `GET /admin/overview` | `admin:access` |
| `GET /admin/users`, `PATCH /admin/users/:id` (suspend / reactivate) | `admin:users` |
| `PUT /admin/users/:id/roles` | `admin:roles` |
| `GET /admin/organizations`, `POST /admin/organizations/:id/verify` | `admin:orgs` |
| `GET /admin/tournaments` | `admin:tournaments` |
| `GET /admin/audit-logs` | `admin:audit` |

Roles: Player, Team Captain, Organization Owner, Tournament Organizer, Coach / Service Provider, Marketplace Seller, Moderator, Super Administrator (`server/src/lib/rbac.ts` holds the permission matrix; `npm run migrate` syncs it to the DB). Coach holds `academy:write`; Seller currently has player permissions (any verified user can list in the moderated marketplace).

## Phases 2-7 (summary)
The complete, generated list of every route with its declared access is in [API_ENDPOINTS.md](API_ENDPOINTS.md). Behaviour worth knowing:

| Area | Mount | Notes |
|---|---|---|
| Identity and trust | `/identity`, `/achievements`, `/trust`, `/verification-requests` | `GET /identity/:usernameOrEsportsId` is the public QR/profile view; UIDs are masked unless you own the record or are staff. Only PUBLIC trust records change the score. |
| Moderation | `/moderation/*` | `mod:review` for verification, achievements, trust records, reports, disputes; `admin:marketplace` for `/moderation/market/*`. Restricting an account needs `admin:users`. |
| Network and recruitment | `/network`, `/recruitment`, `/availability`, `/calendar` | Posts for teams/organizations are limited to captains and org managers. |
| Agreements | `/contracts` | Party-only. `POST /:id/send` and `/:id/respond` require `consent: true`; acceptance stores the content hash. Edits are blocked after sending. |
| Disputes, reports, uploads | `/disputes`, `/reports`, `/uploads` | Upload body is the raw file with its `Content-Type` (PNG, JPEG, WebP, PDF, 5 MB). Files are readable only by the uploader or parties/staff of the attached dispute or report. A dispute can link `orderId` (marketplace) or `contractId`. |
| Marketplace | `/marketplace` | `GET /listings` is public (approved only). Orders: `POST /orders`, then `accept`, `decline`, `deliver`, `complete`, `cancel`, `review`. Invalid transitions return 409 `BAD_STATE`; overlapping bookings return 409 `BOOKING_CONFLICT`. |
| Account | `/account` | `export`, `delete` (password + `confirm: "DELETE"`), `deletion-check`, `notification-preferences`. |
| Operations | `/organizations/:id/staff|analytics`, `/tournaments/:id/prizes`, `/prizes/:id/*`, `/academy`, `/settings/public`, `/contact` | Prize routes record what parties report; no money moves. |
| Platform admin | `/admin/finance`, `/admin/settings`, `/admin/contact-messages` | `admin:finance`, `admin:settings`, `mod:review`. |

Additional error codes: `BAD_STATE`, `DUPLICATE_ORDER`, `ALREADY_REVIEWED`, `NOT_DECIDED`, `ALREADY_APPEALED`, `APPEAL_WINDOW_CLOSED`, `DELETION_BLOCKED`, `SIGNUPS_DISABLED`, `INVALID_RESET_TOKEN`, `WRONG_PASSWORD`, `PAYLOAD_TOO_LARGE`.
