import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { playerAchievements, playerAvailability, teamMembers, userProfiles, users } from "../db/schema.js";

export type Candidate = { userId: string; username: string; displayName: string; preferredRole: string | null; esportsId: string; verified: boolean; score: number; reasons: string[] };

/**
 * Ranks public players for a recruitment post using verified data only. Every point is explained in `reasons`.
 * Role match 30, verified identity 10, tournaments played (6 each, max 5) 30, verified achievements (5 each, max 2) 10,
 * average verified placement bonus up to 10, availability at the event time 10 (max 100).
 */
export async function recommendPlayers(post: { roleWanted: string | null; eventAt: Date | null; teamId: string | null }, limit = 15): Promise<Candidate[]> {
  const rows = await db
    .select({ userId: users.id, username: users.username, displayName: userProfiles.displayName, role: userProfiles.preferredRole, esportsId: users.esportsId, verified: userProfiles.verificationStatus })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(eq(users.status, "ACTIVE"), eq(userProfiles.isPublic, true), eq(userProfiles.lookingForTeam, true)))
    .limit(200);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.userId);
  const list = sql.join(ids.map((i) => sql`${i}`), sql`, `);

  const stats = new Map<string, { tournaments: number; avgPlacement: number; matches: number }>();
  const sr = await db.execute(sql`
    select rm.user_id as "userId", count(distinct m.tournament_id)::int as tournaments, count(distinct mr.match_id)::int as matches, coalesce(avg(mr.placement), 0)::float as "avgPlacement"
    from registration_members rm
    join tournament_registrations reg on reg.id = rm.registration_id and reg.status = 'APPROVED'
    join match_results mr on mr.registration_id = reg.id and mr.status = 'VERIFIED'
    join tournament_matches m on m.id = mr.match_id
    where rm.user_id in (${list}) group by rm.user_id`);
  for (const r of sr.rows as Array<{ userId: string; tournaments: number; matches: number; avgPlacement: number }>) stats.set(r.userId, r);

  const ach = new Map<string, number>();
  const ar = await db.select({ userId: playerAchievements.userId, n: sql<number>`count(*)::int` }).from(playerAchievements).where(and(inArray(playerAchievements.userId, ids), eq(playerAchievements.status, "APPROVED"))).groupBy(playerAchievements.userId);
  for (const a of ar) ach.set(a.userId, a.n);

  const free = new Set<string>();
  if (post.eventAt) {
    const av = await db
      .select({ userId: playerAvailability.userId })
      .from(playerAvailability)
      .where(and(inArray(playerAvailability.userId, ids), eq(playerAvailability.status, "AVAILABLE"), sql`${playerAvailability.startsAt} <= ${post.eventAt}`, sql`${playerAvailability.endsAt} >= ${post.eventAt}`));
    for (const a of av) free.add(a.userId);
  }

  const onTeam = new Set<string>();
  if (post.teamId) for (const m of await db.select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, post.teamId), isNull(teamMembers.leftAt)))) onTeam.add(m.userId);

  return rows
    .filter((r) => !onTeam.has(r.userId))
    .map((r) => {
      const reasons: string[] = [];
      let score = 0;
      if (post.roleWanted && r.role?.toLowerCase() === post.roleWanted.toLowerCase()) { score += 30; reasons.push(`Plays ${r.role} (+30)`); }
      if (r.verified === "VERIFIED") { score += 10; reasons.push("Verified identity (+10)"); }
      const s = stats.get(r.userId);
      if (s) {
        const t = Math.min(s.tournaments, 5) * 6;
        if (t) { score += t; reasons.push(`${s.tournaments} verified tournament(s) (+${t})`); }
        const placeBonus = s.avgPlacement > 0 ? Math.max(0, Math.round(10 - (s.avgPlacement - 1) * 1.5)) : 0;
        if (placeBonus > 0) { score += placeBonus; reasons.push(`Average verified placement ${s.avgPlacement.toFixed(1)} (+${placeBonus})`); }
      }
      const a = Math.min(ach.get(r.userId) ?? 0, 2) * 5;
      if (a) { score += a; reasons.push(`Verified achievements (+${a})`); }
      if (free.has(r.userId)) { score += 10; reasons.push("Available at the event time (+10)"); }
      return { userId: r.userId, username: r.username, displayName: r.displayName, preferredRole: r.role, esportsId: r.esportsId, verified: r.verified === "VERIFIED", score: Math.min(score, 100), reasons };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}
