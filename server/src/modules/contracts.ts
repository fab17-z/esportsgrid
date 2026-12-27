import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { contractEvents, contractParties, contractTemplates, contracts, disputes, userProfiles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, isUuid, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth, type AuthUser } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { BUILTIN_TEMPLATES, CONSENT_TEXT, CONSENT_VERSION, DISCLAIMER } from "../services/contractTemplates.js";
import { sha256 } from "../services/storage.js";
import { notify } from "../services/notify.js";
import { isOrgManager } from "./recruitment.js";

export const contractsRouter = Router();
contractsRouter.use(requireAuth);

const hashOf = (c: { title: string; body: string }) => sha256(`${c.title}\n${c.body}`);

/** Marks contracts past their expiry date. Cheap, idempotent, and run before every read. */
async function expireOld() {
  await db.update(contracts).set({ status: "EXPIRED", endedAt: new Date() }).where(and(sql`${contracts.expiresAt} < now()`, inArray(contracts.status, ["SENT", "ACTIVE"])));
}

async function event(tx: Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db, contractId: string, actorId: string | null, action: string, note?: string) {
  await tx.insert(contractEvents).values({ contractId, actorId, action, note });
}

/**
 * Contracts are private to their parties. Platform staff can open one only when it is linked to a dispute
 * they are assigned to, so documents are never browsable by staff in general.
 */
async function loadContract(id: string, user: AuthUser) {
  if (!isUuid(id)) throw AppError.notFound("Contract");
  await expireOld();
  const [c] = await db.select().from(contracts).where(eq(contracts.id, id));
  if (!c) throw AppError.notFound("Contract");
  const parties = await db
    .select({ p: contractParties, username: users.username, displayName: userProfiles.displayName })
    .from(contractParties)
    .innerJoin(users, eq(users.id, contractParties.userId))
    .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(contractParties.contractId, id))
    .orderBy(asc(contractParties.partyRole));
  const mine = parties.find((x) => x.p.userId === user.id);
  let access: "party" | "dispute-staff" | null = mine ? "party" : null;
  if (!access && user.permissions.has("mod:review")) {
    const [d] = await db.select({ id: disputes.id }).from(disputes).where(and(eq(disputes.contractId, id), eq(disputes.assignedToId, user.id)));
    if (d) access = "dispute-staff";
  }
  if (!access) throw AppError.notFound("Contract"); // do not reveal that it exists
  return { c, parties, mine, access };
}

const shape = (c: typeof contracts.$inferSelect, parties: Awaited<ReturnType<typeof loadContract>>["parties"], mineId: string) => ({
  id: c.id, kind: c.kind, title: c.title, body: c.body, status: c.status, expiresAt: c.expiresAt, contentHash: c.contentHash, sentAt: c.sentAt, activatedAt: c.activatedAt, endedAt: c.endedAt, createdAt: c.createdAt,
  isCreator: c.createdById === mineId,
  parties: parties.map((x) => ({ username: x.username, displayName: x.displayName, role: x.p.partyRole, status: x.p.status, respondedAt: x.p.respondedAt, legalReviewObtained: x.p.legalReviewObtained, isMe: x.p.userId === mineId, isCreator: x.p.userId === c.createdById })),
  disclaimer: DISCLAIMER,
});

contractsRouter.get("/meta", wrap(async (_req, res) => ok(res, { consentVersion: CONSENT_VERSION, consentText: CONSENT_TEXT, disclaimer: DISCLAIMER })));

/* ------------------------------- templates ------------------------------- */

contractsRouter.get(
  "/templates",
  wrap(async (req, res) => {
    const mine = await db.select().from(contractTemplates).where(eq(contractTemplates.ownerId, me(req).id)).orderBy(desc(contractTemplates.createdAt));
    ok(res, [...BUILTIN_TEMPLATES.map((t) => ({ id: `builtin:${t.key}`, builtin: true, kind: t.kind, title: t.title, body: t.body })), ...mine.map((t) => ({ id: t.id, builtin: false, kind: t.kind, title: t.title, body: t.body }))]);
  }),
);

