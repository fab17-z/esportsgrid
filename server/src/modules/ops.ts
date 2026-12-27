import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db } from "../db/client.js";
import { academyArticles, contactMessages, leaderboardEntries, marketplaceOrders, organizationFollows, organizationMembers, organizations, platformSettings, prizeDistributions, tournamentRegistrations, tournaments, userProfiles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, isUuid, ok, paginationSchema, parse, slugify, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { isOrgManager } from "./recruitment.js";

/* ============================ platform settings ============================ */
export const SETTING_KEYS = {
  announcement: z.string().trim().max(240).nullable(),
  signupsEnabled: z.boolean(),
  supportEmail: z.string().trim().email().max(120).nullable(),
} as const;
const DEFAULTS = { announcement: null, signupsEnabled: true, supportEmail: null } as const;

export async function getSettings(): Promise<{ announcement: string | null; signupsEnabled: boolean; supportEmail: string | null }> {
  const rows = await db.select().from(platformSettings);
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) if (r.key in SETTING_KEYS) out[r.key] = r.value;
  return out as never;
}

export const settingsRouter = Router();
settingsRouter.get("/public", wrap(async (_req, res) => ok(res, await getSettings())));

export const adminSettingsRouter = Router();
adminSettingsRouter.use(requirePermission("admin:settings"));
adminSettingsRouter.get("/", wrap(async (_req, res) => ok(res, await getSettings())));
adminSettingsRouter.put(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(z.object(SETTING_KEYS).partial().strict(), req.body);
    const before = await getSettings();
    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(body)) {
        // A JSON null must be stored as the jsonb value `null`, not SQL NULL, so it is written as explicit JSON text.
        const json = sql`${JSON.stringify(value)}::jsonb`;
        await tx.insert(platformSettings).values({ key, value: json, updatedById: u.id }).onConflictDoUpdate({ target: platformSettings.key, set: { value: json, updatedById: u.id, updatedAt: new Date() } });
      }
      await audit(tx, { action: "settings.update", entityType: "platform_settings", entityId: u.id, before, after: body, req });
    });
    ok(res, await getSettings());
  }),
);

/* ============================== contact form ============================== */
export const contactRouter = Router();
contactRouter.post(
  "/",
  rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false }),
  wrap(async (req, res) => {
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email().max(254), subject: z.string().trim().min(3).max(120), message: z.string().trim().min(10).max(4000), website: z.string().max(0).optional() }), req.body);
    // `website` is a honeypot: real people never see or fill it.
    const { website: _h, ...vals } = body;
    await db.insert(contactMessages).values({ ...vals, userId: req.user?.id });
    created(res, { received: true });
  }),
);

export const adminContactRouter = Router();
adminContactRouter.use(requirePermission("mod:review"));
adminContactRouter.get("/", wrap(async (_req, res) => ok(res, await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(100))));
adminContactRouter.patch(
  "/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Message");
    const { status } = parse(z.object({ status: z.enum(["NEW", "READ", "RESOLVED"]) }), req.body);
    const r = await db.update(contactMessages).set({ status }).where(eq(contactMessages.id, id)).returning({ id: contactMessages.id });
    if (!r.length) throw AppError.notFound("Message");
    ok(res, { id, status });
  }),
);

/* ============================ Career Academy ============================ */
export const academyRouter = Router();
const articleCols = { id: academyArticles.id, slug: academyArticles.slug, title: academyArticles.title, summary: academyArticles.summary, category: academyArticles.category, publishedAt: academyArticles.publishedAt, author: userProfiles.displayName };
const articleBase = () => db.select(articleCols).from(academyArticles).innerJoin(userProfiles, eq(userProfiles.userId, academyArticles.authorId));

academyRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const category = typeof req.query.category === "string" && req.query.category ? req.query.category : undefined;
    const where = and(eq(academyArticles.status, "PUBLISHED"), category ? eq(academyArticles.category, category) : undefined);
    const rows = await articleBase().where(where).orderBy(desc(academyArticles.publishedAt)).limit(pageSize).offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(academyArticles).where(where);
    const cats = await db.selectDistinct({ c: academyArticles.category }).from(academyArticles).where(eq(academyArticles.status, "PUBLISHED"));
    ok(res, rows, { page, pageSize, total, categories: cats.map((x) => x.c).sort() } as never);
  }),
);

