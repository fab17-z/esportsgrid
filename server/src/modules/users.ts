import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  gameAccounts,
  teamMembers,
  teams,
  tournamentRegistrations,
  tournaments,
  registrationMembers,
  userProfiles,
  users,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { loadSession } from "./auth.js";

export const usersRouter = Router();
export const playersRouter = Router();

const profileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(80),
    bio: z.string().trim().max(500).nullable(),
    country: z.string().trim().length(2).toUpperCase(),
    city: z.string().trim().max(80).nullable(),
    preferredRole: z.string().trim().max(40).nullable(),
    language: z.enum(["en", "bn"]),
    isPublic: z.boolean(),
    lookingForTeam: z.boolean(),
    showStats: z.boolean(),
    showAchievements: z.boolean(),
    showTeamHistory: z.boolean(),
    showTrust: z.boolean(),
    avatarUrl: z.string().url().max(500).nullable(),
  })
  .partial();

usersRouter.patch(
  "/me/profile",
  requirePermission("profile:edit"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(profileSchema, req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");
    await db.update(userProfiles).set(body).where(eq(userProfiles.userId, u.id));
    await audit(db, { action: "profile.update", entityType: "user", entityId: u.id, after: body, req });
    ok(res, await loadSession(u.id));
  }),
);

const gameAccountSchema = z.object({
  inGameUid: z.string().trim().regex(/^\d{6,14}$/, "UID must be 6-14 digits"),
  inGameName: z.string().trim().min(1).max(60),
  server: z.string().trim().max(40).default("Bangladesh"),
});

usersRouter.get(
  "/me/game-accounts",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await db
      .select()
      .from(gameAccounts)
      .where(and(eq(gameAccounts.userId, me(req).id), isNull(gameAccounts.deletedAt)))
      .orderBy(desc(gameAccounts.isPrimary), gameAccounts.createdAt);
    ok(res, rows);
  }),
);

usersRouter.post(
  "/me/game-accounts",
  requirePermission("profile:edit"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(gameAccountSchema, req.body);
    const [existing] = await db
      .select({ id: gameAccounts.id })
      .from(gameAccounts)
      .where(and(eq(gameAccounts.userId, u.id), isNull(gameAccounts.deletedAt)));
    const [row] = await db
      .insert(gameAccounts)
      .values({ ...body, userId: u.id, game: "FREE_FIRE", isPrimary: !existing })
      .returning();
    created(res, row);
  }),
);

usersRouter.delete(
  "/me/game-accounts/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const [row] = await db
      .update(gameAccounts)
      .set({ deletedAt: sql`now()`, isPrimary: false })
      .where(and(eq(gameAccounts.id, (req.params.id as string)), eq(gameAccounts.userId, u.id), isNull(gameAccounts.deletedAt)))
      .returning({ id: gameAccounts.id });
    if (!row) throw AppError.notFound("Game account");
    res.status(204).end();
  }),
);

/* ------------------------------ public players ------------------------------ */

playersRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const where = and(
      eq(userProfiles.isPublic, true),
      eq(users.status, "ACTIVE"),
      q ? or(ilike(users.username, `%${escapeLike(q)}%`), ilike(userProfiles.displayName, `%${escapeLike(q)}%`)) : undefined,
      typeof req.query.role === "string" && req.query.role ? eq(userProfiles.preferredRole, req.query.role) : undefined,
      typeof req.query.city === "string" && req.query.city ? ilike(userProfiles.city, `%${escapeLike(req.query.city.trim())}%`) : undefined,
      req.query.verified === "true" ? eq(userProfiles.verificationStatus, "VERIFIED") : undefined,
      req.query.lookingForTeam === "true" ? eq(userProfiles.lookingForTeam, true) : undefined,
    );
    const rows = await db
      .select({
        username: users.username,
        displayName: userProfiles.displayName,
        city: userProfiles.city,
        country: userProfiles.country,
        preferredRole: userProfiles.preferredRole,
        avatarUrl: userProfiles.avatarUrl,
        verificationStatus: userProfiles.verificationStatus,
        lookingForTeam: userProfiles.lookingForTeam,
        esportsId: users.esportsId,
      })
      .from(userProfiles)
      .innerJoin(users, eq(users.id, userProfiles.userId))
      .where(where)
      .orderBy(userProfiles.displayName)
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(userProfiles)
      .innerJoin(users, eq(users.id, userProfiles.userId))
      .where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);

playersRouter.get(
  "/:username",
  wrap(async (req, res) => {
    const [p] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        bio: userProfiles.bio,
        city: userProfiles.city,
        country: userProfiles.country,
        preferredRole: userProfiles.preferredRole,
        avatarUrl: userProfiles.avatarUrl,
        verificationStatus: userProfiles.verificationStatus,
        isPublic: userProfiles.isPublic,
        memberSince: users.createdAt,
      })
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(eq(users.username, (req.params.username as string).toLowerCase()), eq(users.status, "ACTIVE")));
    // Private profiles are indistinguishable from missing ones for other viewers.
    if (!p || (!p.isPublic && req.user?.id !== p.id)) throw AppError.notFound("Player");

    const games = await db
      .select({ game: gameAccounts.game, inGameName: gameAccounts.inGameName, server: gameAccounts.server, isPrimary: gameAccounts.isPrimary })
      .from(gameAccounts)
      .where(and(eq(gameAccounts.userId, p.id), isNull(gameAccounts.deletedAt)));
    const playerTeams = await db
      .select({ id: teams.id, name: teams.name, tag: teams.tag, role: teamMembers.role })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.userId, p.id), isNull(teams.deletedAt)));
    const history = await db
      .select({ id: tournaments.id, slug: tournaments.slug, title: tournaments.title, status: tournaments.status, startsAt: tournaments.startsAt })
      .from(registrationMembers)
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
      .innerJoin(tournaments, eq(tournaments.id, registrationMembers.tournamentId))
      .where(and(eq(registrationMembers.userId, p.id), eq(registrationMembers.active, true), eq(tournamentRegistrations.status, "APPROVED")))
      .orderBy(desc(tournaments.startsAt))
      .limit(20);

    const { id: _id, isPublic: _pub, ...profile } = p;
    ok(res, { ...profile, gameAccounts: games, teams: playerTeams, tournaments: history });
  }),
);
