import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { connections, contractParties, contracts, disputes, gameAccounts, marketplaceOrders, notificationPreferences, notifications, organizations, playerAchievements, teams, tournamentRegistrations, tournaments, userProfiles, users } from "../db/schema.js";
import { verifyPassword } from "../lib/auth.js";
import { AppError } from "../lib/errors.js";
import { ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { UNMUTABLE_TYPES } from "../services/notify.js";

export const accountRouter = Router();
accountRouter.use(requireAuth);

export const NOTIFICATION_TYPES = [
  { type: "tournament", label: "Tournaments and registrations" },
  { type: "team", label: "Team invites and changes" },
  { type: "recruitment", label: "Tryouts and recruitment" },
  { type: "network", label: "Followers and connections" },
  { type: "order", label: "Marketplace orders" },
  { type: "listing", label: "Marketplace listings" },
  { type: "achievement", label: "Achievements and verification" },
  { type: "reminder", label: "Reminders" },
] as const;

accountRouter.get(
  "/notification-preferences",
  wrap(async (req, res) => {
    const [p] = await db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, me(req).id));
    ok(res, { emailEnabled: p?.emailEnabled ?? true, mutedTypes: p?.mutedTypes ?? [], types: NOTIFICATION_TYPES, alwaysOn: UNMUTABLE_TYPES });
  }),
);

accountRouter.put(
  "/notification-preferences",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(z.object({ emailEnabled: z.boolean(), mutedTypes: z.array(z.enum(NOTIFICATION_TYPES.map((t) => t.type) as [string, ...string[]])).max(20) }), req.body);
    await db.insert(notificationPreferences).values({ userId: u.id, ...body }).onConflictDoUpdate({ target: notificationPreferences.userId, set: { ...body, updatedAt: new Date() } });
    ok(res, body);
  }),
);

/** Everything the platform holds about the signed-in user, in one JSON file. Secrets and other people's private data are excluded. */
accountRouter.get(
  "/export",
  wrap(async (req, res) => {
    const u = me(req);
    const [account] = await db.select({ id: users.id, email: users.email, username: users.username, esportsId: users.esportsId, status: users.status, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, u.id));
    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, u.id));
    const [accounts, achievements, regs, myContracts, myDisputes, orders, notifs, following] = await Promise.all([
      db.select({ game: gameAccounts.game, inGameName: gameAccounts.inGameName, uid: gameAccounts.inGameUid, server: gameAccounts.server }).from(gameAccounts).where(and(eq(gameAccounts.userId, u.id), sql`${gameAccounts.deletedAt} is null`)),
      db.select({ title: playerAchievements.title, kind: playerAchievements.kind, status: playerAchievements.status, createdAt: playerAchievements.createdAt }).from(playerAchievements).where(eq(playerAchievements.userId, u.id)),
      db.select({ tournamentId: tournamentRegistrations.tournamentId, displayName: tournamentRegistrations.displayName, status: tournamentRegistrations.status, createdAt: tournamentRegistrations.createdAt }).from(tournamentRegistrations).where(eq(tournamentRegistrations.registeredById, u.id)),
      db.select({ id: contracts.id, title: contracts.title, status: contracts.status, myStatus: contractParties.status, acceptedHash: contractParties.acceptedHash, respondedAt: contractParties.respondedAt }).from(contractParties).innerJoin(contracts, eq(contracts.id, contractParties.contractId)).where(eq(contractParties.userId, u.id)),
      db.select({ id: disputes.id, title: disputes.title, status: disputes.status, createdAt: disputes.createdAt }).from(disputes).where(eq(disputes.reporterId, u.id)),
      db.select({ id: marketplaceOrders.id, title: marketplaceOrders.titleSnapshot, totalBdt: marketplaceOrders.totalBdt, status: marketplaceOrders.status, createdAt: marketplaceOrders.createdAt }).from(marketplaceOrders).where(sql`${marketplaceOrders.buyerId} = ${u.id} or ${marketplaceOrders.sellerId} = ${u.id}`),
      db.select({ type: notifications.type, title: notifications.title, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.userId, u.id)).limit(500),
      db.select({ status: connections.status, createdAt: connections.createdAt }).from(connections).where(sql`${connections.requesterId} = ${u.id} or ${connections.addresseeId} = ${u.id}`),
    ]);
    await audit(db, { actorId: u.id, action: "account.export", entityType: "user", entityId: u.id, req });
    res.setHeader("Content-Disposition", `attachment; filename="esportsgrid-data-${account.username}.json"`);
    ok(res, { exportedAt: new Date().toISOString(), account, profile, gameAccounts: accounts, achievements, registrations: regs, agreements: myContracts, disputesOpened: myDisputes, marketplaceOrders: orders, connections: following, notifications: notifs });
  }),
);