academyRouter.get(
  "/manage/list",
  requirePermission("academy:write"),
  wrap(async (_req, res) => ok(res, await db.select({ id: academyArticles.id, slug: academyArticles.slug, title: academyArticles.title, category: academyArticles.category, status: academyArticles.status, updatedAt: academyArticles.updatedAt, summary: academyArticles.summary, body: academyArticles.body }).from(academyArticles).orderBy(desc(academyArticles.updatedAt)).limit(200))),
);

const articleSchema = z.object({ title: z.string().trim().min(5).max(140), summary: z.string().trim().min(10).max(300), category: z.string().trim().min(2).max(40), body: z.string().trim().min(100, "Articles need at least 100 characters").max(50000) });

academyRouter.post(
  "/",
  requirePermission("academy:write"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(articleSchema, req.body);
    const base = slugify(body.title) || "article";
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(academyArticles).where(sql`${academyArticles.slug} like ${base + "%"}`);
    const [a] = await db.insert(academyArticles).values({ ...body, authorId: u.id, slug: n ? `${base}-${n + 1}` : base }).returning({ id: academyArticles.id, slug: academyArticles.slug });
    created(res, a);
  }),
);

academyRouter.patch(
  "/:id",
  requirePermission("academy:write"),
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Article");
    const body = parse(articleSchema.partial(), req.body);
    if (!Object.keys(body).length) throw AppError.badRequest("Nothing to update");
    const r = await db.update(academyArticles).set(body).where(eq(academyArticles.id, id)).returning({ id: academyArticles.id });
    if (!r.length) throw AppError.notFound("Article");
    ok(res, { id });
  }),
);

for (const [action, status] of [["publish", "PUBLISHED"], ["unpublish", "DRAFT"]] as const) {
  academyRouter.post(
    `/:id/${action}`,
    requirePermission("academy:write"),
    wrap(async (req, res) => {
      const id = req.params.id as string;
      if (!isUuid(id)) throw AppError.notFound("Article");
      const r = await db.update(academyArticles).set({ status, publishedAt: status === "PUBLISHED" ? sql`coalesce(${academyArticles.publishedAt}, now())` : undefined }).where(eq(academyArticles.id, id)).returning({ id: academyArticles.id });
      if (!r.length) throw AppError.notFound("Article");
      await audit(db, { action: `academy.${action}`, entityType: "academy_article", entityId: id, req });
      ok(res, { id, status });
    }),
  );
}

academyRouter.get(
  "/:slug",
  wrap(async (req, res) => {
    const [a] = await db.select({ ...articleCols, body: academyArticles.body, status: academyArticles.status }).from(academyArticles).innerJoin(userProfiles, eq(userProfiles.userId, academyArticles.authorId)).where(eq(academyArticles.slug, req.params.slug as string));
    if (!a || (a.status !== "PUBLISHED" && !req.user?.permissions.has("academy:write"))) throw AppError.notFound("Article");
    ok(res, a);
  }),
);

/* ======================= organization staff & analytics ======================= */
export const orgOpsRouter = Router();

async function managedOrg(id: string, userId: string) {
  if (!isUuid(id)) throw AppError.notFound("Organization");
  const [o] = await db.select({ id: organizations.id, ownerId: organizations.ownerId, name: organizations.name }).from(organizations).where(and(eq(organizations.id, id), isNull(organizations.deletedAt)));
  if (!o || !(await isOrgManager(userId, id))) throw AppError.notFound("Organization");
  return o;
}

orgOpsRouter.get(
  "/:id/staff",
  requireAuth,
  wrap(async (req, res) => {
    const o = await managedOrg(req.params.id as string, me(req).id);
    const rows = await db.select({ userId: organizationMembers.userId, role: organizationMembers.role, username: users.username, displayName: userProfiles.displayName }).from(organizationMembers).innerJoin(users, eq(users.id, organizationMembers.userId)).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(organizationMembers.organizationId, o.id)).orderBy(asc(organizationMembers.createdAt));
    const [owner] = await db.select({ username: users.username, displayName: userProfiles.displayName }).from(users).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.id, o.ownerId));
    ok(res, { owner, staff: rows.filter((r) => r.userId !== o.ownerId), canManage: o.ownerId === me(req).id });
  }),
);