const templateSchema = z.object({ kind: z.enum(["TEAM", "PLAYER", "ORGANIZATION", "SPONSORSHIP", "COACHING", "CUSTOM"]).default("CUSTOM"), title: z.string().trim().min(3).max(140), body: z.string().trim().min(20).max(20000) });

contractsRouter.post(
  "/templates",
  wrap(async (req, res) => {
    const body = parse(templateSchema, req.body);
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(contractTemplates).where(eq(contractTemplates.ownerId, me(req).id));
    if (n >= 30) throw AppError.conflict("You can keep up to 30 custom templates", "TOO_MANY");
    const [t] = await db.insert(contractTemplates).values({ ...body, ownerId: me(req).id }).returning();
    created(res, t);
  }),
);

contractsRouter.delete(
  "/templates/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Template");
    const r = await db.delete(contractTemplates).where(and(eq(contractTemplates.id, id), eq(contractTemplates.ownerId, me(req).id))).returning({ id: contractTemplates.id });
    if (!r.length) throw AppError.notFound("Template");
    ok(res, { id });
  }),
);

/* ------------------------------- contracts ------------------------------- */

contractsRouter.get(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    await expireOld();
    const rows = await db
      .select({ c: contracts, myStatus: contractParties.status, myRole: contractParties.partyRole })
      .from(contractParties)
      .innerJoin(contracts, eq(contracts.id, contractParties.contractId))
      .where(eq(contractParties.userId, u.id))
      .orderBy(desc(contracts.createdAt));
    ok(res, rows.map((r) => ({ id: r.c.id, kind: r.c.kind, title: r.c.title, status: r.c.status, expiresAt: r.c.expiresAt, createdAt: r.c.createdAt, isCreator: r.c.createdById === u.id, myStatus: r.myStatus, myRole: r.myRole, needsMyResponse: r.c.status === "SENT" && r.myStatus === "PENDING" })));
  }),
);

const createSchema = z.object({
  kind: z.enum(["TEAM", "PLAYER", "ORGANIZATION", "SPONSORSHIP", "COACHING", "CUSTOM"]),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(20, "The agreement text needs at least 20 characters").max(20000),
  expiresAt: z.string().datetime().optional(),
  organizationId: z.string().uuid().optional(),
  creatorRole: z.string().trim().min(2).max(60).default("Issuer"),
  parties: z.array(z.object({ username: z.string().trim().toLowerCase().min(3), role: z.string().trim().min(2).max(60) })).min(1, "Add at least one other party").max(9),
});

contractsRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(createSchema, req.body);
    if (body.expiresAt && new Date(body.expiresAt) <= new Date()) throw AppError.badRequest("The expiry date must be in the future");
    const names = body.parties.map((p) => p.username);
    if (new Set(names).size !== names.length) throw AppError.badRequest("Each party can be added only once");
    if (names.includes(u.username)) throw AppError.badRequest("You are already a party as the author");
    if (body.organizationId && !(await isOrgManager(u.id, body.organizationId))) throw AppError.forbidden("You do not manage that organization");
    const found = await db.select({ id: users.id, username: users.username }).from(users).where(and(inArray(users.username, names), eq(users.status, "ACTIVE")));
    const missing = names.filter((n) => !found.some((f) => f.username === n));
    if (missing.length) throw AppError.badRequest(`Unknown or inactive user: ${missing.join(", ")}`);
    const row = await db.transaction(async (tx) => {
      const [c] = await tx.insert(contracts).values({ kind: body.kind, title: body.title, body: body.body, createdById: u.id, organizationId: body.organizationId, expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }).returning();
      await tx.insert(contractParties).values([{ contractId: c.id, userId: u.id, partyRole: body.creatorRole }, ...body.parties.map((p) => ({ contractId: c.id, userId: found.find((f) => f.username === p.username)!.id, partyRole: p.role }))]);
      await event(tx, c.id, u.id, "created");
      return c;
    });
    created(res, { id: row.id });
  }),
);

contractsRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const { c, parties, access } = await loadContract(req.params.id as string, u);
    const history = await db
      .select({ action: contractEvents.action, note: contractEvents.note, createdAt: contractEvents.createdAt, actor: users.username })
      .from(contractEvents)
      .leftJoin(users, eq(users.id, contractEvents.actorId))
      .where(eq(contractEvents.contractId, c.id))
      .orderBy(asc(contractEvents.createdAt));
    if (access === "dispute-staff") await audit(db, { action: "contract.staff_view", entityType: "contract", entityId: c.id, req });
    ok(res, { ...shape(c, parties, u.id), history, access });
  }),
);

contractsRouter.patch(
  "/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const { c } = await loadContract(req.params.id as string, u);
    if (c.createdById !== u.id) throw AppError.forbidden("Only the author can edit");
    if (c.status !== "DRAFT") throw AppError.conflict("A sent agreement can't be edited. Cancel it and create a new one.", "NOT_DRAFT");
    const body = parse(createSchema.pick({ title: true, body: true }).partial().extend({ expiresAt: z.string().datetime().nullable().optional() }), req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");
    const { expiresAt, ...rest } = body;
    await db.update(contracts).set({ ...rest, ...(expiresAt !== undefined ? { expiresAt: expiresAt ? new Date(expiresAt) : null } : {}) }).where(eq(contracts.id, c.id));
    await event(db, c.id, u.id, "edited");
    ok(res, { id: c.id });
  }),
);

const consentSchema = z.object({ consent: z.literal(true, { message: "You must confirm the legal notice to continue" }), legalReviewObtained: z.boolean().default(false) });

function acceptanceRecord(req: Parameters<typeof wrap>[0] extends (r: infer R, ...a: never[]) => unknown ? R : never, hash: string, legalReviewObtained: boolean) {
  return { status: "ACCEPTED" as const, respondedAt: new Date(), acceptedHash: hash, consentVersion: CONSENT_VERSION, legalReviewObtained, ipAddress: (req.ip ?? "").slice(0, 64), userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300) };
}

contractsRouter.post(
  "/:id/send",
  wrap(async (req, res) => {
    const u = me(req);
    const { consent: _c, legalReviewObtained } = parse(consentSchema, req.body);
    const { c, parties } = await loadContract(req.params.id as string, u);
    if (c.createdById !== u.id) throw AppError.forbidden("Only the author can send");
    if (c.status !== "DRAFT") throw AppError.conflict("This agreement was already sent", "NOT_DRAFT");
    if (c.expiresAt && c.expiresAt <= new Date()) throw AppError.badRequest("The expiry date has passed; edit it before sending");
    const hash = hashOf(c);
    await db.transaction(async (tx) => {
      await tx.update(contracts).set({ status: "SENT", contentHash: hash, sentAt: new Date() }).where(eq(contracts.id, c.id));
      await tx.update(contractParties).set(acceptanceRecord(req, hash, legalReviewObtained)).where(and(eq(contractParties.contractId, c.id), eq(contractParties.userId, u.id)));
      await event(tx, c.id, u.id, "sent", `Content hash ${hash.slice(0, 12)}…`);
      await audit(tx, { action: "contract.send", entityType: "contract", entityId: c.id, after: { hash }, req });
      await notify(tx, parties.filter((p) => p.p.userId !== u.id).map((p) => p.p.userId), { type: "contract", title: `${u.username} sent you an agreement: ${c.title}`, body: "Review it and respond. It is not legally binding unless you choose to treat it so with legal advice.", link: `/contracts/${c.id}` });
    });
    ok(res, { id: c.id, status: "SENT" });
  }),
);

