import { and, desc, eq, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { connections, organizationFollows, organizations, userProfiles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, isUuid, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth } from "../middleware/auth.js";
import { notify } from "../services/notify.js";

export const networkRouter = Router();

/** Public follower count; `following` is included for signed-in users. */
networkRouter.get(
  "/org/:orgId",
  wrap(async (req, res) => {
    const orgId = req.params.orgId as string;
    if (!isUuid(orgId)) throw AppError.notFound("Organization");
    const [{ followers }] = await db.select({ followers: sql<number>`count(*)::int` }).from(organizationFollows).where(eq(organizationFollows.organizationId, orgId));
    let following = false;
    if (req.user) {
      const [f] = await db.select({ id: organizationFollows.id }).from(organizationFollows).where(and(eq(organizationFollows.organizationId, orgId), eq(organizationFollows.userId, req.user.id)));
      following = !!f;
    }
    ok(res, { followers, following });
  }),
);

networkRouter.use(requireAuth);

networkRouter.post(
  "/follow/:orgId",
  wrap(async (req, res) => {
    const u = me(req);
    const orgId = req.params.orgId as string;
    if (!isUuid(orgId)) throw AppError.notFound("Organization");
    const [org] = await db.select().from(organizations).where(and(eq(organizations.id, orgId), sql`${organizations.deletedAt} is null`));
    if (!org) throw AppError.notFound("Organization");
    const r = await db.insert(organizationFollows).values({ userId: u.id, organizationId: orgId }).onConflictDoNothing().returning({ id: organizationFollows.id });
    if (r.length && org.ownerId !== u.id) await notify(db, [org.ownerId], { type: "network", title: `${u.username} started following ${org.name}`, link: `/players/${u.username}` });
    ok(res, { following: true });
  }),
);

networkRouter.delete(
  "/follow/:orgId",
  wrap(async (req, res) => {
    const orgId = req.params.orgId as string;
    if (!isUuid(orgId)) throw AppError.notFound("Organization");
    await db.delete(organizationFollows).where(and(eq(organizationFollows.userId, me(req).id), eq(organizationFollows.organizationId, orgId)));
    ok(res, { following: false });
  }),
);

networkRouter.get(
  "/following",
  wrap(async (req, res) => {
    const rows = await db
      .select({ id: organizations.id, name: organizations.name, slug: organizations.slug, verificationStatus: organizations.verificationStatus })
      .from(organizationFollows)
      .innerJoin(organizations, eq(organizations.id, organizationFollows.organizationId))
      .where(eq(organizationFollows.userId, me(req).id))
      .orderBy(desc(organizationFollows.createdAt));
    ok(res, rows);
  }),
);

/* ----------------------------- connections ----------------------------- */

networkRouter.get(
  "/connections",
  wrap(async (req, res) => {
    const u = me(req);
    const rows = await db
      .select({ c: connections, rUser: sql<string>`ru.username`, rName: sql<string>`rp.display_name`, aUser: sql<string>`au.username`, aName: sql<string>`ap.display_name` })
      .from(connections)
      .innerJoin(sql`users ru`, sql`ru.id = ${connections.requesterId}`)
      .innerJoin(sql`user_profiles rp`, sql`rp.user_id = ru.id`)
      .innerJoin(sql`users au`, sql`au.id = ${connections.addresseeId}`)
      .innerJoin(sql`user_profiles ap`, sql`ap.user_id = au.id`)
      .where(and(or(eq(connections.requesterId, u.id), eq(connections.addresseeId, u.id)), sql`${connections.status} <> 'DECLINED'`))
      .orderBy(desc(connections.createdAt));
    ok(
      res,
      rows.map((r) => {
        const outgoing = r.c.requesterId === u.id;
        return { id: r.c.id, status: r.c.status, direction: outgoing ? "OUTGOING" : "INCOMING", username: outgoing ? r.aUser : r.rUser, displayName: outgoing ? r.aName : r.rName, createdAt: r.c.createdAt };
      }),
    );
  }),
);

networkRouter.post(
  "/connections",
  wrap(async (req, res) => {
    const u = me(req);
    const { username } = parse(z.object({ username: z.string().trim().toLowerCase().min(3) }), req.body);
    const [target] = await db.select({ id: users.id, isPublic: userProfiles.isPublic }).from(users).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(and(eq(users.username, username), eq(users.status, "ACTIVE")));
    if (!target || !target.isPublic) throw AppError.notFound("Player");
    if (target.id === u.id) throw AppError.badRequest("You cannot connect with yourself");
    const [existing] = await db.select().from(connections).where(or(and(eq(connections.requesterId, u.id), eq(connections.addresseeId, target.id)), and(eq(connections.requesterId, target.id), eq(connections.addresseeId, u.id))));
    if (existing && existing.status !== "DECLINED") throw AppError.conflict(existing.status === "ACCEPTED" ? "You are already connected" : "A connection request already exists", "CONNECTION_EXISTS");
    const row = await db.transaction(async (tx) => {
      if (existing) await tx.delete(connections).where(eq(connections.id, existing.id));
      const [c] = await tx.insert(connections).values({ requesterId: u.id, addresseeId: target.id }).returning();
      await notify(tx, [target.id], { type: "network", title: `${u.username} wants to connect`, link: "/network" });
      return c;
    });
    created(res, row);
  }),
);

networkRouter.post(
  "/connections/:id/respond",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Request");
    const { accept } = parse(z.object({ accept: z.boolean() }), req.body);
    const [c] = await db.select().from(connections).where(eq(connections.id, id));
    if (!c || c.addresseeId !== u.id) throw AppError.notFound("Request");
    if (c.status !== "PENDING") throw AppError.conflict("This request was already answered", "ALREADY_ANSWERED");
    await db.update(connections).set({ status: accept ? "ACCEPTED" : "DECLINED", respondedAt: new Date() }).where(eq(connections.id, id));
    if (accept) await notify(db, [c.requesterId], { type: "network", title: `${u.username} accepted your connection`, link: `/players/${u.username}` });
    ok(res, { id, accepted: accept });
  }),
);

networkRouter.delete(
  "/connections/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Connection");
    const [c] = await db.select().from(connections).where(eq(connections.id, id));
    if (!c || (c.requesterId !== u.id && c.addresseeId !== u.id)) throw AppError.notFound("Connection");
    await db.delete(connections).where(eq(connections.id, id));
    ok(res, { id });
  }),
);
