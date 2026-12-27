import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import {
  gameAccounts,
  organizations,
  playerAchievements,
  playerTrustRecords,
  riskWarnings,
  teamMembers,
  teams,
  userProfiles,
  users,
} from "../db/schema.js";

export async function activeWarnings(target: { userId?: string; organizationId?: string }) {
  const where = target.userId ? eq(riskWarnings.targetUserId, target.userId) : eq(riskWarnings.targetOrganizationId, target.organizationId!);
  return db.select({ id: riskWarnings.id, message: riskWarnings.message, createdAt: riskWarnings.createdAt }).from(riskWarnings).where(and(where, eq(riskWarnings.active, true))).orderBy(desc(riskWarnings.createdAt));
}

export const maskUid = (uid: string) => `${"•".repeat(Math.max(0, uid.length - 4))}${uid.slice(-4)}`;

/** Career statistics from VERIFIED results only. Squad/duo totals are credited to every rostered player. */
export async function playerStats(userId: string) {
  const r = await db.execute(sql`
    select
      count(distinct mr.match_id)::int as matches,
      coalesce(sum(mr.kills), 0)::int as kills,
      count(*) filter (where mr.is_booyah)::int as booyahs,
      coalesce(round(avg(mr.placement)::numeric, 1), 0)::float as "avgPlacement",
      coalesce(sum(mr.total_points), 0)::int as points,
      count(distinct m.tournament_id)::int as tournaments
    from registration_members rm
    join tournament_registrations reg on reg.id = rm.registration_id and reg.status = 'APPROVED'
    join match_results mr on mr.registration_id = reg.id and mr.status = 'VERIFIED'
    join tournament_matches m on m.id = mr.match_id
    where rm.user_id = ${userId}`);
  return r.rows[0] as { matches: number; kills: number; booyahs: number; avgPlacement: number; points: number; tournaments: number };
}

export async function tournamentHistory(userId: string, limit = 10) {
  const r = await db.execute(sql`
    select t.title, t.slug, t.status, le.rank, le.total_points as "totalPoints", reg.display_name as "entryName"
    from registration_members rm
    join tournament_registrations reg on reg.id = rm.registration_id and reg.status = 'APPROVED'
    join tournaments t on t.id = reg.tournament_id
    left join leaderboard_entries le on le.registration_id = reg.id
    where rm.user_id = ${userId}
    order by t.starts_at desc
    limit ${limit}`);
  return r.rows as Array<{ title: string; slug: string; status: string; rank: number | null; totalPoints: number | null; entryName: string }>;
}

export async function reliability(userId: string) {
  const r = await db.execute(sql`
    select
      count(*) filter (where played)::int as completed,
      count(*) filter (where not played)::int as "noShows"
    from (
      select exists(select 1 from match_results mr where mr.registration_id = reg.id and mr.status = 'VERIFIED') as played
      from registration_members rm
      join tournament_registrations reg on reg.id = rm.registration_id and reg.status = 'APPROVED'
      join tournaments t on t.id = reg.tournament_id and t.status = 'COMPLETED'
      where rm.user_id = ${userId} and rm.active
    ) x`);
  return r.rows[0] as { completed: number; noShows: number };
}

export type TrustItem = { key: string; label: string; points: number; max: number; detail: string };

/**
 * Transparent trust score (0-100). Only PUBLIC records affect it, so private disciplinary notes
 * never change what other people can see. The breakdown is returned with the score.
 */
