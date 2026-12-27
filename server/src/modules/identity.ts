import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  leaderboardEntries,
  organizations,
  playerAchievements,
  playerTrustRecords,
  registrationMembers,
  roles,
  tournamentRegistrations,
  tournaments,
  userProfiles,
  userRoles,
  users,
  verificationRequests,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, isUuid, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { buildIdentity } from "../services/identity.js";
import { notify } from "../services/notify.js";
import { canManage, tournamentOr404 } from "./tournaments.js";

const isStaff = (u?: { permissions: Set<string> }) => !!u?.permissions.has("mod:review");

/* ------------------------------ identity ------------------------------ */
export const identityRouter = Router();

identityRouter.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const data = await buildIdentity(u.username, { id: u.id, isStaff: false });
    if (!data) throw AppError.notFound("Profile");
    ok(res, data);
  }),
);

/** Public verification page data. `:key` is an Esports ID (EG…) or a username. Private profiles return 404. */
identityRouter.get(
  "/:key",
  wrap(async (req, res) => {
    const data = await buildIdentity(req.params.key as string, { id: req.user?.id, isStaff: isStaff(req.user) });
    if (!data) throw AppError.notFound("Player");
    ok(res, data);
  }),
);

/* ---------------------------- achievements ---------------------------- */
export const achievementsRouter = Router();
achievementsRouter.use(requireAuth);

achievementsRouter.get(
  "/me",
  wrap(async (req, res) => {
    const rows = await db
      .select({ a: playerAchievements, tournamentTitle: tournaments.title, tournamentSlug: tournaments.slug })
      .from(playerAchievements)
      .leftJoin(tournaments, eq(tournaments.id, playerAchievements.tournamentId))
      .where(eq(playerAchievements.userId, me(req).id))
      .orderBy(desc(playerAchievements.createdAt));
    ok(res, rows.map((r) => ({ ...r.a, tournamentTitle: r.tournamentTitle, tournamentSlug: r.tournamentSlug })));
  }),
);

const claimSchema = z.object({
  kind: z.enum(["CERTIFICATE", "AWARD", "RECOGNITION"]),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional(),
  evidenceUrl: z.string().trim().url().max(500).optional(),
});

/** Self-claimed achievements are PENDING until a moderator verifies them. */
achievementsRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(claimSchema, req.body);
    const [row] = await db.insert(playerAchievements).values({ ...body, userId: u.id, status: "PENDING" }).returning();
    created(res, row);
  }),
);

achievementsRouter.delete(
  "/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Achievement");
    const [a] = await db.select().from(playerAchievements).where(eq(playerAchievements.id, id));
    if (!a || a.userId !== u.id) throw AppError.notFound("Achievement");
    if (a.status !== "PENDING") throw AppError.conflict("Only pending claims can be withdrawn", "NOT_PENDING");
    await db.delete(playerAchievements).where(eq(playerAchievements.id, id));
    ok(res, { id });
  }),
);

/* Organizer-issued achievements live under the tournament. */
export const tournamentAchievementsRouter = Router();
tournamentAchievementsRouter.use(requireAuth);

const issueSchema = z.object({
  username: z.string().trim().toLowerCase().min(3),
  kind: z.enum(["CERTIFICATE", "AWARD", "RECOGNITION"]),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional(),
});

tournamentAchievementsRouter.post(
  "/:id/achievements",
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404(req.params.id as string, req.user);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can issue achievements");
    const body = parse(issueSchema, req.body);
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.username));
    if (!target) throw AppError.notFound("Player");
    const [member] = await db
      .select({ id: registrationMembers.id })
      .from(registrationMembers)
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
      .where(and(eq(registrationMembers.tournamentId, t.id), eq(registrationMembers.userId, target.id), eq(tournamentRegistrations.status, "APPROVED")));
    if (!member) throw AppError.badRequest("Only approved participants of this tournament can receive an achievement");
    const row = await db.transaction(async (tx) => {
      const [a] = await tx
        .insert(playerAchievements)
        .values({ userId: target.id, kind: body.kind, title: body.title, description: body.description, tournamentId: t.id, issuedById: u.id, status: "APPROVED", reviewedById: u.id, reviewedAt: new Date() })
        .returning();
      await audit(tx, { action: "achievement.issue", entityType: "achievement", entityId: a.id, after: { userId: target.id, title: body.title, tournamentId: t.id }, req });
      await notify(tx, [target.id], { type: "achievement", title: `You received: ${body.title}`, body: `Issued by the organizer of ${t.title}`, link: "/achievements" });
      return a;
    });
    created(res, row);
  }),
);