orgOpsRouter.post(
  "/:id/staff",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const o = await managedOrg(req.params.id as string, u.id);
    if (o.ownerId !== u.id) throw AppError.forbidden("Only the owner can manage staff");
    const { username, role } = parse(z.object({ username: z.string().trim().toLowerCase().min(3), role: z.enum(["MANAGER", "STAFF"]) }), req.body);
    const [t] = await db.select({ id: users.id }).from(users).where(and(eq(users.username, username), eq(users.status, "ACTIVE")));
    if (!t) throw AppError.badRequest("That username does not exist");
    if (t.id === o.ownerId) throw AppError.badRequest("The owner is already part of the organization");
    await db.transaction(async (tx) => {
      await tx.insert(organizationMembers).values({ organizationId: o.id, userId: t.id, role }).onConflictDoUpdate({ target: [organizationMembers.organizationId, organizationMembers.userId], set: { role } });
      await audit(tx, { action: "org.staff_set", entityType: "organization", entityId: o.id, after: { userId: t.id, role }, req });
      await notify(tx, [t.id], { type: "organization", title: `You were added to ${o.name} as ${role.toLowerCase()}`, link: "/organization" });
    });
    created(res, { userId: t.id, role });
  }),
);

orgOpsRouter.delete(
  "/:id/staff/:userId",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const o = await managedOrg(req.params.id as string, u.id);
    if (o.ownerId !== u.id) throw AppError.forbidden("Only the owner can manage staff");
    const target = req.params.userId as string;
    if (!isUuid(target)) throw AppError.notFound("Member");
    const r = await db.delete(organizationMembers).where(and(eq(organizationMembers.organizationId, o.id), eq(organizationMembers.userId, target))).returning({ id: organizationMembers.id });
    if (!r.length) throw AppError.notFound("Member");
    await audit(db, { action: "org.staff_remove", entityType: "organization", entityId: o.id, after: { userId: target }, req });
    ok(res, { userId: target });
  }),
);

/** Every figure comes straight from stored records; nothing is estimated. */
orgOpsRouter.get(
  "/:id/analytics",
  requireAuth,
  wrap(async (req, res) => {
    const o = await managedOrg(req.params.id as string, me(req).id);
    const [followers] = await db.select({ total: sql<number>`count(*)::int`, last30: sql<number>`count(*) filter (where ${organizationFollows.createdAt} > now() - interval '30 days')::int` }).from(organizationFollows).where(eq(organizationFollows.organizationId, o.id));
    const byStatus = await db.select({ status: tournaments.status, n: sql<number>`count(*)::int` }).from(tournaments).where(and(eq(tournaments.organizationId, o.id), isNull(tournaments.deletedAt))).groupBy(tournaments.status);
    const [regs] = await db
      .select({ total: sql<number>`count(*)::int`, approved: sql<number>`count(*) filter (where ${tournamentRegistrations.status} = 'APPROVED')::int`, rejected: sql<number>`count(*) filter (where ${tournamentRegistrations.status} = 'REJECTED')::int`, pending: sql<number>`count(*) filter (where ${tournamentRegistrations.status} = 'PENDING')::int` })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(and(eq(tournaments.organizationId, o.id), isNull(tournaments.deletedAt)));
    const perTournament = await db
      .select({ id: tournaments.id, title: tournaments.title, slug: tournaments.slug, status: tournaments.status, maxParticipants: tournaments.maxParticipants, prizePoolBdt: tournaments.prizePoolBdt, registrations: sql<number>`count(${tournamentRegistrations.id}) filter (where ${tournamentRegistrations.status} in ('PENDING','APPROVED'))::int`, approved: sql<number>`count(${tournamentRegistrations.id}) filter (where ${tournamentRegistrations.status} = 'APPROVED')::int` })
      .from(tournaments)
      .leftJoin(tournamentRegistrations, eq(tournamentRegistrations.tournamentId, tournaments.id))
      .where(and(eq(tournaments.organizationId, o.id), isNull(tournaments.deletedAt)))
      .groupBy(tournaments.id)
      .orderBy(desc(tournaments.startsAt))
      .limit(20);
    const decided = regs.approved + regs.rejected;
    ok(res, { followers, tournamentsByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s.n])), registrations: { ...regs, approvalRate: decided ? Math.round((regs.approved / decided) * 100) : null }, perTournament: perTournament.map((t) => ({ ...t, fillRate: t.maxParticipants ? Math.round((t.approved / t.maxParticipants) * 100) : 0 })) });
  }),
);

/* ============================ prize distributions ============================ */
export const prizesRouter = Router();

