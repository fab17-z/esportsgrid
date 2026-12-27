# Database schema

PostgreSQL, managed with Drizzle ORM. Source of truth: `server/src/db/schema.ts`; applied migrations: `server/drizzle/*.sql`. Run `npm run generate` after editing the schema, then `npm run migrate`. **This file is generated** from the migrated database by `scripts/gen-docs.py`; do not edit it by hand.

Conventions: UUID primary keys, `created_at`/`updated_at` timestamptz, soft deletion (`deleted_at`) on users, game accounts, organizations and tournaments, explicit foreign-key delete behaviour, enums for statuses. Row level security is enabled on every table with no policies (see SECURITY.md).

**47 tables.**

## Enums

| Enum | Values |
|---|---|
| `academy_status` | DRAFT, PUBLISHED |
| `achievement_kind` | PLACEMENT, CERTIFICATE, AWARD, RECOGNITION |
| `application_status` | APPLIED, SHORTLISTED, SELECTED, REJECTED, WITHDRAWN |
| `availability_status` | AVAILABLE, UNAVAILABLE |
| `connection_status` | PENDING, ACCEPTED, DECLINED |
| `contact_status` | NEW, READ, RESOLVED |
| `contract_kind` | TEAM, PLAYER, ORGANIZATION, SPONSORSHIP, COACHING, CUSTOM |
| `contract_status` | DRAFT, SENT, ACTIVE, DECLINED, CANCELLED, EXPIRED |
| `dispute_category` | PRIZE_PAYMENT, RESULT_DISPUTE, CONTRACT_BREACH, CHEATING, HARASSMENT, MARKETPLACE_ORDER, OTHER |
| `dispute_message_kind` | MESSAGE, APPEAL, DECISION, INTERNAL_NOTE |
| `dispute_status` | OPEN, UNDER_REVIEW, RESOLVED, REJECTED, APPEALED |
| `invite_status` | PENDING, ACCEPTED, DECLINED, CANCELLED |
| `listing_category` | TOPUP, SERVICE, CREW |
| `listing_status` | DRAFT, PENDING, ACTIVE, PAUSED, REJECTED |
| `match_status` | SCHEDULED, LIVE, COMPLETED, CANCELLED |
| `member_role` | CAPTAIN, PLAYER, SUBSTITUTE, COACH |
| `order_status` | REQUESTED, ACCEPTED, DECLINED, DELIVERED, COMPLETED, CANCELLED, DISPUTED |
| `org_member_role` | OWNER, MANAGER, STAFF |
| `party_status` | PENDING, ACCEPTED, DECLINED |
| `post_status` | OPEN, CLOSED |
| `prize_status` | PLANNED, MARKED_PAID, CONFIRMED, DISPUTED |
| `recruitment_kind` | RECRUITMENT, TRYOUT, SUBSTITUTE |
| `registration_status` | PENDING, APPROVED, REJECTED, CANCELLED |
| `report_category` | SCAM, FAKE_PRIZE, IMPERSONATION, CHEATING, HARASSMENT, OTHER |
| `report_decision` | NONE, WARNING_ISSUED, RESTRICTION_RECOMMENDED, ACCOUNT_RESTRICTED, DISMISSED |
| `report_status` | PENDING, REVIEWING, ESCALATED, ACTION_TAKEN, DISMISSED |
| `result_status` | SUBMITTED, VERIFIED |
| `review_status` | PENDING, APPROVED, REJECTED |
| `stage_type` | GROUP, QUALIFIER, FINAL |
| `tournament_format` | SOLO, DUO, SQUAD |
| `tournament_status` | DRAFT, REGISTRATION_OPEN, REGISTRATION_CLOSED, LIVE, COMPLETED, CANCELLED |
| `trust_kind` | ENDORSEMENT, WARNING, DISCIPLINARY |
| `user_status` | ACTIVE, SUSPENDED, DELETED |
| `verification_kind` | PLAYER, SELLER, COACH |
| `verification_status` | UNVERIFIED, PENDING, VERIFIED, REJECTED |
| `visibility` | PUBLIC, PRIVATE |