/** Awards verified PLACEMENT achievements for the top 3 of a COMPLETED tournament. Safe to call repeatedly. */
tournamentAchievementsRouter.post(
  "/:id/achievements/auto-issue",
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404(req.params.id as string, req.user);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can issue achievements");
    if (t.status !== "COMPLETED") throw AppError.conflict("Placements can be issued once the tournament is completed", "NOT_COMPLETED");
    const top = await db
      .select({ registrationId: leaderboardEntries.registrationId, rank: leaderboardEntries.rank })
      .from(leaderboardEntries)
      .where(and(eq(leaderboardEntries.tournamentId, t.id), sql`${leaderboardEntries.rank} <= 3`));
    if (top.length === 0) throw AppError.conflict("No verified standings yet", "NO_STANDINGS");
    const members = await db
      .select({ userId: registrationMembers.userId, registrationId: registrationMembers.registrationId })
      .from(registrationMembers)
      .where(inArray(registrationMembers.registrationId, top.map((x) => x.registrationId)));
    const rankOf = new Map(top.map((x) => [x.registrationId, x.rank]));
    const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : "3rd");
    const issued = await db.transaction(async (tx) => {
      let count = 0;
      for (const m of members) {
        const rank = rankOf.get(m.registrationId)!;
        const r = await tx
          .insert(playerAchievements)
          .values({ userId: m.userId, kind: "PLACEMENT", title: `${ordinal(rank)} place — ${t.title}`, tournamentId: t.id, placement: rank, issuedById: u.id, status: "APPROVED", reviewedById: u.id, reviewedAt: new Date() })
          .onConflictDoNothing()
          .returning({ userId: playerAchievements.userId });
        if (r.length) {
          count++;
          await notify(tx, [m.userId], { type: "achievement", title: `${ordinal(rank)} place in ${t.title}`, link: "/achievements" });
        }
      }
      await audit(tx, { action: "achievement.auto_issue", entityType: "tournament", entityId: t.id, after: { issued: count }, req });
      return count;
    });
    ok(res, { issued });
  }),
);

/* ------------------------------- trust ------------------------------- */
export const trustRouter = Router();
trustRouter.use(requireAuth);

const endorseSchema = z.object({
  username: z.string().trim().toLowerCase().min(3),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().max(1000).optional(),
});

/** Organization owners endorse players. The endorsement is shown with the organization's name. */
trustRouter.post(
  "/endorsements",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(endorseSchema, req.body);
    const [org] = await db.select().from(organizations).where(and(eq(organizations.ownerId, u.id), sql`${organizations.deletedAt} is null`));
    if (!org) throw AppError.forbidden("Only organization owners can endorse players");
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.username));
    if (!target) throw AppError.notFound("Player");
    if (target.id === u.id) throw AppError.badRequest("You cannot endorse yourself");
    const row = await db.transaction(async (tx) => {
      const [r] = await tx.insert(playerTrustRecords).values({ userId: target.id, kind: "ENDORSEMENT", title: body.title, body: body.body, organizationId: org.id, createdById: u.id, visibility: "PUBLIC" }).returning();
      await audit(tx, { action: "trust.endorse", entityType: "trust_record", entityId: r.id, after: { userId: target.id, organizationId: org.id }, req });
      await notify(tx, [target.id], { type: "trust", title: `${org.name} endorsed you`, body: body.title, link: "/trust" });
      return r;
    });
    created(res, row);
  }),
);

