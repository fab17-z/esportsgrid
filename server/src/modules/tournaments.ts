import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  matchResults,
  organizations,
  registrationMembers,
  teamMembers,
  teams,
  tournamentMatches,
  tournamentRegistrations,
  tournaments,
  userProfiles,
  users,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, isUuid, ok, paginationSchema, parse, randomSuffix, slugify, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { defaultScoring, scoringSchema } from "../services/scoring.js";
import { computeStandings } from "../services/standings.js";
import type { AuthUser } from "../middleware/auth.js";

export const tournamentsRouter = Router();

type Tournament = typeof tournaments.$inferSelect;

export const canManage = (user: AuthUser | undefined, t: Pick<Tournament, "organizerId">) =>
  !!user && (t.organizerId === user.id || user.permissions.has("admin:tournaments"));

export async function tournamentOr404(idOrSlug: string, user?: AuthUser) {
  const [t] = await db
    .select()
    .from(tournaments)
    .where(and(isUuid(idOrSlug) ? eq(tournaments.id, idOrSlug) : eq(tournaments.slug, idOrSlug), isNull(tournaments.deletedAt)));
  // Drafts are invisible to everyone except the organizer and admins.
  if (!t || (t.status === "DRAFT" && !canManage(user, t))) throw AppError.notFound("Tournament");
  return t;
}

export async function participantUserIds(tournamentId: string) {
  const rows = await db
    .select({ userId: registrationMembers.userId })
    .from(registrationMembers)
    .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
    .where(
      and(
        eq(registrationMembers.tournamentId, tournamentId),
        eq(registrationMembers.active, true),
        eq(tournamentRegistrations.status, "APPROVED"),
      ),
    );
  return [...new Set(rows.map((r) => r.userId))];
}

const FORMAT_SIZE = { SOLO: 1, DUO: 2, SQUAD: 4 } as const;
const UID = z.string().trim().regex(/^\d{6,14}$/, "UID must be 6-14 digits");

const tournamentBase = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().max(3000).nullable().optional(),
  format: z.enum(["SOLO", "DUO", "SQUAD"]),
  maxParticipants: z.coerce.number().int().min(2).max(500),
  entryFeeBdt: z.coerce.number().int().min(0).max(100000).default(0),
  prizePoolBdt: z.coerce.number().int().min(0).max(10000000).default(0),
  prizeDescription: z.string().trim().max(1000).nullable().optional(),
  entryRequirements: z.string().trim().max(1500).nullable().optional(),
  rules: z.string().trim().max(6000).nullable().optional(),
  registrationDeadline: z.coerce.date(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional(),
  organizationId: z.string().uuid().nullable().optional(),
  scoring: scoringSchema.optional(),
});

const datesOk = (v: { registrationDeadline?: Date; startsAt?: Date; endsAt?: Date | null }) =>
  (!v.registrationDeadline || !v.startsAt || v.registrationDeadline <= v.startsAt) &&
  (!v.endsAt || !v.startsAt || v.endsAt > v.startsAt);
const dateMsg = { message: "Registration must close before the start, and the end must be after the start", path: ["registrationDeadline"] };

const createSchema = tournamentBase.refine(datesOk, dateMsg);
const updateSchema = tournamentBase.partial().refine(datesOk, dateMsg);

const regCount = sql<number>`(select count(*)::int from tournament_registrations r where r.tournament_id = ${tournaments.id} and r.status in ('PENDING','APPROVED'))`;
const approvedCount = sql<number>`(select count(*)::int from tournament_registrations r where r.tournament_id = ${tournaments.id} and r.status = 'APPROVED')`;

/* ------------------------------- list / create ------------------------------- */

tournamentsRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const format = typeof req.query.format === "string" ? req.query.format : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const mine = req.query.mine === "true" && !!req.user;

    const where = and(
      isNull(tournaments.deletedAt),
      mine ? eq(tournaments.organizerId, req.user!.id) : sql`${tournaments.status} <> 'DRAFT'`,
      q ? ilike(tournaments.title, `%${escapeLike(q)}%`) : undefined,
      ["SOLO", "DUO", "SQUAD"].includes(format) ? eq(tournaments.format, format as "SOLO") : undefined,
      status && ["DRAFT", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED", "CANCELLED"].includes(status)
        ? eq(tournaments.status, status as "LIVE")
        : undefined,
    );

    const rows = await db
      .select({
        id: tournaments.id,
        slug: tournaments.slug,
        title: tournaments.title,
        game: tournaments.game,
        format: tournaments.format,
        status: tournaments.status,
        maxParticipants: tournaments.maxParticipants,
        entryFeeBdt: tournaments.entryFeeBdt,
        prizePoolBdt: tournaments.prizePoolBdt,
        registrationDeadline: tournaments.registrationDeadline,
        startsAt: tournaments.startsAt,
        registered: regCount,
        approved: approvedCount,
        organizerName: userProfiles.displayName,
        organizationName: organizations.name,
        organizationVerified: sql<boolean>`coalesce(${organizations.verificationStatus} = 'VERIFIED', false)`,
      })
      .from(tournaments)
      .innerJoin(userProfiles, eq(userProfiles.userId, tournaments.organizerId))
      .leftJoin(organizations, eq(organizations.id, tournaments.organizationId))
      .where(where)
      .orderBy(
        sql`case ${tournaments.status} when 'LIVE' then 0 when 'REGISTRATION_OPEN' then 1 when 'REGISTRATION_CLOSED' then 2 when 'DRAFT' then 3 else 4 end`,
        mine ? desc(tournaments.createdAt) : asc(tournaments.startsAt),
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(tournaments).where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);

tournamentsRouter.post(
  "/",
  requirePermission("tournament:create"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(createSchema, req.body);
    if (body.organizationId) {
      const [org] = await db
        .select({ ownerId: organizations.ownerId })
        .from(organizations)
        .where(and(eq(organizations.id, body.organizationId), isNull(organizations.deletedAt)));
      if (!org || org.ownerId !== u.id) throw AppError.forbidden("You can only host tournaments under organizations you own");
    }
    const t = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(tournaments)
        .values({
          ...body,
          description: body.description ?? null,
          prizeDescription: body.prizeDescription ?? null,
          entryRequirements: body.entryRequirements ?? null,
          rules: body.rules ?? null,
          endsAt: body.endsAt ?? null,
          organizationId: body.organizationId ?? null,
          scoring: body.scoring ?? defaultScoring(),
          organizerId: u.id,
          slug: `${slugify(body.title)}-${randomSuffix()}`,
          status: "DRAFT",
        })
        .returning();
      await audit(tx, { action: "tournament.create", entityType: "tournament", entityId: row.id, after: row, req });
      return row;
    });
    created(res, t);
  }),
);

/** Registrations belonging to the signed-in player (as registrant or roster member). Defined before /:id. */
tournamentsRouter.get(
  "/me/registrations",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const rows = await db
      .selectDistinct({
        registrationId: tournamentRegistrations.id,
        status: tournamentRegistrations.status,
        decisionNote: tournamentRegistrations.decisionNote,
        displayName: tournamentRegistrations.displayName,
        slot: tournamentRegistrations.slot,
        tournament: {
          id: tournaments.id,
          slug: tournaments.slug,
          title: tournaments.title,
          status: tournaments.status,
          format: tournaments.format,
          startsAt: tournaments.startsAt,
        },
      })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .leftJoin(registrationMembers, eq(registrationMembers.registrationId, tournamentRegistrations.id))
      .where(
        sql`(${tournamentRegistrations.registeredById} = ${u.id} or (${registrationMembers.userId} = ${u.id} and ${registrationMembers.active} = true))`,
      )
      .orderBy(desc(tournaments.startsAt));
    ok(res, rows);
  }),
);

/* --------------------------------- details ---------------------------------- */

tournamentsRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const t = await tournamentOr404((req.params.id as string), req.user);
    const [info] = await db
      .select({
        organizerName: userProfiles.displayName,
        organizerUsername: users.username,
        organization: { id: organizations.id, slug: organizations.slug, name: organizations.name, verificationStatus: organizations.verificationStatus },
      })
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .leftJoin(organizations, eq(organizations.id, t.organizationId ?? sql`null`))
      .where(eq(users.id, t.organizerId));
    const [counts] = await db
      .select({ registered: sql<number>`count(*) filter (where status in ('PENDING','APPROVED'))::int`, approved: sql<number>`count(*) filter (where status = 'APPROVED')::int` })
      .from(tournamentRegistrations)
      .where(eq(tournamentRegistrations.tournamentId, t.id));
    const { organizerId: _o, ...pub } = t;
    ok(res, { ...pub, ...info, organization: info?.organization?.id ? info.organization : null, ...counts, canManage: canManage(req.user, t) });
  }),
);

