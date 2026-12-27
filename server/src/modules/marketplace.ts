import { Router } from "express";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { marketplaceListings, marketplaceOrders, marketplaceReviews, userProfiles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, isUuid, ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";

export const MARKET_DISCLAIMER =
  "EsportsGrid does not process payments, hold money or deliver in-game currency. Buyers and sellers arrange payment and delivery themselves. Never share account passwords, and only buy top-ups from sources that follow the game publisher's rules. Open a dispute if something goes wrong.";

export const marketplaceRouter = Router();
const CATS = ["TOPUP", "SERVICE", "CREW"] as const;

const listingSelect = {
  id: marketplaceListings.id, category: marketplaceListings.category, title: marketplaceListings.title, description: marketplaceListings.description,
  priceBdt: marketplaceListings.priceBdt, priceUnit: marketplaceListings.priceUnit, durationMinutes: marketplaceListings.durationMinutes, deliveryNote: marketplaceListings.deliveryNote,
  status: marketplaceListings.status, moderationNote: marketplaceListings.moderationNote, ratingCount: marketplaceListings.ratingCount, ratingSum: marketplaceListings.ratingSum, createdAt: marketplaceListings.createdAt,
  sellerId: marketplaceListings.sellerId, sellerUsername: users.username, sellerName: userProfiles.displayName, sellerVerified: sql<boolean>`${userProfiles.verificationStatus} = 'VERIFIED'`,
};
const base = () => db.select(listingSelect).from(marketplaceListings).innerJoin(users, eq(users.id, marketplaceListings.sellerId)).innerJoin(userProfiles, eq(userProfiles.userId, users.id));
const shape = ({ sellerId: _s, ratingSum, ratingCount, ...l }: Awaited<ReturnType<typeof base>>[number], withMod = false) => ({
  ...l, moderationNote: withMod ? l.moderationNote : undefined, rating: ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : null, ratingCount,
});

/* ---------------------------- public browse ---------------------------- */
marketplaceRouter.get("/meta", wrap(async (_req, res) => ok(res, { disclaimer: MARKET_DISCLAIMER })));

marketplaceRouter.get(
  "/listings",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const category = z.enum(CATS).optional().parse(req.query.category || undefined);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const where = and(eq(marketplaceListings.status, "ACTIVE"), eq(users.status, "ACTIVE"), category ? eq(marketplaceListings.category, category) : undefined, q ? or(ilike(marketplaceListings.title, `%${escapeLike(q)}%`), ilike(marketplaceListings.description, `%${escapeLike(q)}%`)) : undefined);
    const rows = await base().where(where).orderBy(desc(marketplaceListings.createdAt)).limit(pageSize).offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(marketplaceListings).innerJoin(users, eq(users.id, marketplaceListings.sellerId)).where(where);
    ok(res, rows.map((r) => shape(r)), { page, pageSize, total });
  }),
);

/* ---------------------------- signed-in: mine ---------------------------- */
marketplaceRouter.get(
  "/mine/listings",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await base().where(eq(marketplaceListings.sellerId, me(req).id)).orderBy(desc(marketplaceListings.createdAt));
    ok(res, rows.map((r) => shape(r, true)));
  }),
);

const listingSchema = z.object({
  category: z.enum(CATS),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(30, "Describe what you offer in at least 30 characters").max(4000),
  priceBdt: z.number().int().min(1).max(1_000_000),
  priceUnit: z.string().trim().min(2).max(40).default("per order"),
  durationMinutes: z.number().int().min(15).max(1440).optional(),
  deliveryNote: z.string().trim().max(200).optional(),
  /** Top-up sellers must confirm they obtain currency legitimately. */
  legitimateSourceConfirmed: z.boolean().optional(),
});

async function assertCanSell(userId: string, category: (typeof CATS)[number], confirmed?: boolean) {
  if (category === "TOPUP") {
    const [p] = await db.select({ v: userProfiles.verificationStatus }).from(userProfiles).where(eq(userProfiles.userId, userId));
    if (p?.v !== "VERIFIED") throw AppError.forbidden("Top-up sellers must have a verified identity. Request verification from your profile first.");
    if (confirmed !== true) throw AppError.badRequest("Confirm that you source in-game currency through the publisher's official channels or authorised partners");
  }
}

