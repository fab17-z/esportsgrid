import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../src/db/client.js";
import { userProfiles } from "../src/db/schema.js";
import { api, grantRole, registerUser } from "./helpers.js";

const desc = "Professional coaching sessions covering rotations, zone play and team comms.";
const soon = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

async function liveListing(over: Record<string, unknown> = {}) {
  const seller = await registerUser("sl");
  const mod = await registerUser("mk");
  await grantRole(mod.id, "MODERATOR");
  const c = await api(seller.token).post("/marketplace/listings", { category: "SERVICE", title: "Free Fire coaching", description: desc, priceBdt: 500, priceUnit: "per hour", durationMinutes: 60, ...over });
  expect(c.status).toBe(201);
  const id = c.body.data.id as string;
  expect((await api(seller.token).post(`/marketplace/listings/${id}/submit`)).status).toBe(200);
  expect((await api(mod.token).post(`/moderation/market/listings/${id}/review`, { approve: true })).status).toBe(200);
  return { seller, mod, id };
}

describe("marketplace listings", () => {
  it("are hidden until a moderator approves them, and edits return them to review", async () => {
    const seller = await registerUser("sl");
    const mod = await registerUser("mk");
    await grantRole(mod.id, "MODERATOR");
    const c = await api(seller.token).post("/marketplace/listings", { category: "SERVICE", title: "Shoutcasting", description: desc, priceBdt: 300, durationMinutes: 90 });
    const id = c.body.data.id;
    expect((await api().get(`/marketplace/listings/${id}`)).status).toBe(404);
    await api(seller.token).post(`/marketplace/listings/${id}/submit`);
    expect((await api(seller.token).post(`/moderation/market/listings/${id}/review`, { approve: true })).status).toBe(403);
    expect((await api(mod.token).post(`/moderation/market/listings/${id}/review`, { approve: false })).status).toBe(400); // reason needed
    expect((await api(mod.token).post(`/moderation/market/listings/${id}/review`, { approve: true })).status).toBe(200);
    expect((await api().get(`/marketplace/listings/${id}`)).status).toBe(200);
    expect((await api(seller.token).patch(`/marketplace/listings/${id}`, { priceBdt: 9999 })).body.data.status).toBe("PENDING");
    expect((await api().get(`/marketplace/listings/${id}`)).status).toBe(404);
  });
  it("top-ups need a verified seller and the sourcing confirmation", async () => {
    const s = await registerUser("tp");
    const body = { category: "TOPUP", title: "Diamond top-up", description: "Official top-up through authorised distributor, delivered in minutes.", priceBdt: 100 };
    expect((await api(s.token).post("/marketplace/listings", body)).status).toBe(403);
    await db.update(userProfiles).set({ verificationStatus: "VERIFIED" }).where(eq(userProfiles.userId, s.id));
    expect((await api(s.token).post("/marketplace/listings", body)).status).toBe(400);
    expect((await api(s.token).post("/marketplace/listings", { ...body, legitimateSourceConfirmed: true })).status).toBe(201);
  });
  it("validates input", async () => {
    const s = await registerUser("vl");
    expect((await api(s.token).post("/marketplace/listings", { category: "SERVICE", title: "x", description: "short", priceBdt: -5 })).status).toBe(400);
    expect((await api().post("/marketplace/listings", {})).status).toBe(401);
    expect((await api().get("/marketplace/listings?category=NOPE")).status).toBeGreaterThanOrEqual(400);
  });
});

