import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  organizationFollows,
  organizationMembers,
  organizations,
  playerAvailability,
  recruitmentPosts,
  registrationMembers,
  teamInvites,
  teamMembers,
  teams,
  tournamentMatches,
  tournamentRegistrations,
  tournaments,
  tryoutApplications,
  userProfiles,
  users,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, isUuid, ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { me, requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { playerStats } from "../services/identity.js";
import { recommendPlayers } from "../services/recommend.js";

export const recruitmentRouter = Router();

const postSelect = {
  id: recruitmentPosts.id,
  kind: recruitmentPosts.kind,
  title: recruitmentPosts.title,
  description: recruitmentPosts.description,
  roleWanted: recruitmentPosts.roleWanted,
  requirements: recruitmentPosts.requirements,
  minTournaments: recruitmentPosts.minTournaments,
  eventAt: recruitmentPosts.eventAt,
  location: recruitmentPosts.location,
  slots: recruitmentPosts.slots,
  status: recruitmentPosts.status,
  createdAt: recruitmentPosts.createdAt,
  organizationId: recruitmentPosts.organizationId,
  organizationName: organizations.name,
  organizationSlug: organizations.slug,
  organizationVerified: organizations.verificationStatus,
  teamId: recruitmentPosts.teamId,
  teamName: teams.name,
  createdById: recruitmentPosts.createdById,
};

const baseQuery = () =>
  db
    .select(postSelect)
    .from(recruitmentPosts)
    .leftJoin(organizations, eq(organizations.id, recruitmentPosts.organizationId))
    .leftJoin(teams, eq(teams.id, recruitmentPosts.teamId));

/** Can this user publish for / manage the given team or organization? */
async function canPublish(userId: string, teamId?: string | null, organizationId?: string | null) {
  if (teamId) {
    const [t] = await db.select().from(teams).where(and(eq(teams.id, teamId), isNull(teams.deletedAt)));
    if (!t) throw AppError.notFound("Team");
    if (t.captainId === userId) return { teamId: t.id, organizationId: t.organizationId ?? organizationId ?? null };
    if (t.organizationId && (await isOrgManager(userId, t.organizationId))) return { teamId: t.id, organizationId: t.organizationId };
    throw AppError.forbidden("Only the team captain or organization managers can publish for this team");
  }
  if (organizationId) {
    if (await isOrgManager(userId, organizationId)) return { teamId: null, organizationId };
    throw AppError.forbidden("Only organization owners and managers can publish for this organization");
  }
  throw AppError.badRequest("Choose a team or an organization to publish for");
}

export async function isOrgManager(userId: string, orgId: string) {
  const [o] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)));
  if (!o) return false;
  if (o.ownerId === userId) return true;
  const [m] = await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, orgId), eq(organizationMembers.userId, userId)));
  return m?.role === "OWNER" || m?.role === "MANAGER";
}

async function loadPostForManager(id: string, userId: string) {
  if (!isUuid(id)) throw AppError.notFound("Post");
  const [p] = await db.select().from(recruitmentPosts).where(eq(recruitmentPosts.id, id));
  if (!p) throw AppError.notFound("Post");
  const allowed = p.createdById === userId || (p.teamId ? (await db.select({ c: teams.captainId }).from(teams).where(eq(teams.id, p.teamId)))[0]?.c === userId : false) || (p.organizationId ? await isOrgManager(userId, p.organizationId) : false);
  if (!allowed) throw AppError.forbidden("You do not manage this post");
  return p;
}

/* ------------------------------ public list ------------------------------ */

recruitmentRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const kind = z.enum(["RECRUITMENT", "TRYOUT", "SUBSTITUTE"]).optional().parse(req.query.kind || undefined);
    const where = and(
      eq(recruitmentPosts.status, "OPEN"),
      // Expired tryouts and substitute calls drop off the public list.
      or(isNull(recruitmentPosts.eventAt), sql`${recruitmentPosts.eventAt} > now()`),
      kind ? eq(recruitmentPosts.kind, kind) : undefined,
      typeof req.query.role === "string" && req.query.role ? eq(recruitmentPosts.roleWanted, req.query.role) : undefined,
      typeof req.query.organizationId === "string" && isUuid(req.query.organizationId) ? eq(recruitmentPosts.organizationId, req.query.organizationId) : undefined,
      q ? or(ilike(recruitmentPosts.title, `%${escapeLike(q)}%`), ilike(organizations.name, `%${escapeLike(q)}%`), ilike(teams.name, `%${escapeLike(q)}%`)) : undefined,
    );
    const rows = await baseQuery().where(where).orderBy(asc(sql`case when ${recruitmentPosts.kind} = 'SUBSTITUTE' then 0 else 1 end`), desc(recruitmentPosts.createdAt)).limit(pageSize).offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(recruitmentPosts).leftJoin(organizations, eq(organizations.id, recruitmentPosts.organizationId)).leftJoin(teams, eq(teams.id, recruitmentPosts.teamId)).where(where);
    ok(res, rows.map(({ createdById: _c, ...r }) => r), { page, pageSize, total });
  }),
);

/* ----------------------- signed-in lists (before /:id) ----------------------- */

recruitmentRouter.get(
  "/mine/posts",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const rows = await baseQuery()
      .where(or(eq(recruitmentPosts.createdById, u.id), sql`${recruitmentPosts.teamId} in (select id from teams where captain_id = ${u.id})`, sql`${recruitmentPosts.organizationId} in (select id from organizations where owner_id = ${u.id})`))
      .orderBy(desc(recruitmentPosts.createdAt));
    const counts = rows.length ? await db.select({ postId: tryoutApplications.postId, n: sql<number>`count(*)::int` }).from(tryoutApplications).where(and(inArray(tryoutApplications.postId, rows.map((r) => r.id)), sql`${tryoutApplications.status} <> 'WITHDRAWN'`)).groupBy(tryoutApplications.postId) : [];
    const byPost = new Map(counts.map((c) => [c.postId, c.n]));
    ok(res, rows.map(({ createdById: _c, ...r }) => ({ ...r, applicants: byPost.get(r.id) ?? 0 })));
  }),
);

recruitmentRouter.get(
  "/mine/applications",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await db
      .select({ a: tryoutApplications, title: recruitmentPosts.title, kind: recruitmentPosts.kind, eventAt: recruitmentPosts.eventAt, location: recruitmentPosts.location, orgName: organizations.name, teamName: teams.name })
      .from(tryoutApplications)
      .innerJoin(recruitmentPosts, eq(recruitmentPosts.id, tryoutApplications.postId))
      .leftJoin(organizations, eq(organizations.id, recruitmentPosts.organizationId))
      .leftJoin(teams, eq(teams.id, recruitmentPosts.teamId))
      .where(eq(tryoutApplications.userId, me(req).id))
      .orderBy(desc(tryoutApplications.createdAt));
    ok(res, rows.map((r) => ({ id: r.a.id, postId: r.a.postId, status: r.a.status, message: r.a.message, decisionNote: r.a.decisionNote, createdAt: r.a.createdAt, title: r.title, kind: r.kind, eventAt: r.eventAt, location: r.location, publisher: r.orgName ?? r.teamName })));
  }),
);

recruitmentRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Post");
    const [p] = await baseQuery().where(eq(recruitmentPosts.id, id));
    if (!p) throw AppError.notFound("Post");
    let myApplication: { id: string; status: string } | null = null;
    let canManage = false;
    if (req.user) {
      const [a] = await db.select({ id: tryoutApplications.id, status: tryoutApplications.status }).from(tryoutApplications).where(and(eq(tryoutApplications.postId, id), eq(tryoutApplications.userId, req.user.id)));
      myApplication = a ?? null;
      canManage = p.createdById === req.user.id || (!!p.organizationId && (await isOrgManager(req.user.id, p.organizationId))) || (!!p.teamId && (await db.select({ c: teams.captainId }).from(teams).where(eq(teams.id, p.teamId)))[0]?.c === req.user.id);
    }
    const { createdById: _c, ...rest } = p;
    ok(res, { ...rest, myApplication, canManage });
  }),
);