marketplaceRouter.post(
  "/listings",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(listingSchema, req.body);
    if ((body.category === "SERVICE" || body.category === "CREW") && !body.durationMinutes) throw AppError.badRequest("Services and crew need a booking duration");
    await assertCanSell(u.id, body.category, body.legitimateSourceConfirmed);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(marketplaceListings).where(eq(marketplaceListings.sellerId, u.id));
    if (n >= 20) throw AppError.conflict("You can have up to 20 listings", "TOO_MANY");
    const { legitimateSourceConfirmed: _l, ...vals } = body;
    const [l] = await db.insert(marketplaceListings).values({ ...vals, sellerId: u.id, durationMinutes: body.category === "TOPUP" ? null : body.durationMinutes }).returning({ id: marketplaceListings.id });
    created(res, l);
  }),
);

async function ownListing(id: string, userId: string) {
  if (!isUuid(id)) throw AppError.notFound("Listing");
  const [l] = await db.select().from(marketplaceListings).where(eq(marketplaceListings.id, id));
  if (!l || l.sellerId !== userId) throw AppError.notFound("Listing");
  return l;
}

marketplaceRouter.patch(
  "/listings/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const l = await ownListing(req.params.id as string, u.id);
    const body = parse(listingSchema.omit({ category: true, legitimateSourceConfirmed: true }).partial(), req.body);
    if (!Object.keys(body).length) throw AppError.badRequest("Nothing to update");
    // Any edit to a live or rejected listing returns it to review so approved content can't be swapped.
    const status = l.status === "ACTIVE" || l.status === "REJECTED" ? "PENDING" : l.status;
    await db.update(marketplaceListings).set({ ...body, status }).where(eq(marketplaceListings.id, l.id));
    ok(res, { id: l.id, status });
  }),
);

for (const [action, from, to] of [["submit", ["DRAFT", "REJECTED"], "PENDING"], ["pause", ["ACTIVE"], "PAUSED"], ["resume", ["PAUSED"], "ACTIVE"]] as const) {
  marketplaceRouter.post(
    `/listings/:id/${action}`,
    requireAuth,
    wrap(async (req, res) => {
      const l = await ownListing(req.params.id as string, me(req).id);
      if (!(from as readonly string[]).includes(l.status)) throw AppError.conflict(`A ${l.status.toLowerCase()} listing can't be ${action === "submit" ? "submitted" : action + "d"}`, "BAD_STATE");
      await db.update(marketplaceListings).set({ status: to }).where(eq(marketplaceListings.id, l.id));
      ok(res, { id: l.id, status: to });
    }),
  );
}

/* ------------------------------- orders ------------------------------- */
const orderCols = {
  id: marketplaceOrders.id, listingId: marketplaceOrders.listingId, title: marketplaceOrders.titleSnapshot, category: marketplaceOrders.category, quantity: marketplaceOrders.quantity,
  unitPriceBdt: marketplaceOrders.unitPriceBdt, totalBdt: marketplaceOrders.totalBdt, buyerNote: marketplaceOrders.buyerNote, bookingAt: marketplaceOrders.bookingAt, durationMinutes: marketplaceOrders.durationMinutes,
  status: marketplaceOrders.status, statusNote: marketplaceOrders.statusNote, createdAt: marketplaceOrders.createdAt, updatedAt: marketplaceOrders.updatedAt, buyerId: marketplaceOrders.buyerId, sellerId: marketplaceOrders.sellerId,
};

const orderSchema = z.object({ listingId: z.string().uuid(), quantity: z.number().int().min(1).max(50).default(1), note: z.string().trim().max(1000).optional(), bookingAt: z.string().datetime().optional() });