trustRouter.delete(
  "/records/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Record");
    const [r] = await db.select().from(playerTrustRecords).where(eq(playerTrustRecords.id, id));
    if (!r || r.revokedAt) throw AppError.notFound("Record");
    if (r.createdById !== u.id && !isStaff(u)) throw AppError.forbidden();
    await db.transaction(async (tx) => {
      await tx.update(playerTrustRecords).set({ revokedAt: new Date() }).where(eq(playerTrustRecords.id, id));
      await audit(tx, { action: "trust.revoke", entityType: "trust_record", entityId: id, before: { kind: r.kind, title: r.title }, req });
    });
    ok(res, { id });
  }),
);

/* ------------------------ verification requests ------------------------ */
export const verificationRouter = Router();
verificationRouter.use(requireAuth);

verificationRouter.get(
  "/mine",
  wrap(async (req, res) => {
    ok(res, await db.select().from(verificationRequests).where(eq(verificationRequests.userId, me(req).id)).orderBy(desc(verificationRequests.createdAt)));
  }),
);

const requestSchema = z.object({
  kind: z.enum(["PLAYER", "SELLER", "COACH"]),
  note: z.string().trim().min(10, "Tell us a little more (10+ characters)").max(1000),
  evidenceUrl: z.string().trim().url().max(500).optional(),
});

verificationRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(requestSchema, req.body);
    if (body.kind === "PLAYER") {
      const [p] = await db.select({ v: userProfiles.verificationStatus }).from(userProfiles).where(eq(userProfiles.userId, u.id));
      if (p?.v === "VERIFIED") throw AppError.conflict("Your account is already verified", "ALREADY_VERIFIED");
    } else if (u.roles.includes(body.kind === "SELLER" ? "SELLER" : "COACH")) {
      throw AppError.conflict("You already have this role", "ALREADY_GRANTED");
    }
    const [row] = await db.insert(verificationRequests).values({ ...body, userId: u.id }).returning();
    created(res, row);
  }),
);

/* ------------------------- moderation (staff) ------------------------- */
export const moderationRouter = Router();
moderationRouter.use(requirePermission("mod:review"));

moderationRouter.get(
  "/summary",
  wrap(async (_req, res) => {
    const count = async (q: ReturnType<typeof sql>) => (await db.execute(q)).rows[0]?.n as number;
    ok(res, {
      verification: await count(sql`select count(*)::int n from verification_requests where status = 'PENDING'`),
      achievements: await count(sql`select count(*)::int n from player_achievements where status = 'PENDING'`),
      listings: await count(sql`select count(*)::int n from marketplace_listings where status = 'PENDING'`),
      reports: await count(sql`select count(*)::int n from reports where status in ('PENDING','ESCALATED')`),
      disputes: await count(sql`select count(*)::int n from disputes where status in ('OPEN','APPEALED')`),
    });
  }),
);

moderationRouter.get(
  "/verification-requests",
  wrap(async (req, res) => {
    const status = z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING").parse(req.query.status ?? "PENDING");
    const rows = await db
      .select({ r: verificationRequests, username: users.username, displayName: userProfiles.displayName, esportsId: users.esportsId })
      .from(verificationRequests)
      .innerJoin(users, eq(users.id, verificationRequests.userId))
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(verificationRequests.status, status))
      .orderBy(desc(verificationRequests.createdAt))
      .limit(100);
    ok(res, rows.map((x) => ({ ...x.r, username: x.username, displayName: x.displayName, esportsId: x.esportsId })));
  }),
);

const reviewSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() });