## Tables

### `academy_articles`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| author_id | uuid | no |  |
| slug | character varying | no |  |
| title | character varying | no |  |
| summary | character varying | no |  |
| category | character varying | no |  |
| body | text | no |  |
| status | academy_status | no | 'DRAFT'::academy_status |
| published_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (author_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX academy_list_idx ON academy_articles USING btree (status, published_at)`
- `CREATE UNIQUE INDEX academy_slug_uq ON academy_articles USING btree (slug)`

### `audit_logs`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| actor_id | uuid | yes |  |
| action | character varying | no |  |
| entity_type | character varying | no |  |
| entity_id | character varying | yes |  |
| before | jsonb | yes |  |
| after | jsonb | yes |  |
| ip | character varying | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL`

Indexes:

- `CREATE INDEX audit_created_idx ON audit_logs USING btree (created_at)`
- `CREATE INDEX audit_entity_idx ON audit_logs USING btree (entity_type, entity_id)`

### `connections`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| requester_id | uuid | no |  |
| addressee_id | uuid | no |  |
| status | connection_status | no | 'PENDING'::connection_status |
| created_at | timestamp with time zone | no | now() |
| responded_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX connections_addressee_idx ON connections USING btree (addressee_id, status)`
- `CREATE UNIQUE INDEX connections_pair_uq ON connections USING btree (LEAST((requester_id)::text, (addressee_id)::text), GREATEST((requester_id)::text, (addressee_id)::text))`

### `contact_messages`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | yes |  |
| name | character varying | no |  |
| email | character varying | no |  |
| subject | character varying | no |  |
| message | text | no |  |
| status | contact_status | no | 'NEW'::contact_status |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL`

Indexes:

- `CREATE INDEX contact_status_idx ON contact_messages USING btree (status, created_at)`

### `contract_events`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| contract_id | uuid | no |  |
| actor_id | uuid | yes |  |
| action | character varying | no |  |
| note | text | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX contract_events_contract_idx ON contract_events USING btree (contract_id, created_at)`

### `contract_parties`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| contract_id | uuid | no |  |
| user_id | uuid | no |  |
| party_role | character varying | no |  |
| status | party_status | no | 'PENDING'::party_status |
| responded_at | timestamp with time zone | yes |  |
| accepted_hash | character varying | yes |  |
| consent_version | character varying | yes |  |
| legal_review_obtained | boolean | yes |  |
| ip_address | character varying | yes |  |
| user_agent | character varying | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX contract_parties_user_idx ON contract_parties USING btree (user_id)`
- `CREATE UNIQUE INDEX contract_parties_uq ON contract_parties USING btree (contract_id, user_id)`

### `contract_templates`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner_id | uuid | no |  |
| kind | contract_kind | no | 'CUSTOM'::contract_kind |
| title | character varying | no |  |
| body | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX contract_templates_owner_idx ON contract_templates USING btree (owner_id)`

### `contracts`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| kind | contract_kind | no |  |
| title | character varying | no |  |
| body | text | no |  |
| created_by_id | uuid | no |  |
| organization_id | uuid | yes |  |
| status | contract_status | no | 'DRAFT'::contract_status |
| expires_at | timestamp with time zone | yes |  |
| content_hash | character varying | yes |  |
| sent_at | timestamp with time zone | yes |  |
| activated_at | timestamp with time zone | yes |  |
| ended_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (created_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`

Indexes:

- `CREATE INDEX contracts_creator_idx ON contracts USING btree (created_by_id)`
- `CREATE INDEX contracts_status_idx ON contracts USING btree (status, expires_at)`

### `dispute_messages`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| dispute_id | uuid | no |  |
| author_id | uuid | no |  |
| kind | dispute_message_kind | no | 'MESSAGE'::dispute_message_kind |
| body | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (author_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (dispute_id) REFERENCES disputes(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX dispute_messages_dispute_idx ON dispute_messages USING btree (dispute_id, created_at)`

### `disputes`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| reporter_id | uuid | no |  |
| against_user_id | uuid | yes |  |
| against_organization_id | uuid | yes |  |
| tournament_id | uuid | yes |  |
| contract_id | uuid | yes |  |
| category | dispute_category | no |  |
| title | character varying | no |  |
| description | text | no |  |
| status | dispute_status | no | 'OPEN'::dispute_status |
| assigned_to_id | uuid | yes |  |
| resolution | text | yes |  |
| resolved_by_id | uuid | yes |  |
| resolved_at | timestamp with time zone | yes |  |
| appeal_count | integer | no | 0 |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| order_id | uuid | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (against_organization_id) REFERENCES organizations(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (against_user_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (assigned_to_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (reporter_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (resolved_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE SET NULL`

Indexes:

- `CREATE INDEX disputes_against_idx ON disputes USING btree (against_user_id)`
- `CREATE INDEX disputes_reporter_idx ON disputes USING btree (reporter_id)`
- `CREATE INDEX disputes_status_idx ON disputes USING btree (status, created_at)`

### `evidence_items`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| dispute_id | uuid | yes |  |
| report_id | uuid | yes |  |
| submitted_by_id | uuid | no |  |
| url | text | yes |  |
| description | text | yes |  |
| upload_id | uuid | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (dispute_id) REFERENCES disputes(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (submitted_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (upload_id) REFERENCES uploads(id) ON DELETE SET NULL`
- CHECK: `CHECK (((dispute_id IS NOT NULL) <> (report_id IS NOT NULL)))`
- CHECK: `CHECK (((url IS NOT NULL) OR (description IS NOT NULL) OR (upload_id IS NOT NULL)))`

Indexes:

- `CREATE INDEX evidence_dispute_idx ON evidence_items USING btree (dispute_id)`
- `CREATE INDEX evidence_report_idx ON evidence_items USING btree (report_id)`

### `game_accounts`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| game | character varying | no | 'FREE_FIRE'::character varying |
| in_game_uid | character varying | no |  |
| in_game_name | character varying | no |  |
| server | character varying | yes | 'Bangladesh'::character varying |
| is_primary | boolean | no | false |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| deleted_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX game_accounts_user_idx ON game_accounts USING btree (user_id)`
- `CREATE UNIQUE INDEX game_accounts_game_uid_uq ON game_accounts USING btree (game, in_game_uid) WHERE (deleted_at IS NULL)`

### `leaderboard_entries`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tournament_id | uuid | no |  |
| registration_id | uuid | no |  |
| rank | integer | no |  |
| matches_played | integer | no | 0 |
| total_points | integer | no | 0 |
| total_kills | integer | no | 0 |
| booyahs | integer | no | 0 |
| best_placement | integer | yes |  |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (registration_id) REFERENCES tournament_registrations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX leaderboard_rank_idx ON leaderboard_entries USING btree (tournament_id, rank)`
- `CREATE UNIQUE INDEX leaderboard_uq ON leaderboard_entries USING btree (tournament_id, registration_id)`

### `marketplace_listings`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| seller_id | uuid | no |  |
| category | listing_category | no |  |
| title | character varying | no |  |
| description | text | no |  |
| price_bdt | integer | no |  |
| price_unit | character varying | no | 'per order'::character varying |
| duration_minutes | integer | yes |  |
| delivery_note | character varying | yes |  |
| status | listing_status | no | 'DRAFT'::listing_status |
| moderation_note | text | yes |  |
| reviewed_by_id | uuid | yes |  |
| rating_count | integer | no | 0 |
| rating_sum | integer | no | 0 |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (reviewed_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE`
- CHECK: `CHECK (((price_bdt >= 1) AND (price_bdt <= 1000000)))`

Indexes:

- `CREATE INDEX listings_browse_idx ON marketplace_listings USING btree (status, category, created_at)`
- `CREATE INDEX listings_seller_idx ON marketplace_listings USING btree (seller_id)`

### `marketplace_orders`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| listing_id | uuid | no |  |
| buyer_id | uuid | no |  |
| seller_id | uuid | no |  |
| quantity | integer | no | 1 |
| unit_price_bdt | integer | no |  |
| total_bdt | integer | no |  |
| title_snapshot | character varying | no |  |
| category | listing_category | no |  |
| buyer_note | text | yes |  |
| booking_at | timestamp with time zone | yes |  |
| duration_minutes | integer | yes |  |
| status | order_status | no | 'REQUESTED'::order_status |
| status_note | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (buyer_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id)`
- FOREIGN KEY: `FOREIGN KEY (seller_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX orders_buyer_idx ON marketplace_orders USING btree (buyer_id, created_at)`
- `CREATE INDEX orders_seller_idx ON marketplace_orders USING btree (seller_id, status)`
- `CREATE UNIQUE INDEX orders_listing_buyer_active_uq ON marketplace_orders USING btree (listing_id, buyer_id) WHERE (status = ANY (ARRAY['REQUESTED'::order_status, 'ACCEPTED'::order_status, 'DELIVERED'::order_status]))`

### `marketplace_reviews`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| order_id | uuid | no |  |
| listing_id | uuid | no |  |
| reviewer_id | uuid | no |  |
| seller_id | uuid | no |  |
| rating | integer | no |  |
| comment | text | yes |  |
| hidden | boolean | no | false |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (listing_id) REFERENCES marketplace_listings(id)`
- FOREIGN KEY: `FOREIGN KEY (order_id) REFERENCES marketplace_orders(id)`
- FOREIGN KEY: `FOREIGN KEY (reviewer_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (seller_id) REFERENCES users(id)`
- CHECK: `CHECK (((rating >= 1) AND (rating <= 5)))`

Indexes:

- `CREATE INDEX reviews_listing_idx ON marketplace_reviews USING btree (listing_id)`
- `CREATE UNIQUE INDEX reviews_order_uq ON marketplace_reviews USING btree (order_id)`

### `match_results`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| match_id | uuid | no |  |
| registration_id | uuid | no |  |
| placement | integer | no |  |
| kills | integer | no | 0 |
| placement_points | integer | no | 0 |
| kill_points | integer | no | 0 |
| bonus_points | integer | no | 0 |
| total_points | integer | no | 0 |
| is_booyah | boolean | no | false |
| status | result_status | no | 'SUBMITTED'::result_status |
| submitted_by_id | uuid | no |  |
| verified_by_id | uuid | yes |  |
| verified_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (match_id) REFERENCES tournament_matches(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (registration_id) REFERENCES tournament_registrations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (submitted_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (verified_by_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX match_results_match_idx ON match_results USING btree (match_id)`
- `CREATE UNIQUE INDEX match_results_uq ON match_results USING btree (match_id, registration_id)`

### `notification_preferences`

| Column | Type | Null | Default |
|---|---|---|---|
| user_id | uuid | no |  |
| email_enabled | boolean | no | true |
| muted_types | _text | no | '{}'::text[] |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (user_id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

### `notifications`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| type | character varying | no |  |
| title | character varying | no |  |
| body | text | yes |  |
| link | text | yes |  |
| read_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| dedupe_key | character varying | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX notifications_user_idx ON notifications USING btree (user_id, read_at, created_at)`
- `CREATE UNIQUE INDEX notifications_dedupe_uq ON notifications USING btree (user_id, dedupe_key) WHERE (dedupe_key IS NOT NULL)`

### `organization_follows`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| organization_id | uuid | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX org_follows_org_idx ON organization_follows USING btree (organization_id)`
- `CREATE UNIQUE INDEX org_follows_uq ON organization_follows USING btree (user_id, organization_id)`

### `organization_members`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| organization_id | uuid | no |  |
| user_id | uuid | no |  |
| role | org_member_role | no | 'STAFF'::org_member_role |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE UNIQUE INDEX org_members_uq ON organization_members USING btree (organization_id, user_id)`

### `organizations`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner_id | uuid | no |  |
| name | character varying | no |  |
| slug | character varying | no |  |
| description | text | yes |  |
| logo_url | text | yes |  |
| website | text | yes |  |
| contact_email | character varying | yes |  |
| verification_status | verification_status | no | 'UNVERIFIED'::verification_status |
| verification_note | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| deleted_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (owner_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX organizations_owner_idx ON organizations USING btree (owner_id)`
- `CREATE UNIQUE INDEX organizations_slug_uq ON organizations USING btree (slug)`

### `password_reset_tokens`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| token_hash | character varying | no |  |
| expires_at | timestamp with time zone | no |  |
| used_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX reset_user_idx ON password_reset_tokens USING btree (user_id)`
- `CREATE UNIQUE INDEX reset_token_uq ON password_reset_tokens USING btree (token_hash)`

### `permissions`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| key | character varying | no |  |
| description | text | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`

Indexes:

- `CREATE UNIQUE INDEX permissions_key_uq ON permissions USING btree (key)`

### `platform_settings`

| Column | Type | Null | Default |
|---|---|---|---|
| key | character varying | no |  |
| value | jsonb | no |  |
| updated_by_id | uuid | yes |  |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (key)`
- FOREIGN KEY: `FOREIGN KEY (updated_by_id) REFERENCES users(id)`

### `player_achievements`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| kind | achievement_kind | no |  |
| title | character varying | no |  |
| description | text | yes |  |
| tournament_id | uuid | yes |  |
| placement | integer | yes |  |
| evidence_url | text | yes |  |
| issued_by_id | uuid | yes |  |
| status | review_status | no | 'PENDING'::review_status |
| reviewed_by_id | uuid | yes |  |
| reviewed_at | timestamp with time zone | yes |  |
| review_note | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (issued_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (reviewed_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX achievements_status_idx ON player_achievements USING btree (status, created_at)`
- `CREATE INDEX achievements_user_idx ON player_achievements USING btree (user_id, status)`
- `CREATE UNIQUE INDEX achievements_placement_uq ON player_achievements USING btree (user_id, tournament_id) WHERE (kind = 'PLACEMENT'::achievement_kind)`

### `player_availability`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| status | availability_status | no | 'AVAILABLE'::availability_status |
| starts_at | timestamp with time zone | no |  |
| ends_at | timestamp with time zone | no |  |
| note | character varying | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX availability_user_idx ON player_availability USING btree (user_id, starts_at)`

### `player_trust_records`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| kind | trust_kind | no |  |
| title | character varying | no |  |
| body | text | yes |  |
| organization_id | uuid | yes |  |
| created_by_id | uuid | no |  |
| visibility | visibility | no | 'PUBLIC'::visibility |
| revoked_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (created_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX trust_records_user_idx ON player_trust_records USING btree (user_id, kind)`

### `prize_distributions`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tournament_id | uuid | no |  |
| registration_id | uuid | no |  |
| rank | integer | no |  |
| amount_bdt | integer | no |  |
| status | prize_status | no | 'PLANNED'::prize_status |
| payment_note | text | yes |  |
| paid_at | timestamp with time zone | yes |  |
| confirmed_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (registration_id) REFERENCES tournament_registrations(id)`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE`
- CHECK: `CHECK (((amount_bdt >= 0) AND (amount_bdt <= 10000000)))`

Indexes:

- `CREATE UNIQUE INDEX prize_uq ON prize_distributions USING btree (tournament_id, registration_id)`

### `recruitment_posts`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| kind | recruitment_kind | no | 'RECRUITMENT'::recruitment_kind |
| organization_id | uuid | yes |  |
| team_id | uuid | yes |  |
| created_by_id | uuid | no |  |
| title | character varying | no |  |
| description | text | yes |  |
| role_wanted | character varying | yes |  |
| requirements | text | yes |  |
| min_tournaments | integer | no | 0 |
| event_at | timestamp with time zone | yes |  |
| location | character varying | yes |  |
| slots | integer | no | 1 |
| status | post_status | no | 'OPEN'::post_status |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (created_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX recruitment_org_idx ON recruitment_posts USING btree (organization_id)`
- `CREATE INDEX recruitment_status_idx ON recruitment_posts USING btree (status, kind, created_at)`

### `registration_members`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| registration_id | uuid | no |  |
| tournament_id | uuid | no |  |
| user_id | uuid | no |  |
| in_game_uid | character varying | no |  |
| in_game_name | character varying | no |  |
| is_captain | boolean | no | false |
| is_substitute | boolean | no | false |
| active | boolean | no | true |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (registration_id) REFERENCES tournament_registrations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX reg_members_registration_idx ON registration_members USING btree (registration_id)`
- `CREATE UNIQUE INDEX reg_members_player_active_uq ON registration_members USING btree (tournament_id, user_id) WHERE (active = true)`
- `CREATE UNIQUE INDEX reg_members_uid_active_uq ON registration_members USING btree (tournament_id, in_game_uid) WHERE (active = true)`

### `reports`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| reporter_id | uuid | no |  |
| target_user_id | uuid | yes |  |
| target_organization_id | uuid | yes |  |
| target_tournament_id | uuid | yes |  |
| category | report_category | no |  |
| description | text | no |  |
| status | report_status | no | 'PENDING'::report_status |
| decision | report_decision | no | 'NONE'::report_decision |
| moderator_id | uuid | yes |  |
| moderator_note | text | yes |  |
| decided_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (moderator_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (reporter_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (target_organization_id) REFERENCES organizations(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (target_tournament_id) REFERENCES tournaments(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (target_user_id) REFERENCES users(id)`
- CHECK: `CHECK (((( CASE     WHEN (target_user_id IS NOT NULL) THEN 1     ELSE 0 END + CASE     WHEN (target_organization_id IS NOT NULL) THEN 1     ELSE 0 END) + CASE     WHEN (target_tournament_id IS NOT NULL) THEN 1     ELSE 0 END) = 1))`

Indexes:

- `CREATE INDEX reports_status_idx ON reports USING btree (status, created_at)`
- `CREATE INDEX reports_target_user_idx ON reports USING btree (target_user_id)`

### `risk_warnings`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| target_user_id | uuid | yes |  |
| target_organization_id | uuid | yes |  |
| message | character varying | no |  |
| report_id | uuid | yes |  |
| created_by_id | uuid | no |  |
| active | boolean | no | true |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (created_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (target_organization_id) REFERENCES organizations(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX risk_warnings_org_idx ON risk_warnings USING btree (target_organization_id, active)`
- `CREATE INDEX risk_warnings_user_idx ON risk_warnings USING btree (target_user_id, active)`

### `role_permissions`

| Column | Type | Null | Default |
|---|---|---|---|
| role_id | uuid | no |  |
| permission_id | uuid | no |  |

Constraints:

- FOREIGN KEY: `FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE`

Indexes:

- `CREATE UNIQUE INDEX role_permissions_uq ON role_permissions USING btree (role_id, permission_id)`

### `roles`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| key | character varying | no |  |
| name | character varying | no |  |
| description | text | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`

Indexes:

- `CREATE UNIQUE INDEX roles_key_uq ON roles USING btree (key)`

### `team_invites`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| team_id | uuid | no |  |
| invitee_id | uuid | no |  |
| invited_by_id | uuid | no |  |
| status | invite_status | no | 'PENDING'::invite_status |
| created_at | timestamp with time zone | no | now() |
| responded_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (invited_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (invitee_id) REFERENCES users(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX team_invites_invitee_idx ON team_invites USING btree (invitee_id, status)`
- `CREATE INDEX team_invites_team_idx ON team_invites USING btree (team_id)`

### `team_members`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| team_id | uuid | no |  |
| user_id | uuid | no |  |
| role | member_role | no | 'PLAYER'::member_role |
| created_at | timestamp with time zone | no | now() |
| left_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX team_members_user_idx ON team_members USING btree (user_id)`
- `CREATE UNIQUE INDEX team_members_uq ON team_members USING btree (team_id, user_id)`

### `teams`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| name | character varying | no |  |
| tag | character varying | no |  |
| description | text | yes |  |
| logo_url | text | yes |  |
| game | character varying | no | 'FREE_FIRE'::character varying |
| captain_id | uuid | no |  |
| organization_id | uuid | yes |  |
| is_recruiting | boolean | no | false |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| deleted_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (captain_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`

Indexes:

- `CREATE INDEX teams_captain_idx ON teams USING btree (captain_id)`
- `CREATE INDEX teams_org_idx ON teams USING btree (organization_id)`
- `CREATE UNIQUE INDEX teams_name_uq ON teams USING btree (lower((name)::text))`

### `tournament_matches`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tournament_id | uuid | no |  |
| match_number | integer | no |  |
| stage | stage_type | no | 'GROUP'::stage_type |
| map_name | character varying | no | 'Bermuda'::character varying |
| scheduled_at | timestamp with time zone | no |  |
| status | match_status | no | 'SCHEDULED'::match_status |
| room_id | character varying | yes |  |
| room_password | character varying | yes |  |
| notes | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE`

Indexes:

- `CREATE UNIQUE INDEX matches_number_uq ON tournament_matches USING btree (tournament_id, match_number)`

### `tournament_registrations`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| tournament_id | uuid | no |  |
| team_id | uuid | yes |  |
| registered_by_id | uuid | no |  |
| display_name | character varying | no |  |
| status | registration_status | no | 'PENDING'::registration_status |
| decision_note | text | yes |  |
| slot | integer | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (registered_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (team_id) REFERENCES teams(id)`
- FOREIGN KEY: `FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX registrations_tournament_idx ON tournament_registrations USING btree (tournament_id, status)`
- `CREATE INDEX registrations_user_idx ON tournament_registrations USING btree (registered_by_id)`
- `CREATE UNIQUE INDEX registrations_team_active_uq ON tournament_registrations USING btree (tournament_id, team_id) WHERE ((team_id IS NOT NULL) AND (status = ANY (ARRAY['PENDING'::registration_status, 'APPROVED'::registration_status])))`

### `tournaments`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| organizer_id | uuid | no |  |
| organization_id | uuid | yes |  |
| title | character varying | no |  |
| slug | character varying | no |  |
| description | text | yes |  |
| game | character varying | no | 'FREE_FIRE'::character varying |
| format | tournament_format | no | 'SQUAD'::tournament_format |
| status | tournament_status | no | 'DRAFT'::tournament_status |
| max_participants | integer | no | 48 |
| entry_fee_bdt | integer | no | 0 |
| prize_pool_bdt | integer | no | 0 |
| prize_description | text | yes |  |
| entry_requirements | text | yes |  |
| rules | text | yes |  |
| registration_deadline | timestamp with time zone | no |  |
| starts_at | timestamp with time zone | no |  |
| ends_at | timestamp with time zone | yes |  |
| banner_url | text | yes |  |
| scoring | jsonb | no |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| deleted_at | timestamp with time zone | yes |  |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL`
- FOREIGN KEY: `FOREIGN KEY (organizer_id) REFERENCES users(id)`

Indexes:

- `CREATE INDEX tournaments_organizer_idx ON tournaments USING btree (organizer_id)`
- `CREATE INDEX tournaments_status_idx ON tournaments USING btree (status, starts_at)`
- `CREATE UNIQUE INDEX tournaments_slug_uq ON tournaments USING btree (slug)`

### `tryout_applications`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| post_id | uuid | no |  |
| user_id | uuid | no |  |
| message | text | yes |  |
| status | application_status | no | 'APPLIED'::application_status |
| decision_note | text | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (post_id) REFERENCES recruitment_posts(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX applications_user_idx ON tryout_applications USING btree (user_id)`
- `CREATE UNIQUE INDEX applications_uq ON tryout_applications USING btree (post_id, user_id)`

### `uploads`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| owner_id | uuid | no |  |
| purpose | character varying | no |  |
| mime_type | character varying | no |  |
| size_bytes | integer | no |  |
| sha256 | character varying | no |  |
| original_name | character varying | yes |  |
| storage_key | text | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX uploads_owner_idx ON uploads USING btree (owner_id)`

### `user_profiles`

| Column | Type | Null | Default |
|---|---|---|---|
| user_id | uuid | no |  |
| display_name | character varying | no |  |
| bio | text | yes |  |
| country | character varying | yes | 'BD'::character varying |
| city | character varying | yes |  |
| avatar_url | text | yes |  |
| preferred_role | character varying | yes |  |
| language | character varying | no | 'en'::character varying |
| is_public | boolean | no | true |
| verification_status | verification_status | no | 'UNVERIFIED'::verification_status |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| show_stats | boolean | no | true |
| show_achievements | boolean | no | true |
| show_team_history | boolean | no | true |
| show_trust | boolean | no | true |
| looking_for_team | boolean | no | false |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (user_id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

### `user_roles`

| Column | Type | Null | Default |
|---|---|---|---|
| user_id | uuid | no |  |
| role_id | uuid | no |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- FOREIGN KEY: `FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX user_roles_user_idx ON user_roles USING btree (user_id)`
- `CREATE UNIQUE INDEX user_roles_uq ON user_roles USING btree (user_id, role_id)`

### `users`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| email | character varying | no |  |
| username | character varying | no |  |
| password_hash | text | no |  |
| status | user_status | no | 'ACTIVE'::user_status |
| email_verified_at | timestamp with time zone | yes |  |
| last_login_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |
| updated_at | timestamp with time zone | no | now() |
| deleted_at | timestamp with time zone | yes |  |
| esports_id | character varying | no | ('EG'::text \|\| upper(substr(md5(((random())::text \|\| (clock_timestamp())::text)), 1, 8))) |
| token_version | integer | no | 0 |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`

Indexes:

- `CREATE UNIQUE INDEX users_email_uq ON users USING btree (email)`
- `CREATE UNIQUE INDEX users_esports_id_uq ON users USING btree (esports_id)`
- `CREATE UNIQUE INDEX users_username_uq ON users USING btree (username)`

### `verification_requests`

| Column | Type | Null | Default |
|---|---|---|---|
| id | uuid | no | gen_random_uuid() |
| user_id | uuid | no |  |
| kind | verification_kind | no |  |
| note | text | yes |  |
| evidence_url | text | yes |  |
| status | review_status | no | 'PENDING'::review_status |
| reviewed_by_id | uuid | yes |  |
| review_note | text | yes |  |
| reviewed_at | timestamp with time zone | yes |  |
| created_at | timestamp with time zone | no | now() |

Constraints:

- PRIMARY KEY: `PRIMARY KEY (id)`
- FOREIGN KEY: `FOREIGN KEY (reviewed_by_id) REFERENCES users(id)`
- FOREIGN KEY: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`

Indexes:

- `CREATE INDEX verification_requests_status_idx ON verification_requests USING btree (status, created_at)`
- `CREATE UNIQUE INDEX verification_requests_pending_uq ON verification_requests USING btree (user_id, kind) WHERE (status = 'PENDING'::review_status)`