/* ------------------------------ publish / manage ------------------------------ */

const postSchema = z.object({
  kind: z.enum(["RECRUITMENT", "TRYOUT", "SUBSTITUTE"]),
  teamId: z.string().uuid().optional(),
  organizationId: z.string().uuid().optional(),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().max(2000).optional(),
  roleWanted: z.string().trim().max(40).optional(),
  requirements: z.string().trim().max(1000).optional(),
  minTournaments: z.number().int().min(0).max(100).default(0),
  eventAt: z.string().datetime().optional(),
  location: z.string().trim().max(120).optional(),
  slots: z.number().int().min(1).max(20).default(1),
});

recruitmentRouter.post(
  "/",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(postSchema, req.body);
    if ((body.kind === "TRYOUT" || body.kind === "SUBSTITUTE") && !body.eventAt) throw AppError.badRequest(body.kind === "TRYOUT" ? "A tryout needs a date and time" : "Say when the substitute is needed");
    if (body.eventAt && new Date(body.eventAt) <= new Date()) throw AppError.badRequest("The date must be in the future");
    const owner = await canPublish(u.id, body.teamId, body.organizationId);
    const post = await db.transaction(async (tx) => {
      const [p] = await tx.insert(recruitmentPosts).values({ ...body, eventAt: body.eventAt ? new Date(body.eventAt) : null, teamId: owner.teamId, organizationId: owner.organizationId, createdById: u.id }).returning();
      await audit(tx, { action: "recruitment.publish", entityType: "recruitment_post", entityId: p.id, after: { kind: p.kind, title: p.title }, req });
      if (owner.organizationId && body.kind !== "SUBSTITUTE") {
        const followers = await tx.select({ userId: organizationFollows.userId }).from(organizationFollows).where(eq(organizationFollows.organizationId, owner.organizationId));
        const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, owner.organizationId));
        await notify(tx, followers.map((f) => f.userId).filter((x) => x !== u.id), { type: "recruitment", title: `${org?.name ?? "An organization"} posted: ${p.title}`, link: `/recruitment/${p.id}` });
      }
      return p;
    });

    // Emergency substitutes: alert players who marked themselves available at that time.
    if (post.kind === "SUBSTITUTE" && post.eventAt) {
      const candidates = await db
        .selectDistinct({ userId: playerAvailability.userId })
        .from(playerAvailability)
        .innerJoin(userProfiles, eq(userProfiles.userId, playerAvailability.userId))
        .where(and(eq(playerAvailability.status, "AVAILABLE"), sql`${playerAvailability.startsAt} <= ${post.eventAt}`, sql`${playerAvailability.endsAt} >= ${post.eventAt}`, eq(userProfiles.isPublic, true), post.roleWanted ? ilike(userProfiles.preferredRole, post.roleWanted) : undefined))
        .limit(25);
      await notify(db, candidates.map((c) => c.userId).filter((x) => x !== u.id), { type: "recruitment", title: `Substitute needed: ${post.title}`, body: "You marked yourself available at this time.", link: `/recruitment/${post.id}` });
    }
    created(res, post);
  }),
);

recruitmentRouter.patch(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const p = await loadPostForManager(req.params.id as string, u.id);
    const body = parse(postSchema.pick({ title: true, description: true, requirements: true, slots: true, location: true }).partial().extend({ status: z.enum(["OPEN", "CLOSED"]).optional() }), req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");
    const [row] = await db.update(recruitmentPosts).set(body).where(eq(recruitmentPosts.id, p.id)).returning();
    await audit(db, { action: "recruitment.update", entityType: "recruitment_post", entityId: p.id, after: body, req });
    ok(res, row);
  }),
);