moderationRouter.post(
  "/verification-requests/:id/review",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Request");
    const { approve, note } = parse(reviewSchema, req.body);
    await db.transaction(async (tx) => {
      const [r] = await tx.select().from(verificationRequests).where(eq(verificationRequests.id, id)).for("update");
      if (!r) throw AppError.notFound("Request");
      if (r.status !== "PENDING") throw AppError.conflict("This request was already reviewed", "ALREADY_REVIEWED");
      await tx.update(verificationRequests).set({ status: approve ? "APPROVED" : "REJECTED", reviewedById: u.id, reviewNote: note, reviewedAt: new Date() }).where(eq(verificationRequests.id, id));
      if (approve) {
        if (r.kind === "PLAYER") {
          await tx.update(userProfiles).set({ verificationStatus: "VERIFIED" }).where(eq(userProfiles.userId, r.userId));
        } else {
          const [role] = await tx.select().from(roles).where(eq(roles.key, r.kind));
          await tx.insert(userRoles).values({ userId: r.userId, roleId: role.id }).onConflictDoNothing();
        }
      }
      await audit(tx, { action: `verification.${approve ? "approve" : "reject"}`, entityType: "verification_request", entityId: id, after: { kind: r.kind, userId: r.userId, note }, req });
      await notify(tx, [r.userId], { type: "verification", title: approve ? `Your ${r.kind.toLowerCase()} verification was approved` : `Your ${r.kind.toLowerCase()} verification was not approved`, body: note, link: "/trust" });
    });
    ok(res, { id, approved: approve });
  }),
);

moderationRouter.get(
  "/achievements",
  wrap(async (_req, res) => {
    const rows = await db
      .select({ a: playerAchievements, username: users.username, displayName: userProfiles.displayName })
      .from(playerAchievements)
      .innerJoin(users, eq(users.id, playerAchievements.userId))
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(playerAchievements.status, "PENDING"))
      .orderBy(desc(playerAchievements.createdAt))
      .limit(100);
    ok(res, rows.map((x) => ({ ...x.a, username: x.username, displayName: x.displayName })));
  }),
);

moderationRouter.post(
  "/achievements/:id/review",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Achievement");
    const { approve, note } = parse(reviewSchema, req.body);
    await db.transaction(async (tx) => {
      const [a] = await tx.select().from(playerAchievements).where(eq(playerAchievements.id, id)).for("update");
      if (!a) throw AppError.notFound("Achievement");
      if (a.status !== "PENDING") throw AppError.conflict("Already reviewed", "ALREADY_REVIEWED");
      await tx.update(playerAchievements).set({ status: approve ? "APPROVED" : "REJECTED", reviewedById: u.id, reviewedAt: new Date(), reviewNote: note }).where(eq(playerAchievements.id, id));
      await audit(tx, { action: `achievement.${approve ? "approve" : "reject"}`, entityType: "achievement", entityId: id, after: { userId: a.userId, title: a.title, note }, req });
      await notify(tx, [a.userId], { type: "achievement", title: approve ? `Achievement verified: ${a.title}` : `Achievement not verified: ${a.title}`, body: note, link: "/achievements" });
    });
    ok(res, { id, approved: approve });
  }),
);

const recordSchema = z.object({
  username: z.string().trim().toLowerCase().min(3),
  kind: z.enum(["WARNING", "DISCIPLINARY"]),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().max(2000).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PRIVATE"),
});

/** Documented disciplinary records. PRIVATE by default: visible to the player and staff only. */
moderationRouter.post(
  "/trust-records",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(recordSchema, req.body);
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.username));
    if (!target) throw AppError.notFound("Player");
    const row = await db.transaction(async (tx) => {
      const [r] = await tx.insert(playerTrustRecords).values({ userId: target.id, kind: body.kind, title: body.title, body: body.body, createdById: u.id, visibility: body.visibility }).returning();
      await audit(tx, { action: "trust.record", entityType: "trust_record", entityId: r.id, after: { userId: target.id, kind: body.kind, visibility: body.visibility }, req });
      await notify(tx, [target.id], { type: "trust", title: `A ${body.kind.toLowerCase()} record was added to your Trust Passport`, body: body.title, link: "/trust" });
      return r;
    });
    created(res, row);
  }),
);