tournamentsRouter.patch(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404((req.params.id as string), u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can edit this tournament");
    if (t.status === "COMPLETED" || t.status === "CANCELLED") throw AppError.conflict("Finished tournaments cannot be edited", "TOURNAMENT_CLOSED");
    const body = parse(updateSchema, req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");

    if (body.format && body.format !== t.format) {
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, t.id), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])));
      if (n > 0) throw AppError.conflict("The format cannot change once players have registered", "FORMAT_LOCKED");
    }
    if (body.maxParticipants !== undefined) {
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, t.id), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])));
      if (body.maxParticipants < n) throw AppError.conflict(`Already ${n} registrations; the limit cannot go lower`, "LIMIT_TOO_LOW");
    }
    if (body.scoring) {
      const [verified] = await db
        .select({ id: matchResults.id })
        .from(matchResults)
        .innerJoin(tournamentMatches, eq(tournamentMatches.id, matchResults.matchId))
        .where(and(eq(tournamentMatches.tournamentId, t.id), eq(matchResults.status, "VERIFIED")))
        .limit(1);
      if (verified) throw AppError.conflict("Scoring cannot change after results are verified", "SCORING_LOCKED");
    }
    if (body.organizationId) {
      const [org] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(eq(organizations.id, body.organizationId));
      if (!org || org.ownerId !== t.organizerId) throw AppError.forbidden("Invalid organization");
    }
    const merged = {
      registrationDeadline: body.registrationDeadline ?? t.registrationDeadline,
      startsAt: body.startsAt ?? t.startsAt,
      endsAt: body.endsAt === undefined ? t.endsAt : body.endsAt,
    };
    if (!datesOk(merged)) throw new AppError(400, "VALIDATION_ERROR", dateMsg.message, { registrationDeadline: [dateMsg.message] });

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(tournaments).set(body).where(eq(tournaments.id, t.id)).returning();
      await audit(tx, { action: "tournament.update", entityType: "tournament", entityId: t.id, before: t, after: row, req });
      return row;
    });
    ok(res, updated);
  }),
);

const TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["REGISTRATION_OPEN", "CANCELLED"],
  REGISTRATION_OPEN: ["REGISTRATION_CLOSED", "LIVE", "CANCELLED"],
  REGISTRATION_CLOSED: ["REGISTRATION_OPEN", "LIVE", "CANCELLED"],
  LIVE: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

tournamentsRouter.post(
  "/:id/status",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404((req.params.id as string), u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can change the tournament status");
    const { status } = parse(z.object({ status: z.enum(["REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED", "CANCELLED"]) }), req.body);
    if (!TRANSITIONS[t.status].includes(status)) {
      throw AppError.conflict(`Cannot move a tournament from ${t.status} to ${status}`, "INVALID_TRANSITION");
    }
    if (status === "REGISTRATION_OPEN" && t.registrationDeadline <= new Date()) {
      throw AppError.conflict("The registration deadline has passed; edit the deadline first", "DEADLINE_PASSED");
    }
    if (status === "LIVE") {
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, t.id), eq(tournamentRegistrations.status, "APPROVED")));
      if (n < 2) throw AppError.conflict("At least two approved registrations are needed to go live", "NOT_ENOUGH_PARTICIPANTS");
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(tournaments).set({ status }).where(eq(tournaments.id, t.id)).returning();
      await audit(tx, { action: `tournament.status.${status.toLowerCase()}`, entityType: "tournament", entityId: t.id, before: { status: t.status }, after: { status }, req });
      if (status !== "REGISTRATION_OPEN" && status !== "REGISTRATION_CLOSED") {
        const regs = await tx
          .select({ userId: registrationMembers.userId })
          .from(registrationMembers)
          .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
          .where(and(eq(registrationMembers.tournamentId, t.id), eq(registrationMembers.active, true), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])));
        const label = { LIVE: "is now live", COMPLETED: "has finished", CANCELLED: "was cancelled" }[status];
        await notify(tx, regs.map((r) => r.userId), { type: "tournament", title: `${t.title} ${label}`, link: `/tournaments/${t.slug}` });
      }
      return row;
    });
    ok(res, updated);
  }),
);

