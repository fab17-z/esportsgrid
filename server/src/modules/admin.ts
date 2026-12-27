import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  auditLogs,
  matchResults,
  organizations,
  roles,
  teams,
  tournamentRegistrations,
  tournaments,
  userProfiles,
  userRoles,
  users,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { escapeLike, ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { ROLES, type RoleKey } from "../lib/rbac.js";
import { me, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";

export const adminRouter = Router();
adminRouter.use(requirePermission("admin:access"));

adminRouter.get(
  "/overview",
  wrap(async (_req, res) => {
    const count = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
    const n = sql<number>`count(*)::int`;
    const [usersTotal, usersSuspended, teamsTotal, orgsTotal, orgsPending, tournamentsTotal, regsPending, verifiedResults] = await Promise.all([
      count(db.select({ n }).from(users).where(eq(users.status, "ACTIVE"))),
      count(db.select({ n }).from(users).where(eq(users.status, "SUSPENDED"))),
      count(db.select({ n }).from(teams).where(isNull(teams.deletedAt))),
      count(db.select({ n }).from(organizations).where(isNull(organizations.deletedAt))),
      count(db.select({ n }).from(organizations).where(and(isNull(organizations.deletedAt), eq(organizations.verificationStatus, "PENDING")))),
      count(db.select({ n }).from(tournaments).where(isNull(tournaments.deletedAt))),
      count(db.select({ n }).from(tournamentRegistrations).where(eq(tournamentRegistrations.status, "PENDING"))),
      count(db.select({ n }).from(matchResults).where(eq(matchResults.status, "VERIFIED"))),
    ]);
    const byStatus = await db
      .select({ status: tournaments.status, n })
      .from(tournaments)
      .where(isNull(tournaments.deletedAt))
      .groupBy(tournaments.status);
    const signups = await db
      .select({ day: sql<string>`to_char(date_trunc('day', ${users.createdAt} at time zone 'Asia/Dhaka'), 'YYYY-MM-DD')`, n })
      .from(users)
      .where(sql`${users.createdAt} > now() - interval '14 days'`)
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    ok(res, {
      users: { active: usersTotal, suspended: usersSuspended },
      teams: teamsTotal,
      organizations: { total: orgsTotal, pendingVerification: orgsPending },
      tournaments: { total: tournamentsTotal, byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s.n])) },
      pendingRegistrations: regsPending,
      verifiedResults,
      signupsLast14Days: signups,
    });
  }),
);

/* --------------------------------- users --------------------------------- */

adminRouter.get(
  "/users",
  requirePermission("admin:users"),
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const where = and(
      q ? or(ilike(users.username, `%${escapeLike(q)}%`), ilike(users.email, `%${escapeLike(q)}%`), ilike(userProfiles.displayName, `%${escapeLike(q)}%`)) : undefined,
      status === "ACTIVE" || status === "SUSPENDED" ? eq(users.status, status) : sql`${users.status} <> 'DELETED'`,
    );
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        status: users.status,
        displayName: userProfiles.displayName,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
        roles: sql<string[]>`coalesce((select array_agg(r.key order by r.key) from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = ${users.id}), '{}')`,
      })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);

async function targetUser(id: string) {
  const [u] = await db.select().from(users).where(eq(users.id, id));
  if (!u || u.status === "DELETED") throw AppError.notFound("User");
  return u;
}
const hasRole = async (userId: string, key: RoleKey) => {
  const rows = await db.select({ k: roles.key }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
  return rows.some((r) => r.k === key);
};

adminRouter.patch(
  "/users/:id",
  requirePermission("admin:users"),
  wrap(async (req, res) => {
    const actor = me(req);
    const { status, reason } = parse(z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]), reason: z.string().trim().min(3).max(300).optional() }), req.body);
    const target = await targetUser((req.params.id as string));
    if (target.id === actor.id) throw AppError.conflict("You cannot change your own status", "SELF_ACTION");
    if ((await hasRole(target.id, "SUPER_ADMIN")) && !actor.roles.includes("SUPER_ADMIN")) throw AppError.forbidden("Only a super administrator can change another administrator");
    if (status === "SUSPENDED" && !reason) throw AppError.badRequest("A reason is required to suspend an account");
    await db.transaction(async (tx) => {
      await tx.update(users).set({ status }).where(eq(users.id, target.id));
      await audit(tx, { action: `user.${status === "SUSPENDED" ? "suspend" : "reactivate"}`, entityType: "user", entityId: target.id, before: { status: target.status }, after: { status, reason }, req });
    });
    ok(res, { id: target.id, status });
  }),
);