marketplaceRouter.post(
  "/orders",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(orderSchema, req.body);
    const [l] = await db.select().from(marketplaceListings).where(eq(marketplaceListings.id, body.listingId));
    if (!l || l.status !== "ACTIVE") throw AppError.notFound("Listing");
    if (l.sellerId === u.id) throw AppError.badRequest("You can't order your own listing");
    const needsBooking = l.category !== "TOPUP";
    if (needsBooking && !body.bookingAt) throw AppError.badRequest("Choose a date and time for the booking");
    if (body.bookingAt && new Date(body.bookingAt).getTime() < Date.now() + 3_600_000) throw AppError.badRequest("Bookings must start at least 1 hour from now");
    const quantity = needsBooking ? 1 : body.quantity;
    try {
      const [o] = await db.transaction(async (tx) => {
        const [o] = await tx.insert(marketplaceOrders).values({ listingId: l.id, buyerId: u.id, sellerId: l.sellerId, quantity, unitPriceBdt: l.priceBdt, totalBdt: l.priceBdt * quantity, titleSnapshot: l.title, category: l.category, buyerNote: body.note, bookingAt: needsBooking ? new Date(body.bookingAt!) : null, durationMinutes: l.durationMinutes }).returning({ id: marketplaceOrders.id });
        await notify(tx, [l.sellerId], { type: "order", title: `New order request: ${l.title}`, body: `From @${u.username}`, link: `/market/orders/${o.id}` });
        return [o];
      });
      created(res, o);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw AppError.conflict("You already have an open order for this listing", "DUPLICATE_ORDER");
      throw e;
    }
  }),
);

marketplaceRouter.get(
  "/orders",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const role = z.enum(["buyer", "seller"]).default("buyer").parse(req.query.role || undefined);
    const rows = await db
      .select({ ...orderCols, other: users.username })
      .from(marketplaceOrders)
      .innerJoin(users, eq(users.id, role === "buyer" ? marketplaceOrders.sellerId : marketplaceOrders.buyerId))
      .where(eq(role === "buyer" ? marketplaceOrders.buyerId : marketplaceOrders.sellerId, u.id))
      .orderBy(desc(marketplaceOrders.createdAt))
      .limit(100);
    ok(res, rows.map(({ buyerId: _b, sellerId: _s, ...r }) => r));
  }),
);

async function loadOrder(id: string, userId: string) {
  if (!isUuid(id)) throw AppError.notFound("Order");
  const [o] = await db.select().from(marketplaceOrders).where(eq(marketplaceOrders.id, id));
  if (!o || (o.buyerId !== userId && o.sellerId !== userId)) throw AppError.notFound("Order");
  return { o, isBuyer: o.buyerId === userId };
}

marketplaceRouter.get(
  "/orders/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const { o, isBuyer } = await loadOrder(req.params.id as string, u.id);
    const [names] = await db.select({ buyer: sql<string>`(select username from users where id = ${o.buyerId})`, seller: sql<string>`(select username from users where id = ${o.sellerId})` }).from(sql`(select 1) x`);
    const [review] = await db.select({ rating: marketplaceReviews.rating, comment: marketplaceReviews.comment }).from(marketplaceReviews).where(eq(marketplaceReviews.orderId, o.id));
    const { buyerId: _b, sellerId: _s, ...rest } = o;
    ok(res, { ...rest, myRole: isBuyer ? "BUYER" : "SELLER", buyer: names.buyer, seller: names.seller, review: review ?? null, canReview: isBuyer && o.status === "COMPLETED" && !review, disclaimer: MARKET_DISCLAIMER });
  }),
);