/** Things that would be left without an owner, or promises that are still open, if the account vanished. */
async function deletionBlockers(userId: string) {
  const out: string[] = [];
  const [{ n: capt }] = await db.select({ n: sql<number>`count(*)::int` }).from(teams).where(and(eq(teams.captainId, userId), sql`${teams.deletedAt} is null`));
  if (capt) out.push(`You captain ${capt} team${capt > 1 ? "s" : ""}. Transfer or disband ${capt > 1 ? "them" : "it"} first.`);
  const [{ n: orgs }] = await db.select({ n: sql<number>`count(*)::int` }).from(organizations).where(and(eq(organizations.ownerId, userId), sql`${organizations.deletedAt} is null`));
  if (orgs) out.push(`You own ${orgs} organization${orgs > 1 ? "s" : ""}. Delete or transfer ${orgs > 1 ? "them" : "it"} first.`);
  const [{ n: tours }] = await db.select({ n: sql<number>`count(*)::int` }).from(tournaments).where(and(eq(tournaments.organizerId, userId), notInArray(tournaments.status, ["COMPLETED", "CANCELLED"]), sql`${tournaments.deletedAt} is null`));
  if (tours) out.push(`You organize ${tours} unfinished tournament${tours > 1 ? "s" : ""}. Complete or cancel them first.`);
  const [{ n: ords }] = await db.select({ n: sql<number>`count(*)::int` }).from(marketplaceOrders).where(and(sql`${marketplaceOrders.buyerId} = ${userId} or ${marketplaceOrders.sellerId} = ${userId}`, inArray(marketplaceOrders.status, ["REQUESTED", "ACCEPTED", "DELIVERED", "DISPUTED"])));
  if (ords) out.push(`You have ${ords} open marketplace order${ords > 1 ? "s" : ""}.`);
  const [{ n: disp }] = await db.select({ n: sql<number>`count(*)::int` }).from(disputes).where(and(sql`${disputes.reporterId} = ${userId} or ${disputes.againstUserId} = ${userId}`, inArray(disputes.status, ["OPEN", "UNDER_REVIEW", "APPEALED"])));
  if (disp) out.push(`You have ${disp} open dispute${disp > 1 ? "s" : ""}.`);
  return out;
}

accountRouter.get("/deletion-check", wrap(async (req, res) => ok(res, { blockers: await deletionBlockers(me(req).id) })));

/**
 * Deletes the account by anonymising it. Tournament results, agreements and moderation records that other people
 * rely on are kept, attached to an anonymous "Deleted user", because removing them would change other people's history.
 */
accountRouter.post(
  "/delete",
  wrap(async (req, res) => {
    const u = me(req);
    const { password } = parse(z.object({ password: z.string().min(1), confirm: z.literal("DELETE", { message: "Type DELETE to confirm" }) }), req.body);
    const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, u.id));
    if (!(await verifyPassword(password, row.hash))) throw new AppError(400, "WRONG_PASSWORD", "Your password is incorrect");
    const blockers = await deletionBlockers(u.id);
    if (blockers.length) throw AppError.conflict(blockers.join(" "), "DELETION_BLOCKED");
    await db.transaction(async (tx) => {
      await tx.update(users).set({ status: "DELETED", email: `deleted+${u.id}@deleted.invalid`, username: `deleted_${u.id.slice(0, 8)}`, passwordHash: "!", tokenVersion: sql`${users.tokenVersion} + 1` }).where(eq(users.id, u.id));
      await tx.update(userProfiles).set({ displayName: "Deleted user", bio: null, avatarUrl: null, city: null, lookingForTeam: false, showStats: false, showAchievements: false, showTeamHistory: false, showTrust: false }).where(eq(userProfiles.userId, u.id));
      await tx.update(gameAccounts).set({ deletedAt: new Date() }).where(eq(gameAccounts.userId, u.id));
      await tx.delete(notifications).where(eq(notifications.userId, u.id));
      await tx.delete(connections).where(sql`${connections.requesterId} = ${u.id} or ${connections.addresseeId} = ${u.id}`);
      await audit(tx, { actorId: u.id, action: "account.delete", entityType: "user", entityId: u.id, req });
    });
    ok(res, { deleted: true });
  }),
);
