import { and, eq } from "drizzle-orm";
import type { Executor } from "../db/client.js";
import {
  leaderboardEntries,
  matchResults,
  teams,
  tournamentMatches,
  tournamentRegistrations,
  type ScoringConfig,
} from "../db/schema.js";

export type StandingRow = {
  rank: number;
  registrationId: string;
  displayName: string;
  teamId: string | null;
  teamTag: string | null;
  matchesPlayed: number;
  totalPoints: number;
  totalKills: number;
  booyahs: number;
  bestPlacement: number | null;
  lastMatchPoints: number;
};

type Acc = Omit<StandingRow, "rank"> & { lastMatchNumber: number };

/** Standings are derived only from VERIFIED results of APPROVED registrations. */
export async function computeStandings(exec: Executor, tournamentId: string, cfg: ScoringConfig): Promise<StandingRow[]> {
  const regs = await exec
    .select({
      id: tournamentRegistrations.id,
      displayName: tournamentRegistrations.displayName,
      teamId: tournamentRegistrations.teamId,
      teamTag: teams.tag,
    })
    .from(tournamentRegistrations)
    .leftJoin(teams, eq(teams.id, tournamentRegistrations.teamId))
    .where(and(eq(tournamentRegistrations.tournamentId, tournamentId), eq(tournamentRegistrations.status, "APPROVED")));

  const results = await exec
    .select({
      registrationId: matchResults.registrationId,
      placement: matchResults.placement,
      kills: matchResults.kills,
      totalPoints: matchResults.totalPoints,
      isBooyah: matchResults.isBooyah,
      matchNumber: tournamentMatches.matchNumber,
    })
    .from(matchResults)
    .innerJoin(tournamentMatches, eq(tournamentMatches.id, matchResults.matchId))
    .where(and(eq(tournamentMatches.tournamentId, tournamentId), eq(matchResults.status, "VERIFIED")));

  const acc = new Map<string, Acc>();
  for (const r of regs) {
    acc.set(r.id, {
      registrationId: r.id,
      displayName: r.displayName,
      teamId: r.teamId,
      teamTag: r.teamTag ?? null,
      matchesPlayed: 0,
      totalPoints: 0,
      totalKills: 0,
      booyahs: 0,
      bestPlacement: null,
      lastMatchPoints: 0,
      lastMatchNumber: -1,
    });
  }
  for (const r of results) {
    const a = acc.get(r.registrationId);
    if (!a) continue;
    a.matchesPlayed += 1;
    a.totalPoints += r.totalPoints;
    a.totalKills += r.kills;
    if (r.isBooyah) a.booyahs += 1;
    a.bestPlacement = a.bestPlacement === null ? r.placement : Math.min(a.bestPlacement, r.placement);
    if (r.matchNumber > a.lastMatchNumber) {
      a.lastMatchNumber = r.matchNumber;
      a.lastMatchPoints = r.totalPoints;
    }
  }

  const compare = (x: Acc, y: Acc) => {
    if (y.totalPoints !== x.totalPoints) return y.totalPoints - x.totalPoints;
    for (const tb of cfg.tieBreakers) {
      let d = 0;
      if (tb === "booyahs") d = y.booyahs - x.booyahs;
      if (tb === "kills") d = y.totalKills - x.totalKills;
      if (tb === "lastMatchPoints") d = y.lastMatchPoints - x.lastMatchPoints;
      if (tb === "bestPlacement") d = (x.bestPlacement ?? 999) - (y.bestPlacement ?? 999);
      if (d !== 0) return d;
    }
    return 0;
  };

  const sorted = [...acc.values()].sort((x, y) => compare(x, y) || x.displayName.localeCompare(y.displayName));
  const rows: StandingRow[] = [];
  sorted.forEach((a, i) => {
    const prev = sorted[i - 1];
    const rank = prev && compare(prev, a) === 0 ? rows[i - 1].rank : i + 1;
    const { lastMatchNumber: _n, ...rest } = a;
    rows.push({ rank, ...rest });
  });
  return rows;
}

/** Persists the computed standings so they can be queried cheaply (called whenever results are verified). */
export async function persistLeaderboard(exec: Executor, tournamentId: string, cfg: ScoringConfig) {
  const rows = await computeStandings(exec, tournamentId, cfg);
  await exec.delete(leaderboardEntries).where(eq(leaderboardEntries.tournamentId, tournamentId));
  if (rows.length === 0) return rows;
  await exec.insert(leaderboardEntries).values(
    rows.map((r) => ({
      tournamentId,
      registrationId: r.registrationId,
      rank: r.rank,
      matchesPlayed: r.matchesPlayed,
      totalPoints: r.totalPoints,
      totalKills: r.totalKills,
      booyahs: r.booyahs,
      bestPlacement: r.bestPlacement,
    })),
  );
  return rows;
}