/* ------------------------------ applications ------------------------------ */

recruitmentRouter.post(
  "/:id/apply",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Post");
    const { message } = parse(z.object({ message: z.string().trim().max(1000).optional() }), req.body);
    const [p] = await db.select().from(recruitmentPosts).where(eq(recruitmentPosts.id, id));
    if (!p) throw AppError.notFound("Post");
    if (p.status !== "OPEN" || (p.eventAt && p.eventAt <= new Date())) throw AppError.conflict("Applications are closed for this post", "POST_CLOSED");
    if (p.createdById === u.id) throw AppError.badRequest("You cannot apply to your own post");
    if (p.teamId) {
      const [m] = await db.select({ id: teamMembers.id }).from(teamMembers).where(and(eq(teamMembers.teamId, p.teamId), eq(teamMembers.userId, u.id), isNull(teamMembers.leftAt)));
      if (m) throw AppError.conflict("You are already on this team", "ALREADY_MEMBER");
    }
    if (p.minTournaments > 0) {
      const s = await playerStats(u.id);
      if (s.tournaments < p.minTournaments) throw AppError.conflict(`This post requires ${p.minTournaments} verified tournament(s); you have ${s.tournaments}`, "REQUIREMENTS_NOT_MET");
    }
    const [existing] = await db.select().from(tryoutApplications).where(and(eq(tryoutApplications.postId, id), eq(tryoutApplications.userId, u.id)));
    if (existing && existing.status !== "WITHDRAWN") throw AppError.conflict("You have already applied", "ALREADY_APPLIED");
    const row = await db.transaction(async (tx) => {
      const [a] = existing
        ? await tx.update(tryoutApplications).set({ status: "APPLIED", message, decisionNote: null }).where(eq(tryoutApplications.id, existing.id)).returning()
        : await tx.insert(tryoutApplications).values({ postId: id, userId: u.id, message }).returning();
      const managers = [p.createdById];
      await notify(tx, managers, { type: "recruitment", title: `${u.username} applied: ${p.title}`, link: `/recruitment/${p.id}` });
      return a;
    });
    created(res, row);
  }),
);

recruitmentRouter.post(
  "/:id/withdraw",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Post");
    const r = await db.update(tryoutApplications).set({ status: "WITHDRAWN" }).where(and(eq(tryoutApplications.postId, id), eq(tryoutApplications.userId, u.id), inArray(tryoutApplications.status, ["APPLIED", "SHORTLISTED"]))).returning();
    if (!r.length) throw AppError.notFound("Application");
    ok(res, { id: r[0].id, status: "WITHDRAWN" });
  }),
);

recruitmentRouter.get(
  "/:id/applications",
  requireAuth,
  wrap(async (req, res) => {
    const p = await loadPostForManager(req.params.id as string, me(req).id);
    const rows = await db
      .select({ a: tryoutApplications, username: users.username, displayName: userProfiles.displayName, role: userProfiles.preferredRole, verified: userProfiles.verificationStatus, esportsId: users.esportsId })
      .from(tryoutApplications)
      .innerJoin(users, eq(users.id, tryoutApplications.userId))
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(eq(tryoutApplications.postId, p.id), sql`${tryoutApplications.status} <> 'WITHDRAWN'`))
      .orderBy(desc(tryoutApplications.createdAt));
    const out = [];
    for (const r of rows) {
      const s = await playerStats(r.a.userId);
      out.push({ id: r.a.id, status: r.a.status, message: r.a.message, decisionNote: r.a.decisionNote, createdAt: r.a.createdAt, username: r.username, displayName: r.displayName, preferredRole: r.role, verified: r.verified === "VERIFIED", esportsId: r.esportsId, stats: { tournaments: s.tournaments, matches: s.matches, kills: s.kills, booyahs: s.booyahs } });
    }
    ok(res, out);
  }),
);