/* ------------------------------- registrations ------------------------------- */

const registerSchema = z.object({
  teamId: z.string().uuid().optional(),
  members: z
    .array(
      z.object({
        userId: z.string().uuid(),
        inGameUid: UID,
        inGameName: z.string().trim().min(1).max(60),
        isSubstitute: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(6),
});

tournamentsRouter.post(
  "/:id/registrations",
  requirePermission("tournament:register"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(registerSchema, req.body);
    const t = await tournamentOr404((req.params.id as string), u);
    const size = FORMAT_SIZE[t.format];

    const starters = body.members.filter((m) => !m.isSubstitute);
    const subs = body.members.filter((m) => m.isSubstitute);
    if (starters.length !== size) throw AppError.badRequest(`A ${t.format.toLowerCase()} registration needs exactly ${size} starting player${size > 1 ? "s" : ""}`);
    if (subs.length > (t.format === "SOLO" ? 0 : 1)) throw AppError.badRequest("At most one substitute is allowed (none for solo)");
    if (new Set(body.members.map((m) => m.userId)).size !== body.members.length) throw AppError.badRequest("A player is listed twice");
    if (new Set(body.members.map((m) => m.inGameUid)).size !== body.members.length) throw AppError.badRequest("An in-game UID is listed twice");

    let team: typeof teams.$inferSelect | undefined;
    let displayName: string;
    if (t.format === "SOLO") {
      if (body.teamId) throw AppError.badRequest("Solo tournaments do not take a team");
      if (body.members[0].userId !== u.id) throw AppError.forbidden("You can only register yourself in a solo tournament");
      const [p] = await db.select({ n: userProfiles.displayName }).from(userProfiles).where(eq(userProfiles.userId, u.id));
      displayName = p?.n ?? u.username;
    } else {
      if (!body.teamId) throw AppError.badRequest("Choose the team you are registering");
      [team] = await db.select().from(teams).where(and(eq(teams.id, body.teamId), isNull(teams.deletedAt)));
      if (!team) throw AppError.notFound("Team");
      if (team.captainId !== u.id) throw AppError.forbidden("Only the team captain can register the team");
      if (!starters.some((m) => m.userId === u.id)) throw AppError.badRequest("The captain must be one of the starting players");
      const roster = await db.select({ userId: teamMembers.userId }).from(teamMembers).where(eq(teamMembers.teamId, team.id));
      const rosterIds = new Set(roster.map((r) => r.userId));
      const outsider = body.members.find((m) => !rosterIds.has(m.userId));
      if (outsider) throw AppError.badRequest("Every listed player must be a member of the team", { userId: outsider.userId });
      displayName = team.name;
    }

    const reg = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from tournaments where id = ${t.id} for update`);
      const [fresh] = await tx.select().from(tournaments).where(eq(tournaments.id, t.id));
      if (fresh.status !== "REGISTRATION_OPEN") throw AppError.conflict("Registration is not open for this tournament", "REGISTRATION_CLOSED");
      if (fresh.registrationDeadline <= new Date()) throw AppError.conflict("The registration deadline has passed", "REGISTRATION_CLOSED");

      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, t.id), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])));
      if (n >= fresh.maxParticipants) throw AppError.conflict("This tournament is full", "TOURNAMENT_FULL");

      const clash = await tx
        .select({ userId: registrationMembers.userId, uid: registrationMembers.inGameUid })
        .from(registrationMembers)
        .where(
          and(
            eq(registrationMembers.tournamentId, t.id),
            eq(registrationMembers.active, true),
            sql`(${registrationMembers.userId} in (${sql.join(body.members.map((m) => sql`${m.userId}`), sql`, `)}) or ${registrationMembers.inGameUid} in (${sql.join(body.members.map((m) => sql`${m.inGameUid}`), sql`, `)}))`,
          ),
        );
      if (clash.length > 0) {
        const byUid = clash.some((c) => body.members.some((m) => m.inGameUid === c.uid && m.userId !== c.userId));
        throw AppError.conflict(
          byUid ? "One of the in-game UIDs is already registered in this tournament" : "A player in this roster is already registered in this tournament",
          "DUPLICATE_REGISTRATION",
        );
      }
      if (team) {
        const [dupTeam] = await tx
          .select({ id: tournamentRegistrations.id })
          .from(tournamentRegistrations)
          .where(and(eq(tournamentRegistrations.tournamentId, t.id), eq(tournamentRegistrations.teamId, team.id), inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"])));
        if (dupTeam) throw AppError.conflict("This team is already registered for the tournament", "DUPLICATE_REGISTRATION");
      }

      const [r] = await tx
        .insert(tournamentRegistrations)
        .values({ tournamentId: t.id, teamId: team?.id ?? null, registeredById: u.id, displayName })
        .returning();
      await tx.insert(registrationMembers).values(
        body.members.map((m) => ({
          registrationId: r.id,
          tournamentId: t.id,
          userId: m.userId,
          inGameUid: m.inGameUid,
          inGameName: m.inGameName,
          isCaptain: team ? m.userId === team.captainId : true,
          isSubstitute: m.isSubstitute,
        })),
      );
      await notify(tx, [t.organizerId], { type: "registration", title: `New registration: ${displayName}`, body: t.title, link: `/tournaments/${t.slug}/manage` });
      await notify(tx, body.members.map((m) => m.userId).filter((id) => id !== u.id), {
        type: "registration",
        title: `${displayName} was entered into ${t.title}`,
        link: `/tournaments/${t.slug}`,
      });
      await audit(tx, { action: "registration.create", entityType: "registration", entityId: r.id, after: { tournamentId: t.id, displayName }, req });
      return r;
    });
    created(res, reg);
  }),
);

async function membersByRegistration(registrationIds: string[]) {
  if (registrationIds.length === 0) return new Map<string, unknown[]>();
  const rows = await db
    .select({
      registrationId: registrationMembers.registrationId,
      userId: registrationMembers.userId,
      username: users.username,
      inGameUid: registrationMembers.inGameUid,
      inGameName: registrationMembers.inGameName,
      isCaptain: registrationMembers.isCaptain,
      isSubstitute: registrationMembers.isSubstitute,
    })
    .from(registrationMembers)
    .innerJoin(users, eq(users.id, registrationMembers.userId))
    .where(and(inArray(registrationMembers.registrationId, registrationIds), eq(registrationMembers.active, true)));
  const map = new Map<string, unknown[]>();
  for (const r of rows) {
    const { registrationId, ...rest } = r;
    map.set(registrationId, [...(map.get(registrationId) ?? []), rest]);
  }
  return map;
}

tournamentsRouter.get(
  "/:id/registrations",
  wrap(async (req, res) => {
    const t = await tournamentOr404((req.params.id as string), req.user);
    const manager = canManage(req.user, t);
    const rows = await db
      .select({
        id: tournamentRegistrations.id,
        displayName: tournamentRegistrations.displayName,
        status: tournamentRegistrations.status,
        decisionNote: tournamentRegistrations.decisionNote,
        slot: tournamentRegistrations.slot,
        teamId: tournamentRegistrations.teamId,
        teamTag: teams.tag,
        createdAt: tournamentRegistrations.createdAt,
      })
      .from(tournamentRegistrations)
      .leftJoin(teams, eq(teams.id, tournamentRegistrations.teamId))
      .where(and(eq(tournamentRegistrations.tournamentId, t.id), manager ? undefined : eq(tournamentRegistrations.status, "APPROVED")))
      .orderBy(asc(tournamentRegistrations.createdAt));
    if (!manager) {
      return ok(res, rows.map(({ decisionNote: _d, createdAt: _c, ...pub }) => pub));
    }
    const members = await membersByRegistration(rows.map((r) => r.id));
    ok(res, rows.map((r) => ({ ...r, members: members.get(r.id) ?? [] })));
  }),
);

tournamentsRouter.patch(
  "/:id/registrations/:rid",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404((req.params.id as string), u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can review registrations");
    if (t.status === "COMPLETED" || t.status === "CANCELLED") throw AppError.conflict("This tournament is finished", "TOURNAMENT_CLOSED");
    const { status, note } = parse(z.object({ status: z.enum(["APPROVED", "REJECTED"]), note: z.string().trim().max(500).optional() }), req.body);

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from tournaments where id = ${t.id} for update`);
      const [reg] = await tx
        .select()
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.id, (req.params.rid as string)), eq(tournamentRegistrations.tournamentId, t.id)));
      if (!reg) throw AppError.notFound("Registration");
      if (status === "APPROVED" && reg.status !== "PENDING") throw AppError.conflict("Only pending registrations can be approved", "INVALID_TRANSITION");
      if (status === "REJECTED" && !["PENDING", "APPROVED"].includes(reg.status)) throw AppError.conflict("This registration is already closed", "INVALID_TRANSITION");

      let slot: number | null = reg.slot;
      if (status === "APPROVED") {
        const [{ n, maxSlot }] = await tx
          .select({ n: sql<number>`count(*)::int`, maxSlot: sql<number>`coalesce(max(slot), 0)::int` })
          .from(tournamentRegistrations)
          .where(and(eq(tournamentRegistrations.tournamentId, t.id), eq(tournamentRegistrations.status, "APPROVED")));
        if (n >= t.maxParticipants) throw AppError.conflict("All slots are already filled", "TOURNAMENT_FULL");
        slot = maxSlot + 1;
      } else {
        slot = null;
        await tx.update(registrationMembers).set({ active: false }).where(eq(registrationMembers.registrationId, reg.id));
      }
      const [updated] = await tx
        .update(tournamentRegistrations)
        .set({ status, decisionNote: note ?? null, slot })
        .where(eq(tournamentRegistrations.id, reg.id))
        .returning();

      const roster = await tx.select({ userId: registrationMembers.userId }).from(registrationMembers).where(eq(registrationMembers.registrationId, reg.id));
      await notify(tx, [...roster.map((r) => r.userId), reg.registeredById], {
        type: "registration",
        title: `${reg.displayName}: registration ${status === "APPROVED" ? "approved" : "rejected"}`,
        body: note ?? t.title,
        link: `/tournaments/${t.slug}`,
      });
      await audit(tx, { action: `registration.${status.toLowerCase()}`, entityType: "registration", entityId: reg.id, before: reg, after: updated, req });
      return updated;
    });
    ok(res, result);
  }),
);

