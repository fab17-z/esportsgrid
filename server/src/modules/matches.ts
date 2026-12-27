import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  matchResults,
  registrationMembers,
  tournamentMatches,
  tournamentRegistrations,
  tournaments,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission, type AuthUser } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { computeScore } from "../services/scoring.js";
import { persistLeaderboard } from "../services/standings.js";
import { canManage, participantUserIds, tournamentOr404, tournamentsRouter } from "./tournaments.js";

export const matchesRouter = Router();

const matchSchema = z.object({
  stage: z.enum(["GROUP", "QUALIFIER", "FINAL"]).default("GROUP"),
  mapName: z.string().trim().min(2).max(40).default("Bermuda"),
  scheduledAt: z.coerce.date(),
  roomId: z.string().trim().max(40).nullable().optional(),
  roomPassword: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

async function isApprovedParticipant(userId: string | undefined, tournamentId: string) {
  if (!userId) return false;
  const [row] = await db
    .select({ id: registrationMembers.id })
    .from(registrationMembers)
    .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
    .where(
      and(
        eq(registrationMembers.tournamentId, tournamentId),
        eq(registrationMembers.userId, userId),
        eq(registrationMembers.active, true),
        eq(tournamentRegistrations.status, "APPROVED"),
      ),
    )
    .limit(1);
  return !!row;
}

type MatchRow = typeof tournamentMatches.$inferSelect;
/** Room credentials are only revealed to the organizer/admin and to approved participants. */
function shapeMatch(m: MatchRow, canSeeRoom: boolean) {
  const { roomId, roomPassword, ...rest } = m;
  return { ...rest, roomRestricted: !canSeeRoom, room: canSeeRoom ? { roomId, roomPassword } : null };
}

/* ---------------------------- under /tournaments/:id ---------------------------- */

tournamentsRouter.get(
  "/:id/matches",
  wrap(async (req, res) => {
    const t = await tournamentOr404((req.params.id as string), req.user);
    const canSeeRoom = canManage(req.user, t) || (await isApprovedParticipant(req.user?.id, t.id));
    const rows = await db.select().from(tournamentMatches).where(eq(tournamentMatches.tournamentId, t.id)).orderBy(asc(tournamentMatches.matchNumber));
    ok(res, rows.map((m) => shapeMatch(m, canSeeRoom)));
  }),
);

tournamentsRouter.post(
  "/:id/matches",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const t = await tournamentOr404((req.params.id as string), u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can schedule matches");
    if (["COMPLETED", "CANCELLED"].includes(t.status)) throw AppError.conflict("This tournament is finished", "TOURNAMENT_CLOSED");
    const body = parse(matchSchema, req.body);

    const match = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from tournaments where id = ${t.id} for update`);
      const [{ next }] = await tx
        .select({ next: sql<number>`coalesce(max(match_number), 0)::int + 1` })
        .from(tournamentMatches)
        .where(eq(tournamentMatches.tournamentId, t.id));
      const [m] = await tx
        .insert(tournamentMatches)
        .values({ ...body, roomId: body.roomId ?? null, roomPassword: body.roomPassword ?? null, notes: body.notes ?? null, tournamentId: t.id, matchNumber: next })
        .returning();
      await notify(tx, await participantUserIds(t.id), { type: "match", title: `Match #${m.matchNumber} scheduled`, body: t.title, link: `/tournaments/${t.slug}` });
      await audit(tx, { action: "match.create", entityType: "match", entityId: m.id, after: { ...m, roomPassword: m.roomPassword ? "***" : null }, req });
      return m;
    });
    created(res, shapeMatch(match, true));
  }),
);

/* -------------------------------- /matches/:id --------------------------------- */

async function matchOr404(id: string) {
  const [m] = await db.select().from(tournamentMatches).where(eq(tournamentMatches.id, id));
  if (!m) throw AppError.notFound("Match");
  return m;
}

matchesRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const m = await matchOr404((req.params.id as string));
    const t = await tournamentOr404(m.tournamentId, req.user);
    const manager = canManage(req.user, t);
    const canSeeRoom = manager || (await isApprovedParticipant(req.user?.id, t.id));
    const results = await db
      .select({
        registrationId: matchResults.registrationId,
        displayName: tournamentRegistrations.displayName,
        placement: matchResults.placement,
        kills: matchResults.kills,
        placementPoints: matchResults.placementPoints,
        killPoints: matchResults.killPoints,
        bonusPoints: matchResults.bonusPoints,
        totalPoints: matchResults.totalPoints,
        isBooyah: matchResults.isBooyah,
        status: matchResults.status,
      })
      .from(matchResults)
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, matchResults.registrationId))
      .where(and(eq(matchResults.matchId, m.id), manager ? undefined : eq(matchResults.status, "VERIFIED")))
      .orderBy(asc(matchResults.placement));
    ok(res, { ...shapeMatch(m, canSeeRoom), tournament: { id: t.id, slug: t.slug, title: t.title, status: t.status }, results, canManage: manager });
  }),
);

