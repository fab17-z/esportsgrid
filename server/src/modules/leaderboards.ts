import { and, desc, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client.js";
import { matchResults, teams, tournamentMatches, tournamentRegistrations, tournaments } from "../db/schema.js";
import { ok, wrap } from "../lib/http.js";

export const leaderboardsRouter = Router();

/**
 * Team ranking across tournaments. Methodology (shown in the UI): sum of VERIFIED match points
 * from non-draft, non-cancelled tournaments; ties broken by booyahs, then kills.
 */
leaderboardsRouter.get(
  "/teams",
  wrap(async (_req, res) => {
    const rows = await db
      .select({
        teamId: teams.id,
        name: teams.name,
        tag: teams.tag,
        tournaments: sql<number>`count(distinct ${tournaments.id})::int`,
        matches: sql<number>`count(*)::int`,
        totalPoints: sql<number>`sum(${matchResults.totalPoints})::int`,
        totalKills: sql<number>`sum(${matchResults.kills})::int`,
        booyahs: sql<number>`count(*) filter (where ${matchResults.isBooyah})::int`,
      })
      .from(matchResults)
      .innerJoin(tournamentMatches, eq(tournamentMatches.id, matchResults.matchId))
      .innerJoin(tournaments, eq(tournaments.id, tournamentMatches.tournamentId))
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, matchResults.registrationId))
      .innerJoin(teams, eq(teams.id, tournamentRegistrations.teamId))
      .where(and(eq(matchResults.status, "VERIFIED"), sql`${tournaments.status} not in ('DRAFT','CANCELLED')`, sql`${teams.deletedAt} is null`))
      .groupBy(teams.id, teams.name, teams.tag)
      .orderBy(desc(sql`sum(${matchResults.totalPoints})`), desc(sql`count(*) filter (where ${matchResults.isBooyah})`), desc(sql`sum(${matchResults.kills})`))
      .limit(50);
    ok(res, rows.map((r, i) => ({ rank: i + 1, ...r })));
  }),
);