async function tournamentFor(id: string, userId: string | undefined) {
  if (!isUuid(id)) throw AppError.notFound("Tournament");
  const [t] = await db.select().from(tournaments).where(and(eq(tournaments.id, id), isNull(tournaments.deletedAt)));
  if (!t) throw AppError.notFound("Tournament");
  const manages = !!userId && (t.organizerId === userId || (t.organizationId ? await isOrgManager(userId, t.organizationId) : false));
  return { t, manages };
}

prizesRouter.get(
  "/:id/prizes",
  wrap(async (req, res) => {
    const { t, manages } = await tournamentFor(req.params.id as string, req.user?.id);
    const rows = await db
      .select({ id: prizeDistributions.id, rank: prizeDistributions.rank, amountBdt: prizeDistributions.amountBdt, status: prizeDistributions.status, paymentNote: prizeDistributions.paymentNote, paidAt: prizeDistributions.paidAt, confirmedAt: prizeDistributions.confirmedAt, registrationId: prizeDistributions.registrationId, name: tournamentRegistrations.displayName, registeredById: tournamentRegistrations.registeredById })
      .from(prizeDistributions)
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, prizeDistributions.registrationId))
      .where(eq(prizeDistributions.tournamentId, t.id))
      .orderBy(asc(prizeDistributions.rank));
    ok(res, { prizePoolBdt: t.prizePoolBdt, canManage: manages, rows: rows.map(({ registeredById, paymentNote, ...r }) => ({ ...r, mine: registeredById === req.user?.id, paymentNote: manages || registeredById === req.user?.id ? paymentNote : null })) });
  }),
);

prizesRouter.put(
  "/:id/prizes",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const { t, manages } = await tournamentFor(req.params.id as string, u.id);
    if (!manages) throw AppError.forbidden("Only the organizer can record prizes");
    if (t.status !== "COMPLETED") throw AppError.conflict("Prizes can be recorded once the tournament is completed", "NOT_COMPLETED");
    const { items } = parse(z.object({ items: z.array(z.object({ registrationId: z.string().uuid(), amountBdt: z.number().int().min(0).max(10_000_000) })).min(1).max(50) }), req.body);
    if (new Set(items.map((i) => i.registrationId)).size !== items.length) throw AppError.badRequest("Each team can appear once");
    const total = items.reduce((s, i) => s + i.amountBdt, 0);
    if (total > t.prizePoolBdt) throw AppError.badRequest(`These prizes add up to ৳${total}, more than the ৳${t.prizePoolBdt} prize pool`);
    const ranks = await db.select({ registrationId: leaderboardEntries.registrationId, rank: leaderboardEntries.rank }).from(leaderboardEntries).where(and(eq(leaderboardEntries.tournamentId, t.id), inArray(leaderboardEntries.registrationId, items.map((i) => i.registrationId))));
    if (ranks.length !== items.length) throw AppError.badRequest("Every prize must go to a team on this tournament's leaderboard");
    await db.transaction(async (tx) => {
      const existing = await tx.select({ id: prizeDistributions.id, status: prizeDistributions.status, registrationId: prizeDistributions.registrationId }).from(prizeDistributions).where(eq(prizeDistributions.tournamentId, t.id));
      const locked = existing.filter((e) => e.status !== "PLANNED");
      for (const l of locked) if (!items.some((i) => i.registrationId === l.registrationId)) throw AppError.conflict("A prize that was already paid can't be removed", "LOCKED");
      await tx.delete(prizeDistributions).where(and(eq(prizeDistributions.tournamentId, t.id), eq(prizeDistributions.status, "PLANNED")));
      for (const i of items) {
        if (locked.some((l) => l.registrationId === i.registrationId)) continue;
        await tx.insert(prizeDistributions).values({ tournamentId: t.id, registrationId: i.registrationId, amountBdt: i.amountBdt, rank: ranks.find((r) => r.registrationId === i.registrationId)!.rank });
      }
      await audit(tx, { action: "prizes.plan", entityType: "tournament", entityId: t.id, after: { items, total }, req });
    });
    ok(res, { total });
  }),
);

async function prizeFor(id: string) {
  if (!isUuid(id)) throw AppError.notFound("Prize");
  const [p] = await db.select({ p: prizeDistributions, t: tournaments, recipient: tournamentRegistrations.registeredById }).from(prizeDistributions).innerJoin(tournaments, eq(tournaments.id, prizeDistributions.tournamentId)).innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, prizeDistributions.registrationId)).where(eq(prizeDistributions.id, id));
  if (!p) throw AppError.notFound("Prize");
  return p;
}