matchesRouter.patch(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const m = await matchOr404((req.params.id as string));
    const t = await tournamentOr404(m.tournamentId, u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can edit matches");
    const body = parse(matchSchema.partial().extend({ status: z.enum(["SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"]).optional() }), req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");

    const roomChanged = (body.roomId !== undefined && body.roomId !== m.roomId) || (body.roomPassword !== undefined && body.roomPassword !== m.roomPassword);
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(tournamentMatches).set(body).where(eq(tournamentMatches.id, m.id)).returning();
      if (roomChanged && row.roomId) {
        await notify(tx, await participantUserIds(t.id), { type: "match", title: `Room details published for match #${row.matchNumber}`, body: t.title, link: `/tournaments/${t.slug}` });
      }
      const redact = (x: MatchRow) => ({ ...x, roomPassword: x.roomPassword ? "***" : null });
      await audit(tx, { action: "match.update", entityType: "match", entityId: m.id, before: redact(m), after: redact(row), req });
      return row;
    });
    ok(res, shapeMatch(updated, true));
  }),
);

const resultsSchema = z.object({
  results: z
    .array(
      z.object({
        registrationId: z.string().uuid(),
        placement: z.coerce.number().int().min(1).max(500),
        kills: z.coerce.number().int().min(0).max(99),
      }),
    )
    .min(1)
    .max(500),
});

matchesRouter.put(
  "/:id/results",
  requirePermission("result:submit"),
  wrap(async (req, res) => {
    const u = me(req) as AuthUser;
    const m = await matchOr404((req.params.id as string));
    const t = await tournamentOr404(m.tournamentId, u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can submit results");
    if (t.status !== "LIVE") throw AppError.conflict("Results can only be entered while the tournament is live", "TOURNAMENT_NOT_LIVE");
    if (m.status === "CANCELLED") throw AppError.conflict("This match was cancelled", "MATCH_CANCELLED");
    const { results } = parse(resultsSchema, req.body);

    const ids = results.map((r) => r.registrationId);
    if (new Set(ids).size !== ids.length) throw AppError.badRequest("A team appears twice in the results");
    const placements = results.map((r) => r.placement);
    if (new Set(placements).size !== placements.length) throw AppError.badRequest("Two teams cannot share the same placement");

    const approved = await db
      .select({ id: tournamentRegistrations.id })
      .from(tournamentRegistrations)
      .where(and(eq(tournamentRegistrations.tournamentId, t.id), eq(tournamentRegistrations.status, "APPROVED")));
    const approvedIds = new Set(approved.map((a) => a.id));
    if (ids.some((id) => !approvedIds.has(id))) throw AppError.badRequest("Results include a registration that is not approved for this tournament");
    if (placements.some((p) => p > approvedIds.size)) throw AppError.badRequest(`Placement cannot exceed the number of participants (${approvedIds.size})`);

    const saved = await db.transaction(async (tx) => {
      const before = await tx.select().from(matchResults).where(eq(matchResults.matchId, m.id));
      await tx.delete(matchResults).where(eq(matchResults.matchId, m.id));
      const rows = await tx
        .insert(matchResults)
        .values(results.map((r) => ({ ...r, ...computeScore(t.scoring, r.placement, r.kills), matchId: m.id, status: "SUBMITTED" as const, submittedById: u.id })))
        .returning();
      await audit(tx, {
        action: before.length ? "result.edit" : "result.submit",
        entityType: "match",
        entityId: m.id,
        before: before.map(({ registrationId, placement, kills, totalPoints, status }) => ({ registrationId, placement, kills, totalPoints, status })),
        after: rows.map(({ registrationId, placement, kills, totalPoints, status }) => ({ registrationId, placement, kills, totalPoints, status })),
        req,
      });
      // Editing verified results invalidates published standings until they are verified again.
      if (before.some((b) => b.status === "VERIFIED")) await persistLeaderboard(tx, t.id, t.scoring);
      return rows;
    });
    ok(res, saved);
  }),
);

matchesRouter.post(
  "/:id/results/verify",
  requirePermission("result:verify"),
  wrap(async (req, res) => {
    const u = me(req);
    const m = await matchOr404((req.params.id as string));
    const t = await tournamentOr404(m.tournamentId, u);
    if (!canManage(u, t)) throw AppError.forbidden("Only the organizer can verify results");

    const verified = await db.transaction(async (tx) => {
      const pending = await tx
        .select({ id: matchResults.id })
        .from(matchResults)
        .where(and(eq(matchResults.matchId, m.id), eq(matchResults.status, "SUBMITTED")));
      if (pending.length === 0) throw AppError.conflict("There are no submitted results to verify", "NOTHING_TO_VERIFY");
      await tx
        .update(matchResults)
        .set({ status: "VERIFIED", verifiedById: u.id, verifiedAt: sql`now()` })
        .where(inArray(matchResults.id, pending.map((p) => p.id)));
      await tx.update(tournamentMatches).set({ status: "COMPLETED" }).where(eq(tournamentMatches.id, m.id));
      const standings = await persistLeaderboard(tx, t.id, t.scoring);
      await notify(tx, await participantUserIds(t.id), { type: "result", title: `Match #${m.matchNumber} results are verified`, body: t.title, link: `/tournaments/${t.slug}` });
      await audit(tx, { action: "result.verify", entityType: "match", entityId: m.id, after: { count: pending.length, verifiedBy: u.id }, req });
      return standings;
    });
    ok(res, { verified: true, standings: verified });
  }),
);