const decisionSchema = z.object({ status: z.enum(["SHORTLISTED", "SELECTED", "REJECTED"]), note: z.string().trim().max(500).optional() });

recruitmentRouter.patch(
  "/applications/:appId",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const appId = req.params.appId as string;
    if (!isUuid(appId)) throw AppError.notFound("Application");
    const body = parse(decisionSchema, req.body);
    const [a] = await db.select().from(tryoutApplications).where(eq(tryoutApplications.id, appId));
    if (!a) throw AppError.notFound("Application");
    const post = await loadPostForManager(a.postId, u.id);
    if (a.status === "WITHDRAWN") throw AppError.conflict("The player withdrew this application", "WITHDRAWN");
    await db.transaction(async (tx) => {
      await tx.update(tryoutApplications).set({ status: body.status, decisionNote: body.note }).where(eq(tryoutApplications.id, appId));
      let extra = "";
      // Selecting a player for a team post sends a team invitation they can accept.
      if (body.status === "SELECTED" && post.teamId) {
        const [member] = await tx.select({ id: teamMembers.id }).from(teamMembers).where(and(eq(teamMembers.teamId, post.teamId), eq(teamMembers.userId, a.userId), isNull(teamMembers.leftAt)));
        const [pending] = await tx.select({ id: teamInvites.id }).from(teamInvites).where(and(eq(teamInvites.teamId, post.teamId), eq(teamInvites.inviteeId, a.userId), eq(teamInvites.status, "PENDING")));
        if (!member && !pending) {
          await tx.insert(teamInvites).values({ teamId: post.teamId, inviteeId: a.userId, invitedById: u.id });
          extra = " A team invitation is waiting on your dashboard.";
        }
      }
      await audit(tx, { action: `recruitment.application.${body.status.toLowerCase()}`, entityType: "application", entityId: appId, after: { postId: post.id, userId: a.userId, note: body.note }, req });
      await notify(tx, [a.userId], { type: "recruitment", title: `Your application was ${body.status === "SELECTED" ? "accepted" : body.status.toLowerCase()}: ${post.title}`, body: `${body.note ?? ""}${extra}`.trim() || undefined, link: "/tryouts" });
    });
    ok(res, { id: appId, status: body.status });
  }),
);

recruitmentRouter.get(
  "/:id/recommendations",
  requireAuth,
  wrap(async (req, res) => {
    const p = await loadPostForManager(req.params.id as string, me(req).id);
    ok(res, await recommendPlayers({ roleWanted: p.roleWanted, eventAt: p.eventAt, teamId: p.teamId }));
  }),
);

/* ------------------------------ availability + calendar ------------------------------ */

export const availabilityRouter = Router();
availabilityRouter.use(requireAuth);

availabilityRouter.get(
  "/",
  wrap(async (req, res) => {
    ok(res, await db.select().from(playerAvailability).where(and(eq(playerAvailability.userId, me(req).id), sql`${playerAvailability.endsAt} > now() - interval '1 day'`)).orderBy(asc(playerAvailability.startsAt)));
  }),
);

const slotSchema = z.object({ status: z.enum(["AVAILABLE", "UNAVAILABLE"]).default("AVAILABLE"), startsAt: z.string().datetime(), endsAt: z.string().datetime(), note: z.string().trim().max(200).optional() });

availabilityRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(slotSchema, req.body);
    const s = new Date(body.startsAt);
    const e = new Date(body.endsAt);
    if (e <= s) throw AppError.badRequest("The end must be after the start");
    if (e.getTime() - s.getTime() > 14 * 86_400_000) throw AppError.badRequest("A single slot can span at most 14 days");
    if (e <= new Date()) throw AppError.badRequest("That time has already passed");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(playerAvailability).where(and(eq(playerAvailability.userId, u.id), sql`${playerAvailability.endsAt} > now()`));
    if (n >= 100) throw AppError.conflict("You have too many upcoming slots; remove some first", "TOO_MANY");
    const [row] = await db.insert(playerAvailability).values({ userId: u.id, status: body.status, startsAt: s, endsAt: e, note: body.note }).returning();
    created(res, row);
  }),
);