/** Moves an order between states, atomically checking the current state so double-clicks and races can't skip steps. */
async function transition(req: Parameters<Parameters<typeof wrap>[0]>[0], res: Parameters<Parameters<typeof wrap>[0]>[1], opts: { who: "BUYER" | "SELLER" | "EITHER"; from: string[]; to: (typeof marketplaceOrders.$inferSelect)["status"]; verb: string; notifyTitle: string }) {
  const u = me(req);
  const { note } = parse(z.object({ note: z.string().trim().max(500).optional() }), req.body);
  const { o, isBuyer } = await loadOrder(req.params.id as string, u.id);
  if (opts.who === "BUYER" && !isBuyer) throw AppError.forbidden("Only the buyer can do this");
  if (opts.who === "SELLER" && isBuyer) throw AppError.forbidden("Only the seller can do this");
  if (!opts.from.includes(o.status)) throw AppError.conflict(`This order is ${o.status.toLowerCase()} and can't be ${opts.verb}`, "BAD_STATE");
  await db.transaction(async (tx) => {
    if (opts.to === "ACCEPTED" && o.bookingAt) {
      const end = new Date(o.bookingAt.getTime() + (o.durationMinutes ?? 60) * 60_000);
      const clash = await tx.execute(sql`select 1 from marketplace_orders where seller_id = ${o.sellerId} and id <> ${o.id} and status in ('ACCEPTED','DELIVERED') and booking_at is not null and booking_at < ${end.toISOString()}::timestamptz and booking_at + make_interval(mins => coalesce(duration_minutes, 60)) > ${o.bookingAt.toISOString()}::timestamptz limit 1`);
      if (clash.rows.length) throw AppError.conflict("You already have a booking that overlaps this time", "BOOKING_CONFLICT");
    }
    const r = await tx.update(marketplaceOrders).set({ status: opts.to, statusNote: note ?? o.statusNote }).where(and(eq(marketplaceOrders.id, o.id), inArray(marketplaceOrders.status, opts.from as never))).returning({ id: marketplaceOrders.id });
    if (!r.length) throw AppError.conflict("This order just changed. Refresh and try again.", "BAD_STATE");
    await audit(tx, { action: `order.${opts.to.toLowerCase()}`, entityType: "marketplace_order", entityId: o.id, before: { status: o.status }, after: { status: opts.to }, req });
    await notify(tx, [isBuyer ? o.sellerId : o.buyerId], { type: "order", title: `${opts.notifyTitle}: ${o.titleSnapshot}`, body: note, link: `/market/orders/${o.id}` });
  });
  ok(res, { id: o.id, status: opts.to });
}

marketplaceRouter.post("/orders/:id/accept", requireAuth, wrap((req, res) => transition(req, res, { who: "SELLER", from: ["REQUESTED"], to: "ACCEPTED", verb: "accepted", notifyTitle: "Your order was accepted" })));
marketplaceRouter.post("/orders/:id/decline", requireAuth, wrap((req, res) => transition(req, res, { who: "SELLER", from: ["REQUESTED"], to: "DECLINED", verb: "declined", notifyTitle: "Your order was declined" })));
marketplaceRouter.post("/orders/:id/deliver", requireAuth, wrap((req, res) => transition(req, res, { who: "SELLER", from: ["ACCEPTED"], to: "DELIVERED", verb: "marked delivered", notifyTitle: "Order marked as delivered. Please confirm" })));
marketplaceRouter.post("/orders/:id/complete", requireAuth, wrap((req, res) => transition(req, res, { who: "BUYER", from: ["DELIVERED"], to: "COMPLETED", verb: "completed", notifyTitle: "Order completed" })));
marketplaceRouter.post("/orders/:id/cancel", requireAuth, wrap((req, res) => transition(req, res, { who: "EITHER", from: ["REQUESTED", "ACCEPTED"], to: "CANCELLED", verb: "cancelled", notifyTitle: "Order cancelled" })));

marketplaceRouter.post(
  "/orders/:id/review",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }), req.body);
    const { o, isBuyer } = await loadOrder(req.params.id as string, u.id);
    if (!isBuyer) throw AppError.forbidden("Only the buyer can review");
    if (o.status !== "COMPLETED") throw AppError.conflict("You can review once the order is completed", "NOT_COMPLETED");
    try {
      await db.transaction(async (tx) => {
        await tx.insert(marketplaceReviews).values({ orderId: o.id, listingId: o.listingId, reviewerId: u.id, sellerId: o.sellerId, ...body });
        await tx.update(marketplaceListings).set({ ratingCount: sql`${marketplaceListings.ratingCount} + 1`, ratingSum: sql`${marketplaceListings.ratingSum} + ${body.rating}` }).where(eq(marketplaceListings.id, o.listingId));
        await notify(tx, [o.sellerId], { type: "order", title: `New ${body.rating}-star review: ${o.titleSnapshot}`, link: `/market/${o.listingId}` });
      });
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw AppError.conflict("You already reviewed this order", "ALREADY_REVIEWED");
      throw e;
    }
    created(res, { orderId: o.id });
  }),
);