export const prizeActionsRouter = Router();
prizeActionsRouter.use(requireAuth);

prizeActionsRouter.post(
  "/:id/mark-paid",
  wrap(async (req, res) => {
    const u = me(req);
    const { note } = parse(z.object({ note: z.string().trim().min(3, "Say how it was paid (method and reference)").max(500) }), req.body);
    const { p, t, recipient } = await prizeFor(req.params.id as string);
    if (!(t.organizerId === u.id || (t.organizationId && (await isOrgManager(u.id, t.organizationId))))) throw AppError.notFound("Prize");
    if (p.status !== "PLANNED") throw AppError.conflict("This prize was already marked as paid", "BAD_STATE");
    await db.transaction(async (tx) => {
      await tx.update(prizeDistributions).set({ status: "MARKED_PAID", paymentNote: note, paidAt: new Date() }).where(eq(prizeDistributions.id, p.id));
      await audit(tx, { action: "prize.mark_paid", entityType: "prize", entityId: p.id, after: { amountBdt: p.amountBdt }, req });
      await notify(tx, [recipient], { type: "tournament", title: `${t.title}: the organizer says your ৳${p.amountBdt} prize was paid`, body: "Please confirm once you have received it.", link: `/tournaments/${t.slug}` });
    });
    ok(res, { id: p.id, status: "MARKED_PAID" });
  }),
);

for (const [action, to] of [["confirm", "CONFIRMED"], ["dispute", "DISPUTED"]] as const) {
  prizeActionsRouter.post(
    `/:id/${action}`,
    wrap(async (req, res) => {
      const u = me(req);
      const { p, t, recipient } = await prizeFor(req.params.id as string);
      if (recipient !== u.id) throw AppError.notFound("Prize");
      if (p.status !== "MARKED_PAID") throw AppError.conflict("Only a prize marked as paid can be " + (action === "confirm" ? "confirmed" : "disputed"), "BAD_STATE");
      await db.transaction(async (tx) => {
        await tx.update(prizeDistributions).set({ status: to, confirmedAt: to === "CONFIRMED" ? new Date() : null }).where(eq(prizeDistributions.id, p.id));
        await audit(tx, { action: `prize.${action}`, entityType: "prize", entityId: p.id, req });
        await notify(tx, [t.organizerId], { type: "tournament", title: to === "CONFIRMED" ? `Prize receipt confirmed for ${t.title}` : `A prize receipt was disputed for ${t.title}`, body: to === "DISPUTED" ? "The team says they did not receive it. A dispute may be opened." : undefined, link: `/tournaments/${t.slug}` });
      });
      ok(res, { id: p.id, status: to });
    }),
  );
}

export const adminFinanceRouter = Router();
adminFinanceRouter.use(requirePermission("admin:finance"));
adminFinanceRouter.get(
  "/summary",
  wrap(async (_req, res) => {
    const prizes = await db.select({ status: prizeDistributions.status, n: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${prizeDistributions.amountBdt}),0)::int` }).from(prizeDistributions).groupBy(prizeDistributions.status);
    const [market] = await db.select({ completed: sql<number>`count(*)::int`, volume: sql<number>`coalesce(sum(${marketplaceOrders.totalBdt}),0)::int` }).from(marketplaceOrders).where(eq(marketplaceOrders.status, "COMPLETED"));
    const [pools] = await db.select({ pool: sql<number>`coalesce(sum(${tournaments.prizePoolBdt}),0)::int`, fees: sql<number>`coalesce(sum(${tournaments.entryFeeBdt}),0)::int` }).from(tournaments).where(eq(tournaments.status, "COMPLETED"));
    const overdue = await db.select({ id: prizeDistributions.id, title: tournaments.title, amountBdt: prizeDistributions.amountBdt, status: prizeDistributions.status }).from(prizeDistributions).innerJoin(tournaments, eq(tournaments.id, prizeDistributions.tournamentId)).where(sql`${prizeDistributions.status} = 'DISPUTED' or (${prizeDistributions.status} = 'PLANNED' and ${tournaments.endsAt} < now() - interval '14 days')`).limit(50);
    ok(res, { note: "Records only. EsportsGrid does not process or hold money; these figures are what organizers and recipients have reported.", prizes, marketplace: market, completedTournaments: pools, attention: overdue });
  }),
);