availabilityRouter.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Slot");
    const r = await db.delete(playerAvailability).where(and(eq(playerAvailability.id, id), eq(playerAvailability.userId, me(req).id))).returning({ id: playerAvailability.id });
    if (!r.length) throw AppError.notFound("Slot");
    ok(res, { id });
  }),
);

export const calendarRouter = Router();
calendarRouter.use(requireAuth);

/** One merged timeline: your availability, your matches (and your teams'), tryouts you applied to, tournament starts. */
calendarRouter.get(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 7 * 86_400_000);
    const to = req.query.to ? new Date(String(req.query.to)) : new Date(Date.now() + 60 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) throw AppError.badRequest("Invalid date range");
    const availability = await db.select().from(playerAvailability).where(and(eq(playerAvailability.userId, u.id), sql`${playerAvailability.endsAt} >= ${from}`, sql`${playerAvailability.startsAt} <= ${to}`)).orderBy(asc(playerAvailability.startsAt));
    const matches = await db
      .selectDistinct({ id: tournamentMatches.id, at: tournamentMatches.scheduledAt, no: tournamentMatches.matchNumber, tournament: tournaments.title, team: tournamentRegistrations.displayName })
      .from(registrationMembers)
      .innerJoin(tournamentRegistrations, and(eq(tournamentRegistrations.id, registrationMembers.registrationId), eq(tournamentRegistrations.status, "APPROVED")))
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .innerJoin(tournamentMatches, eq(tournamentMatches.tournamentId, tournaments.id))
      .where(and(eq(registrationMembers.userId, u.id), sql`${tournamentMatches.status} <> 'CANCELLED'`, sql`${tournamentMatches.scheduledAt} between ${from} and ${to}`));
    const tryouts = await db
      .select({ id: recruitmentPosts.id, at: recruitmentPosts.eventAt, title: recruitmentPosts.title, kind: recruitmentPosts.kind, status: tryoutApplications.status })
      .from(tryoutApplications)
      .innerJoin(recruitmentPosts, eq(recruitmentPosts.id, tryoutApplications.postId))
      .where(and(eq(tryoutApplications.userId, u.id), inArray(tryoutApplications.status, ["APPLIED", "SHORTLISTED", "SELECTED"]), sql`${recruitmentPosts.eventAt} between ${from} and ${to}`));
    const starts = await db
      .selectDistinct({ id: tournaments.id, at: tournaments.startsAt, title: tournaments.title, slug: tournaments.slug })
      .from(registrationMembers)
      .innerJoin(tournamentRegistrations, and(eq(tournamentRegistrations.id, registrationMembers.registrationId), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])))
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(and(eq(registrationMembers.userId, u.id), sql`${tournaments.startsAt} between ${from} and ${to}`));
    const events = [
      ...matches.map((m) => ({ type: "MATCH" as const, id: m.id, at: m.at, title: `${m.tournament} · Match ${m.no}`, detail: m.team, link: `/matches/${m.id}` })),
      ...tryouts.map((t) => ({ type: "TRYOUT" as const, id: t.id, at: t.at!, title: t.title, detail: `${t.kind.toLowerCase()} · ${t.status.toLowerCase()}`, link: `/recruitment/${t.id}` })),
      ...starts.map((s) => ({ type: "TOURNAMENT" as const, id: s.id, at: s.at, title: `${s.title} starts`, detail: null, link: `/tournaments/${s.slug}` })),
    ].sort((a, b) => +new Date(a.at) - +new Date(b.at));
    ok(res, { availability, events });
  }),
);