/* ------------------- listing detail (after fixed paths) ------------------- */
marketplaceRouter.get(
  "/listings/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Listing");
    const [l] = await base().where(eq(marketplaceListings.id, id));
    const viewer = req.user?.id;
    if (!l || (l.status !== "ACTIVE" && l.sellerId !== viewer)) throw AppError.notFound("Listing");
    const reviews = await db
      .select({ rating: marketplaceReviews.rating, comment: marketplaceReviews.comment, createdAt: marketplaceReviews.createdAt, reviewer: users.username })
      .from(marketplaceReviews)
      .innerJoin(users, eq(users.id, marketplaceReviews.reviewerId))
      .where(and(eq(marketplaceReviews.listingId, id), eq(marketplaceReviews.hidden, false)))
      .orderBy(desc(marketplaceReviews.createdAt))
      .limit(30);
    ok(res, { ...shape(l, l.sellerId === viewer), isMine: l.sellerId === viewer, reviews, disclaimer: MARKET_DISCLAIMER });
  }),
);

/* ---------------------------- moderation ---------------------------- */
export const marketModerationRouter = Router();
marketModerationRouter.use(requirePermission("admin:marketplace"));

marketModerationRouter.get(
  "/listings",
  wrap(async (_req, res) => {
    const rows = await base().where(eq(marketplaceListings.status, "PENDING")).orderBy(marketplaceListings.createdAt).limit(100);
    ok(res, rows.map((r) => shape(r)));
  }),
);

marketModerationRouter.post(
  "/listings/:id/review",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Listing");
    const { approve, note } = parse(z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() }), req.body);
    if (!approve && !note) throw AppError.badRequest("Tell the seller why the listing was rejected");
    const [l] = await db.select().from(marketplaceListings).where(eq(marketplaceListings.id, id));
    if (!l) throw AppError.notFound("Listing");
    if (l.sellerId === u.id) throw AppError.forbidden("You can't review your own listing");
    if (l.status !== "PENDING") throw AppError.conflict("This listing is not waiting for review", "BAD_STATE");
    await db.transaction(async (tx) => {
      await tx.update(marketplaceListings).set({ status: approve ? "ACTIVE" : "REJECTED", moderationNote: note ?? null, reviewedById: u.id }).where(eq(marketplaceListings.id, id));
      await audit(tx, { action: approve ? "listing.approve" : "listing.reject", entityType: "marketplace_listing", entityId: id, after: { note }, req });
      await notify(tx, [l.sellerId], { type: "listing", title: approve ? `Your listing is live: ${l.title}` : `Your listing was not approved: ${l.title}`, body: note, link: "/market/selling" });
    });
    ok(res, { id, status: approve ? "ACTIVE" : "REJECTED" });
  }),
);

marketModerationRouter.post(
  "/reviews/:id/hide",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Review");
    const [r] = await db.select().from(marketplaceReviews).where(eq(marketplaceReviews.id, id));
    if (!r || r.hidden) throw AppError.notFound("Review");
    await db.transaction(async (tx) => {
      await tx.update(marketplaceReviews).set({ hidden: true }).where(eq(marketplaceReviews.id, id));
      await tx.update(marketplaceListings).set({ ratingCount: sql`greatest(${marketplaceListings.ratingCount} - 1, 0)`, ratingSum: sql`greatest(${marketplaceListings.ratingSum} - ${r.rating}, 0)` }).where(eq(marketplaceListings.id, r.listingId));
      await audit(tx, { action: "review.hide", entityType: "marketplace_review", entityId: id, req });
    });
    ok(res, { id });
  }),
);