contractsRouter.post(
  "/:id/respond",
  wrap(async (req, res) => {
    const u = me(req);
    const { accept, ...rest } = parse(z.object({ accept: z.boolean(), consent: z.boolean().optional(), legalReviewObtained: z.boolean().default(false), note: z.string().trim().max(500).optional() }), req.body);
    const { c, mine, parties } = await loadContract(req.params.id as string, u);
    if (!mine) throw AppError.forbidden();
    if (c.status !== "SENT") throw AppError.conflict(c.status === "EXPIRED" ? "This agreement has expired" : "This agreement is not awaiting responses", "NOT_SENT");
    if (mine.p.status !== "PENDING") throw AppError.conflict("You already responded", "ALREADY_RESPONDED");
    if (accept && rest.consent !== true) throw AppError.badRequest("You must confirm the legal notice to accept");
    if (accept && hashOf(c) !== c.contentHash) throw AppError.conflict("The agreement text changed after it was sent. Ask the author to resend it.", "CONTENT_CHANGED");
    await db.transaction(async (tx) => {
      if (accept) await tx.update(contractParties).set(acceptanceRecord(req, c.contentHash!, rest.legalReviewObtained)).where(eq(contractParties.id, mine.p.id));
      else await tx.update(contractParties).set({ status: "DECLINED", respondedAt: new Date() }).where(eq(contractParties.id, mine.p.id));
      const others = parties.filter((p) => p.p.userId !== u.id);
      let next = c.status as string;
      if (!accept) next = "DECLINED";
      else if (others.every((p) => p.p.status === "ACCEPTED")) next = "ACTIVE";
      if (next !== c.status) await tx.update(contracts).set({ status: next as "ACTIVE" | "DECLINED", ...(next === "ACTIVE" ? { activatedAt: new Date() } : { endedAt: new Date() }) }).where(eq(contracts.id, c.id));
      await event(tx, c.id, u.id, accept ? "accepted" : "declined", rest.note);
      await audit(tx, { action: `contract.${accept ? "accept" : "decline"}`, entityType: "contract", entityId: c.id, after: { legalReviewObtained: rest.legalReviewObtained }, req });
      await notify(tx, parties.filter((p) => p.p.userId !== u.id).map((p) => p.p.userId), { type: "contract", title: next === "ACTIVE" ? `Everyone accepted: ${c.title}` : `${u.username} ${accept ? "accepted" : "declined"}: ${c.title}`, link: `/contracts/${c.id}` });
    });
    ok(res, { id: c.id, accepted: accept });
  }),
);

contractsRouter.post(
  "/:id/cancel",
  wrap(async (req, res) => {
    const u = me(req);
    const { note } = parse(z.object({ note: z.string().trim().max(500).optional() }), req.body);
    const { c, mine, parties } = await loadContract(req.params.id as string, u);
    if (!mine) throw AppError.forbidden();
    const authorCan = c.createdById === u.id && (c.status === "DRAFT" || c.status === "SENT");
    const partyCan = c.status === "ACTIVE";
    if (!authorCan && !partyCan) throw AppError.conflict("This agreement can't be cancelled in its current state", "CANNOT_CANCEL");
    await db.transaction(async (tx) => {
      await tx.update(contracts).set({ status: "CANCELLED", endedAt: new Date() }).where(eq(contracts.id, c.id));
      await event(tx, c.id, u.id, c.status === "ACTIVE" ? "terminated" : "cancelled", note);
      await audit(tx, { action: "contract.cancel", entityType: "contract", entityId: c.id, before: { status: c.status }, after: { note }, req });
      await notify(tx, parties.filter((p) => p.p.userId !== u.id && (c.status !== "DRAFT")).map((p) => p.p.userId), { type: "contract", title: `${u.username} ${c.status === "ACTIVE" ? "ended" : "cancelled"}: ${c.title}`, body: note, link: `/contracts/${c.id}` });
    });
    ok(res, { id: c.id, status: "CANCELLED" });
  }),
);