describe("marketplace orders", () => {
  it("runs request → accept → deliver → complete → review, with role checks", async () => {
    const { seller, id } = await liveListing();
    const buyer = await registerUser("by");
    expect((await api(seller.token).post("/marketplace/orders", { listingId: id, bookingAt: soon(5) })).status).toBe(400); // own listing
    expect((await api(buyer.token).post("/marketplace/orders", { listingId: id })).status).toBe(400); // booking required
    expect((await api(buyer.token).post("/marketplace/orders", { listingId: id, bookingAt: soon(0.2) })).status).toBe(400); // too soon
    const o = await api(buyer.token).post("/marketplace/orders", { listingId: id, bookingAt: soon(5), note: "Squad rotations please" });
    expect(o.status).toBe(201);
    const oid = o.body.data.id;
    expect((await api(buyer.token).post("/marketplace/orders", { listingId: id, bookingAt: soon(9) })).status).toBe(409); // duplicate open
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/accept`)).status).toBe(403);
    expect((await api(seller.token).post(`/marketplace/orders/${oid}/deliver`)).status).toBe(409); // skipping a step
    expect((await api(seller.token).post(`/marketplace/orders/${oid}/accept`)).status).toBe(200);
    expect((await api(seller.token).post(`/marketplace/orders/${oid}/complete`)).status).toBe(403);
    expect((await api(seller.token).post(`/marketplace/orders/${oid}/deliver`)).status).toBe(200);
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/review`, { rating: 5 })).status).toBe(409); // not completed yet
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/complete`)).status).toBe(200);
    expect((await api(seller.token).post(`/marketplace/orders/${oid}/review`, { rating: 5 })).status).toBe(403);
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/review`, { rating: 6 })).status).toBe(400);
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/review`, { rating: 4, comment: "Helpful" })).status).toBe(201);
    expect((await api(buyer.token).post(`/marketplace/orders/${oid}/review`, { rating: 5 })).status).toBe(409);
    const listing = await api().get(`/marketplace/listings/${id}`);
    expect(listing.body.data.rating).toBe(4);
    expect(listing.body.data.reviews).toHaveLength(1);
    const stranger = await registerUser("sg");
    expect((await api(stranger.token).get(`/marketplace/orders/${oid}`)).status).toBe(404);
  });
  it("prevents overlapping bookings for a seller and snapshots the price", async () => {
    const { seller, id } = await liveListing();
    const b1 = await registerUser("b1");
    const b2 = await registerUser("b2");
    const when = soon(30);
    const o1 = await api(b1.token).post("/marketplace/orders", { listingId: id, bookingAt: when });
    const o2 = await api(b2.token).post("/marketplace/orders", { listingId: id, bookingAt: when });
    await api(seller.token).patch(`/marketplace/listings/${id}`, { priceBdt: 5000 });
    expect((await api(seller.token).post(`/marketplace/orders/${o1.body.data.id}/accept`)).status).toBe(200);
    expect((await api(seller.token).post(`/marketplace/orders/${o2.body.data.id}/accept`)).status).toBe(409);
    expect((await api(b1.token).get(`/marketplace/orders/${o1.body.data.id}`)).body.data.totalBdt).toBe(500);
  });
  it("top-up orders compute totals; cancel and decline paths work", async () => {
    const s = await registerUser("tu");
    await db.update(userProfiles).set({ verificationStatus: "VERIFIED" }).where(eq(userProfiles.userId, s.id));
    const mod = await registerUser("mt");
    await grantRole(mod.id, "MODERATOR");
    const c = await api(s.token).post("/marketplace/listings", { category: "TOPUP", title: "Diamond top-up 100", description: "Official top-up through authorised distributor, delivered in minutes.", priceBdt: 85, legitimateSourceConfirmed: true });
    await api(s.token).post(`/marketplace/listings/${c.body.data.id}/submit`);
    await api(mod.token).post(`/moderation/market/listings/${c.body.data.id}/review`, { approve: true });
    const b = await registerUser("tb");
    const o = await api(b.token).post("/marketplace/orders", { listingId: c.body.data.id, quantity: 3 });
    expect((await api(b.token).get(`/marketplace/orders/${o.body.data.id}`)).body.data.totalBdt).toBe(255);
    expect((await api(b.token).post(`/marketplace/orders/${o.body.data.id}/cancel`)).status).toBe(200);
    expect((await api(b.token).post(`/marketplace/orders/${o.body.data.id}/cancel`)).status).toBe(409);
    const o2 = await api(b.token).post("/marketplace/orders", { listingId: c.body.data.id });
    expect((await api(s.token).post(`/marketplace/orders/${o2.body.data.id}/decline`, { note: "Out of stock" })).status).toBe(200);
  });
  it("an order can be disputed by either party and is marked disputed", async () => {
    const { seller, id } = await liveListing();
    const buyer = await registerUser("dq");
    const o = await api(buyer.token).post("/marketplace/orders", { listingId: id, bookingAt: soon(50) });
    const oid = o.body.data.id;
    await api(seller.token).post(`/marketplace/orders/${oid}/accept`);
    const d = await api(buyer.token).post("/disputes", { category: "MARKETPLACE_ORDER", title: "Service not delivered", description: "The seller never showed up at the agreed time.", orderId: oid });
    expect(d.status).toBe(201);
    expect((await api(buyer.token).get(`/marketplace/orders/${oid}`)).body.data.status).toBe("DISPUTED");
    const stranger = await registerUser("ds");
    expect((await api(stranger.token).post("/disputes", { category: "OTHER", title: "Not my order", description: "I want to dispute someone else's order here.", orderId: oid, againstUsername: seller.username })).status).toBe(400);
  });
});