export async function trustPassport(userId: string, opts: { viewerIsSelf: boolean; viewerIsStaff: boolean }) {
  const [u] = await db
    .select({ createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt, verification: userProfiles.verificationStatus })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId));
  const [{ uids }] = await db
    .select({ uids: sql<number>`count(*)::int` })
    .from(gameAccounts)
    .where(and(eq(gameAccounts.userId, userId), isNull(gameAccounts.deletedAt)));
  const rel = await reliability(userId);
  const [{ verified }] = await db
    .select({ verified: sql<number>`count(*)::int` })
    .from(playerAchievements)
    .where(and(eq(playerAchievements.userId, userId), eq(playerAchievements.status, "APPROVED")));

  const records = await db
    .select({
      id: playerTrustRecords.id,
      kind: playerTrustRecords.kind,
      title: playerTrustRecords.title,
      body: playerTrustRecords.body,
      visibility: playerTrustRecords.visibility,
      createdAt: playerTrustRecords.createdAt,
      organizationName: organizations.name,
    })
    .from(playerTrustRecords)
    .leftJoin(organizations, eq(organizations.id, playerTrustRecords.organizationId))
    .where(and(eq(playerTrustRecords.userId, userId), isNull(playerTrustRecords.revokedAt)))
    .orderBy(desc(playerTrustRecords.createdAt));

  const canSeePrivate = opts.viewerIsSelf || opts.viewerIsStaff;
  const visible = records.filter((r) => r.visibility === "PUBLIC" || canSeePrivate);
  const endorsements = records.filter((r) => r.kind === "ENDORSEMENT" && r.visibility === "PUBLIC").length;
  const publicBlemishes = records.filter((r) => r.kind !== "ENDORSEMENT" && r.visibility === "PUBLIC").length;

  const played = rel.completed + rel.noShows;
  const relRate = played > 0 ? rel.completed / played : null;
  const items: TrustItem[] = [
    { key: "identity", label: "Verified identity", max: 25, points: u?.verification === "VERIFIED" ? 25 : 0, detail: u?.verification === "VERIFIED" ? "Verified by the platform" : "Not verified yet" },
    { key: "uid", label: "Linked game account", max: 10, points: uids > 0 ? 10 : 0, detail: `${uids} linked` },
    { key: "tournaments", label: "Completed tournaments", max: 25, points: Math.min(rel.completed, 5) * 5, detail: `${rel.completed} completed (5 points each, max 5)` },
    { key: "reliability", label: "Participation reliability", max: 20, points: relRate === null ? 0 : Math.round(20 * relRate), detail: relRate === null ? "No completed tournaments yet" : `${rel.completed} of ${played} approved entries played` },
    { key: "endorsements", label: "Organization endorsements", max: 10, points: Math.min(endorsements, 2) * 5, detail: `${endorsements} public (5 points each, max 2)` },
    { key: "achievements", label: "Verified achievements", max: 10, points: Math.min(verified, 2) * 5, detail: `${verified} verified (5 points each, max 2)` },
  ];
  const penalty = publicBlemishes * 15;
  const raw = items.reduce((n, i) => n + i.points, 0);
  const score = Math.max(0, Math.min(100, raw - penalty));
  const level = score >= 60 ? "Trusted" : score >= 25 ? "Established" : "New";
  return {
    score,
    level,
    breakdown: items,
    penalty: { points: penalty, detail: `${publicBlemishes} public warning/disciplinary record(s), 15 points each` },
    reliability: { completed: rel.completed, noShows: rel.noShows, rate: relRate },
    accountAgeDays: u ? Math.floor((Date.now() - u.createdAt.getTime()) / 86_400_000) : 0,
    records: visible,
  };
}

export async function buildIdentity(key: string, viewer: { id?: string; isStaff: boolean }) {
  const lower = key.toLowerCase();
  const [row] = await db
    .select({ user: users, profile: userProfiles })
    .from(users)
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(eq(users.status, "ACTIVE"), sql`(upper(${users.esportsId}) = ${key.toUpperCase()} or ${users.username} = ${lower})`));
  if (!row) return null;
  const { user, profile } = row;
  const isSelf = viewer.id === user.id;
  if (!profile.isPublic && !isSelf && !viewer.isStaff) return null;

  const accounts = await db
    .select()
    .from(gameAccounts)
    .where(and(eq(gameAccounts.userId, user.id), isNull(gameAccounts.deletedAt)));
  const show = (flag: boolean) => flag || isSelf || viewer.isStaff;

  const teamRows = show(profile.showTeamHistory)
    ? await db
        .select({ name: teams.name, tag: teams.tag, role: teamMembers.role, joinedAt: teamMembers.joinedAt, leftAt: teamMembers.leftAt })
        .from(teamMembers)
        .innerJoin(teams, eq(teams.id, teamMembers.teamId))
        .where(and(eq(teamMembers.userId, user.id), isNull(teams.deletedAt)))
        .orderBy(desc(teamMembers.joinedAt))
    : null;
  const achievements = show(profile.showAchievements)
    ? await db
        .select()
        .from(playerAchievements)
        .where(and(eq(playerAchievements.userId, user.id), eq(playerAchievements.status, "APPROVED")))
        .orderBy(desc(playerAchievements.createdAt))
    : null;
  const stats = show(profile.showStats) ? { ...(await playerStats(user.id)), history: await tournamentHistory(user.id) } : null;
  const trust = show(profile.showTrust) ? await trustPassport(user.id, { viewerIsSelf: isSelf, viewerIsStaff: viewer.isStaff }) : null;

  return {
    esportsId: user.esportsId,
    username: user.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    city: profile.city,
    country: profile.country,
    preferredRole: profile.preferredRole,
    bio: profile.bio,
    verificationStatus: profile.verificationStatus,
    memberSince: user.createdAt,
    isSelf,
    gameAccounts: accounts.map((a) => ({ id: a.id, game: a.game, inGameName: a.inGameName, server: a.server, uid: isSelf ? a.inGameUid : maskUid(a.inGameUid) })),
    teams: teamRows,
    achievements: achievements?.map((a) => ({ id: a.id, kind: a.kind, title: a.title, description: a.description, placement: a.placement, createdAt: a.createdAt })) ?? null,
    stats,
    trust: trust ? { ...trust, records: trust.records.map((r) => ({ ...r })) } : null,
    riskWarnings: await activeWarnings({ userId: user.id }),
    privacy: isSelf ? { showStats: profile.showStats, showAchievements: profile.showAchievements, showTeamHistory: profile.showTeamHistory, showTrust: profile.showTrust, isPublic: profile.isPublic } : undefined,
  };
}
