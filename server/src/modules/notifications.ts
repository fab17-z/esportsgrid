import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { db } from "../db/client.js";
import { notifications } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { me, requireAuth } from "../middleware/auth.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const { page, pageSize } = parse(paginationSchema, req.query);
    const unreadOnly = req.query.unread === "true";
    const where = and(eq(notifications.userId, u.id), unreadOnly ? isNull(notifications.readAt) : undefined);
    const rows = await db
      .select()
      .from(notifications)
      .where(where)
      .orderBy(desc(notifications.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(notifications).where(where);
    const [{ unread }] = await db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, u.id), isNull(notifications.readAt)));
    ok(res, rows, { page, pageSize, total, unread });
  }),
);

notificationsRouter.post(
  "/read-all",
  wrap(async (req, res) => {
    await db.update(notifications).set({ readAt: sql`now()` }).where(and(eq(notifications.userId, me(req).id), isNull(notifications.readAt)));
    res.status(204).end();
  }),
);

notificationsRouter.post(
  "/:id/read",
  wrap(async (req, res) => {
    const [row] = await db
      .update(notifications)
      .set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
      .where(and(eq(notifications.id, (req.params.id as string)), eq(notifications.userId, me(req).id)))
      .returning({ id: notifications.id });
    if (!row) throw AppError.notFound("Notification");
    res.status(204).end();
  }),
);