tournamentsRouter.delete(
  "/:id/registrations/:rid",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404((req.params.id as string), u);
    const manager = canManage(u, t);
    await db.transaction(async (tx) => {
      const [reg] = await tx
        .select()
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.id, (req.params.rid as string)), eq(tournamentRegistrations.tournamentId, t.id)));
      if (!reg) throw AppError.notFound("Registration");
      if (reg.registeredById !== u.id && !manager) throw AppError.forbidden("Only the registrant or the organizer can cancel this registration");
      if (!["PENDING", "APPROVED"].includes(reg.status)) throw AppError.conflict("This registration is already closed", "INVALID_TRANSITION");
      if (["COMPLETED", "CANCELLED"].includes(t.status) || (t.status === "LIVE" && !manager)) {
        throw AppError.conflict("Registrations can no longer be cancelled", "TOURNAMENT_LOCKED");
      }
      await tx.update(tournamentRegistrations).set({ status: "CANCELLED", slot: null }).where(eq(tournamentRegistrations.id, reg.id));
      await tx.update(registrationMembers).set({ active: false }).where(eq(registrationMembers.registrationId, reg.id));
      await notify(tx, [t.organizerId], { type: "registration", title: `Registration cancelled: ${reg.displayName}`, body: t.title, link: `/tournaments/${t.slug}/manage` });
      await audit(tx, { action: "registration.cancel", entityType: "registration", entityId: reg.id, before: reg, req });
    });
    res.status(204).end();
  }),
);

/* -------------------------------- standings --------------------------------- */

tournamentsRouter.get(
  "/:id/standings",
  wrap(async (req, res) => {
    const t = await tournamentOr404((req.params.id as string), req.user);
    const standings = await computeStandings(db, t.id, t.scoring);
    const [{ verifiedMatches }] = await db
      .select({ verifiedMatches: sql<number>`count(distinct ${matchResults.matchId})::int` })
      .from(matchResults)
      .innerJoin(tournamentMatches, eq(tournamentMatches.id, matchResults.matchId))
      .where(and(eq(tournamentMatches.tournamentId, t.id), eq(matchResults.status, "VERIFIED")));
    ok(res, {
      tournament: { id: t.id, slug: t.slug, title: t.title, status: t.status, format: t.format, prizePoolBdt: t.prizePoolBdt },
      scoring: t.scoring,
      verifiedMatches,
      standings,
    });
  }),
);