adminRouter.put(
  "/users/:id/roles",
  requirePermission("admin:roles"),
  wrap(async (req, res) => {
    const actor = me(req);
    const { roles: wanted } = parse(z.object({ roles: z.array(z.enum(Object.keys(ROLES) as [RoleKey, ...RoleKey[]])).max(10) }), req.body);
    const target = await targetUser((req.params.id as string));
    const next = new Set<RoleKey>([...wanted, "PLAYER"]);
    if (target.id === actor.id && !next.has("SUPER_ADMIN")) throw AppError.conflict("You cannot remove your own super administrator role", "SELF_ACTION");
    if (next.has("SUPER_ADMIN") && !actor.roles.includes("SUPER_ADMIN")) throw AppError.forbidden("Only a super administrator can grant that role");

    const result = await db.transaction(async (tx) => {
      const before = await tx.select({ k: roles.key }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, target.id));
      const roleRows = await tx.select().from(roles).where(inArray(roles.key, [...next]));
      await tx.delete(userRoles).where(eq(userRoles.userId, target.id));
      await tx.insert(userRoles).values(roleRows.map((r) => ({ userId: target.id, roleId: r.id })));
      await notify(tx, [target.id], { type: "admin", title: "Your account roles were updated", body: [...next].map((k) => ROLES[k]).join(", ") });
      await audit(tx, { action: "user.roles", entityType: "user", entityId: target.id, before: before.map((b) => b.k), after: [...next], req });
      return [...next];
    });
    ok(res, { id: target.id, roles: result });
  }),
);

/* ------------------------------ organizations ------------------------------ */

adminRouter.get(
  "/organizations",
  requirePermission("admin:orgs"),
  wrap(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const rows = await db
      .select({
        id: organizations.id,
        slug: organizations.slug,
        name: organizations.name,
        description: organizations.description,
        website: organizations.website,
        verificationStatus: organizations.verificationStatus,
        verificationNote: organizations.verificationNote,
        ownerUsername: users.username,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .innerJoin(users, eq(users.id, organizations.ownerId))
      .where(and(isNull(organizations.deletedAt), ["PENDING", "VERIFIED", "REJECTED", "UNVERIFIED"].includes(status) ? eq(organizations.verificationStatus, status as "PENDING") : undefined))
      .orderBy(sql`case ${organizations.verificationStatus} when 'PENDING' then 0 else 1 end`, desc(organizations.createdAt))
      .limit(100);
    ok(res, rows);
  }),
);

adminRouter.post(
  "/organizations/:id/verify",
  requirePermission("admin:orgs"),
  wrap(async (req, res) => {
    const { approve, note } = parse(z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() }), req.body);
    const [org] = await db.select().from(organizations).where(and(eq(organizations.id, (req.params.id as string)), isNull(organizations.deletedAt)));
    if (!org) throw AppError.notFound("Organization");
    if (!approve && !note) throw AppError.badRequest("Add a note explaining the rejection");
    const status = approve ? "VERIFIED" : "REJECTED";
    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ verificationStatus: status, verificationNote: note ?? org.verificationNote }).where(eq(organizations.id, org.id));
      await notify(tx, [org.ownerId], {
        type: "verification",
        title: `${org.name} was ${approve ? "verified" : "not verified"}`,
        body: note,
        link: `/organizations/${org.slug}`,
      });
      await audit(tx, { action: `organization.${approve ? "verify" : "reject"}`, entityType: "organization", entityId: org.id, before: { status: org.verificationStatus }, after: { status, note }, req });
    });
    ok(res, { id: org.id, verificationStatus: status });
  }),
);

/* ------------------------------ tournaments / audit ------------------------------ */

adminRouter.get(
  "/tournaments",
  requirePermission("admin:tournaments"),
  wrap(async (_req, res) => {
    const rows = await db
      .select({
        id: tournaments.id,
        slug: tournaments.slug,
        title: tournaments.title,
        status: tournaments.status,
        format: tournaments.format,
        prizePoolBdt: tournaments.prizePoolBdt,
        startsAt: tournaments.startsAt,
        organizer: userProfiles.displayName,
        registrations: sql<number>`(select count(*)::int from tournament_registrations r where r.tournament_id = ${tournaments.id} and r.status in ('PENDING','APPROVED'))`,
      })
      .from(tournaments)
      .innerJoin(userProfiles, eq(userProfiles.userId, tournaments.organizerId))
      .where(isNull(tournaments.deletedAt))
      .orderBy(desc(tournaments.createdAt))
      .limit(100);
    ok(res, rows);
  }),
);

adminRouter.get(
  "/audit-logs",
  requirePermission("admin:audit"),
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(100).default(25) }), req.query);
    const entityType = typeof req.query.entityType === "string" ? req.query.entityType : "";
    const where = entityType ? eq(auditLogs.entityType, entityType) : undefined;
    const rows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        before: auditLogs.before,
        after: auditLogs.after,
        createdAt: auditLogs.createdAt,
        actor: users.username,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(where)
      .orderBy(desc(auditLogs.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(auditLogs).where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);
