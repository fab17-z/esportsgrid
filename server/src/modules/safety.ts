import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { env } from "../config/env.js";
import { marketplaceOrders, disputeMessages, disputes, evidenceItems, organizations, reports, riskWarnings, tournaments, uploads, userProfiles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, isUuid, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission, type AuthUser } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { ALLOWED_TYPES, getObject, putObject, sha256, storageMode, validateFile } from "../services/storage.js";

/* =============================== uploads =============================== */
export const uploadsRouter = Router();
uploadsRouter.use(requireAuth);

uploadsRouter.get("/status", wrap(async (_req, res) => ok(res, { enabled: storageMode() !== null, maxBytes: env.UPLOAD_MAX_BYTES, types: ALLOWED_TYPES })));

uploadsRouter.post(
  "/",
  rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }),
  express.raw({ type: ALLOWED_TYPES, limit: env.UPLOAD_MAX_BYTES }),
  wrap(async (req, res) => {
    const u = me(req);
    if (!Buffer.isBuffer(req.body)) throw AppError.badRequest("Send the file as the request body with its content type (PNG, JPEG, WebP or PDF)");
    const mime = String(req.headers["content-type"]).split(";")[0].trim();
    validateFile(req.body, mime);
    const name = typeof req.query.name === "string" ? req.query.name.replace(/[^\w.\- ]/g, "").slice(0, 120) : null;
    const key = await putObject(req.body, mime);
    const [row] = await db.insert(uploads).values({ ownerId: u.id, purpose: "evidence", mimeType: mime, sizeBytes: req.body.length, sha256: sha256(req.body), originalName: name, storageKey: key }).returning();
    created(res, { id: row.id, mimeType: row.mimeType, sizeBytes: row.sizeBytes, originalName: row.originalName });
  }),
);

async function canReadUpload(uploadId: string, user: AuthUser, ownerId: string) {
  if (ownerId === user.id || user.permissions.has("mod:review")) {
    if (ownerId === user.id) return true;
  }
  const ev = await db.select({ disputeId: evidenceItems.disputeId, reportId: evidenceItems.reportId }).from(evidenceItems).where(eq(evidenceItems.uploadId, uploadId));
  if (ev.length === 0) return false;
  if (user.permissions.has("mod:review")) return true; // staff review evidence attached to disputes and reports
  for (const e of ev) {
    if (e.disputeId) {
      const [d] = await db.select().from(disputes).where(eq(disputes.id, e.disputeId));
      if (d && (await disputeRole(d, user)) !== null) return true;
    }
    if (e.reportId) {
      const [r] = await db.select({ reporterId: reports.reporterId }).from(reports).where(eq(reports.id, e.reportId));
      if (r?.reporterId === user.id) return true;
    }
  }
  return false;
}

uploadsRouter.get(
  "/:id/file",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("File");
    const [f] = await db.select().from(uploads).where(eq(uploads.id, id));
    if (!f || !(await canReadUpload(id, me(req), f.ownerId))) throw AppError.notFound("File");
    const buf = await getObject(f.storageKey);
    res.setHeader("Content-Type", f.mimeType);
    res.setHeader("Content-Disposition", `${f.mimeType === "application/pdf" ? "attachment" : "inline"}; filename="${(f.originalName ?? "evidence").replace(/"/g, "")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.send(buf);
  }),
);

/* =============================== disputes =============================== */
export const disputesRouter = Router();
disputesRouter.use(requireAuth);

type DisputeRow = typeof disputes.$inferSelect;

/** REPORTER / RESPONDENT are the two parties; STAFF is platform moderation; null means no access. */
async function disputeRole(d: DisputeRow, user: AuthUser): Promise<"REPORTER" | "RESPONDENT" | "STAFF" | null> {
  if (d.reporterId === user.id) return "REPORTER";
  if (d.againstUserId === user.id) return "RESPONDENT";
  if (d.againstOrganizationId) {
    const [o] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(eq(organizations.id, d.againstOrganizationId));
    if (o?.ownerId === user.id) return "RESPONDENT";
  }
  return user.permissions.has("mod:review") ? "STAFF" : null;
}

async function loadDispute(id: string, user: AuthUser) {
  if (!isUuid(id)) throw AppError.notFound("Dispute");
  const [d] = await db.select().from(disputes).where(eq(disputes.id, id));
  if (!d) throw AppError.notFound("Dispute");
  const role = await disputeRole(d, user);
  if (!role) throw AppError.notFound("Dispute");
  return { d, role };
}

async function partyIds(d: DisputeRow) {
  const ids = [d.reporterId];
  if (d.againstUserId) ids.push(d.againstUserId);
  if (d.againstOrganizationId) {
    const [o] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(eq(organizations.id, d.againstOrganizationId));
    if (o) ids.push(o.ownerId);
  }
  return [...new Set(ids)];
}

const CATEGORIES = ["PRIZE_PAYMENT", "RESULT_DISPUTE", "CONTRACT_BREACH", "CHEATING", "HARASSMENT", "MARKETPLACE_ORDER", "OTHER"] as const;
const createDispute = z.object({
  category: z.enum(CATEGORIES),
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(20, "Describe what happened in at least 20 characters").max(4000),
  againstUsername: z.string().trim().toLowerCase().min(3).optional(),
  againstOrganizationId: z.string().uuid().optional(),
  tournamentId: z.string().uuid().optional(),
  contractId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
});

disputesRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(createDispute, req.body);
    let orderCounterparty: string | undefined;
    if (body.orderId) {
      const [o] = await db.select({ buyerId: marketplaceOrders.buyerId, sellerId: marketplaceOrders.sellerId, status: marketplaceOrders.status }).from(marketplaceOrders).where(eq(marketplaceOrders.id, body.orderId));
      if (!o || (o.buyerId !== u.id && o.sellerId !== u.id)) throw AppError.badRequest("You can only dispute your own orders");
      if (o.status === "REQUESTED" || o.status === "DECLINED" || o.status === "CANCELLED") throw AppError.badRequest("Only accepted, delivered or completed orders can be disputed");
      orderCounterparty = o.buyerId === u.id ? o.sellerId : o.buyerId;
    }
    if (!body.againstUsername && !body.againstOrganizationId && !orderCounterparty) throw AppError.badRequest("Say who the dispute is against (a player or an organization)");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(disputes).where(and(eq(disputes.reporterId, u.id), inArray(disputes.status, ["OPEN", "UNDER_REVIEW", "APPEALED"])));
    if (n >= 5) throw AppError.conflict("You have 5 open disputes. Wait for a resolution before opening another.", "TOO_MANY_OPEN");
    let againstUserId: string | undefined = orderCounterparty;
    if (body.againstUsername && !orderCounterparty) {
      const [t] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.againstUsername));
      if (!t) throw AppError.badRequest("That username does not exist");
      if (t.id === u.id) throw AppError.badRequest("You cannot open a dispute against yourself");
      againstUserId = t.id;
    }
    if (body.againstOrganizationId) {
      const [o] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(and(eq(organizations.id, body.againstOrganizationId), isNull(organizations.deletedAt)));
      if (!o) throw AppError.badRequest("That organization does not exist");
      if (o.ownerId === u.id) throw AppError.badRequest("You cannot open a dispute against your own organization");
    }
    if (body.tournamentId) {
      const [t] = await db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, body.tournamentId));
      if (!t) throw AppError.badRequest("That tournament does not exist");
    }
    if (body.contractId) {
      const ok2 = await db.execute(sql`select 1 from contract_parties where contract_id = ${body.contractId} and user_id = ${u.id}`);
      if (!ok2.rows.length) throw AppError.badRequest("You can only link agreements you are a party to");
    }
    const row = await db.transaction(async (tx) => {
      const [d] = await tx.insert(disputes).values({ reporterId: u.id, againstUserId, againstOrganizationId: body.againstOrganizationId, tournamentId: body.tournamentId, contractId: body.contractId, orderId: body.orderId, category: body.category, title: body.title, description: body.description }).returning();
      if (body.orderId) await tx.update(marketplaceOrders).set({ status: "DISPUTED" }).where(and(eq(marketplaceOrders.id, body.orderId), inArray(marketplaceOrders.status, ["ACCEPTED", "DELIVERED", "COMPLETED"])));
      await audit(tx, { action: "dispute.open", entityType: "dispute", entityId: d.id, after: { category: d.category, against: body.againstUsername ?? body.againstOrganizationId }, req });
      await notify(tx, (await partyIds(d)).filter((x) => x !== u.id), { type: "dispute", title: `A dispute was opened involving you: ${d.title}`, body: "You can respond and add evidence. A moderator will review it.", link: `/disputes/${d.id}` });
      return d;
    });
    created(res, { id: row.id });
  }),
);

disputesRouter.get(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const rows = await db
      .select({ d: disputes, org: organizations.ownerId })
      .from(disputes)
      .leftJoin(organizations, eq(organizations.id, disputes.againstOrganizationId))
      .where(or(eq(disputes.reporterId, u.id), eq(disputes.againstUserId, u.id), eq(organizations.ownerId, u.id)))
      .orderBy(desc(disputes.updatedAt));
    ok(res, rows.map(({ d }) => ({ id: d.id, category: d.category, title: d.title, status: d.status, createdAt: d.createdAt, updatedAt: d.updatedAt, myRole: d.reporterId === u.id ? "REPORTER" : "RESPONDENT" })));
  }),
);

disputesRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const u = me(req);
    const { d, role } = await loadDispute(req.params.id as string, u);
    const isStaff = role === "STAFF";
    const names = await db.select({ id: users.id, username: users.username, displayName: userProfiles.displayName }).from(users).innerJoin(userProfiles, eq(userProfiles.userId, users.id)).where(inArray(users.id, [d.reporterId, ...(d.againstUserId ? [d.againstUserId] : []), ...(d.assignedToId ? [d.assignedToId] : [])]));
    const who = (id: string | null) => names.find((n) => n.id === id);
    const msgs = await db
      .select({ m: disputeMessages, username: users.username })
      .from(disputeMessages)
      .innerJoin(users, eq(users.id, disputeMessages.authorId))
      .where(and(eq(disputeMessages.disputeId, d.id), isStaff ? undefined : sql`${disputeMessages.kind} <> 'INTERNAL_NOTE'`))
      .orderBy(asc(disputeMessages.createdAt));
    const evidence = await db
      .select({ e: evidenceItems, username: users.username, mime: uploads.mimeType, size: uploads.sizeBytes, fname: uploads.originalName })
      .from(evidenceItems)
      .innerJoin(users, eq(users.id, evidenceItems.submittedById))
      .leftJoin(uploads, eq(uploads.id, evidenceItems.uploadId))
      .where(eq(evidenceItems.disputeId, d.id))
      .orderBy(asc(evidenceItems.createdAt));
    const org = d.againstOrganizationId ? (await db.select({ name: organizations.name, slug: organizations.slug }).from(organizations).where(eq(organizations.id, d.againstOrganizationId)))[0] : null;
    const closed = d.status === "RESOLVED" || d.status === "REJECTED";
    ok(res, {
      id: d.id, category: d.category, title: d.title, description: d.description, status: d.status, resolution: d.resolution, resolvedAt: d.resolvedAt, createdAt: d.createdAt, appealCount: d.appealCount, contractId: d.contractId, tournamentId: d.tournamentId,
      myRole: role, reporter: who(d.reporterId)?.username, against: who(d.againstUserId)?.username ?? null, againstOrganization: org, assignedTo: isStaff || d.assignedToId ? who(d.assignedToId)?.username ?? null : null,
      canAppeal: !isStaff && closed && d.appealCount < 1 && !!d.resolvedAt && Date.now() - d.resolvedAt.getTime() < 14 * 86_400_000,
      canPost: d.status !== "RESOLVED" && d.status !== "REJECTED",
      messages: msgs.map((x) => ({ id: x.m.id, kind: x.m.kind, body: x.m.body, author: x.username, createdAt: x.m.createdAt })),
      evidence: evidence.map((x) => ({ id: x.e.id, url: x.e.url, description: x.e.description, uploadId: x.e.uploadId, fileName: x.fname, mimeType: x.mime, sizeBytes: x.size, by: x.username, createdAt: x.e.createdAt })),
    });
  }),
);

disputesRouter.post(
  "/:id/messages",
  wrap(async (req, res) => {
    const u = me(req);
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
    const { d, role } = await loadDispute(req.params.id as string, u);
    if (role === "STAFF" && d.assignedToId !== u.id) throw AppError.forbidden("Only the assigned moderator can post in this dispute");
    if (d.status === "RESOLVED" || d.status === "REJECTED") throw AppError.conflict("This dispute is closed. You can appeal the decision.", "DISPUTE_CLOSED");
    const [m] = await db.insert(disputeMessages).values({ disputeId: d.id, authorId: u.id, body }).returning();
    await db.update(disputes).set({ updatedAt: new Date() }).where(eq(disputes.id, d.id));
    await notify(db, [...(await partyIds(d)), ...(d.assignedToId ? [d.assignedToId] : [])].filter((x) => x !== u.id), { type: "dispute", title: `New message in dispute: ${d.title}`, link: `/disputes/${d.id}` });
    created(res, { id: m.id });
  }),
);

const evidenceSchema = z.object({ url: z.string().trim().url().max(500).optional(), description: z.string().trim().max(1000).optional(), uploadId: z.string().uuid().optional() }).refine((v) => v.url || v.description || v.uploadId, { message: "Add a link, a description or a file" });

disputesRouter.post(
  "/:id/evidence",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(evidenceSchema, req.body);
    const { d, role } = await loadDispute(req.params.id as string, u);
    if (role === "STAFF") throw AppError.forbidden("Only the parties add evidence");
    if (d.status === "RESOLVED" || d.status === "REJECTED") throw AppError.conflict("This dispute is closed", "DISPUTE_CLOSED");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(evidenceItems).where(eq(evidenceItems.disputeId, d.id));
    if (n >= 30) throw AppError.conflict("This dispute has the maximum amount of evidence", "TOO_MANY");
    if (body.uploadId) {
      const [f] = await db.select({ ownerId: uploads.ownerId }).from(uploads).where(eq(uploads.id, body.uploadId));
      if (!f || f.ownerId !== u.id) throw AppError.badRequest("That file was not uploaded by you");
    }
    const [e] = await db.insert(evidenceItems).values({ disputeId: d.id, submittedById: u.id, ...body }).returning();
    await notify(db, [...(await partyIds(d)), ...(d.assignedToId ? [d.assignedToId] : [])].filter((x) => x !== u.id), { type: "dispute", title: `New evidence in dispute: ${d.title}`, link: `/disputes/${d.id}` });
    created(res, { id: e.id });
  }),
);

disputesRouter.post(
  "/:id/appeal",
  wrap(async (req, res) => {
    const u = me(req);
    const { message } = parse(z.object({ message: z.string().trim().min(20, "Explain why the decision should be reviewed (20+ characters)").max(2000) }), req.body);
    const { d, role } = await loadDispute(req.params.id as string, u);
    if (role === "STAFF") throw AppError.forbidden();
    if (d.status !== "RESOLVED" && d.status !== "REJECTED") throw AppError.conflict("Only decided disputes can be appealed", "NOT_DECIDED");
    if (d.appealCount >= 1) throw AppError.conflict("A dispute can be appealed once", "ALREADY_APPEALED");
    if (!d.resolvedAt || Date.now() - d.resolvedAt.getTime() > 14 * 86_400_000) throw AppError.conflict("The 14-day appeal window has passed", "APPEAL_WINDOW_CLOSED");
    await db.transaction(async (tx) => {
      // The appeal goes back to the queue unassigned; the original decision-maker cannot take it (see assign).
      await tx.update(disputes).set({ status: "APPEALED", appealCount: d.appealCount + 1, assignedToId: null }).where(eq(disputes.id, d.id));
      await tx.insert(disputeMessages).values({ disputeId: d.id, authorId: u.id, kind: "APPEAL", body: message });
      await audit(tx, { action: "dispute.appeal", entityType: "dispute", entityId: d.id, after: { by: u.id }, req });
      await notify(tx, (await partyIds(d)).filter((x) => x !== u.id), { type: "dispute", title: `The decision was appealed: ${d.title}`, link: `/disputes/${d.id}` });
    });
    ok(res, { id: d.id, status: "APPEALED" });
  }),
);

/* =============================== reports =============================== */
export const reportsRouter = Router();
reportsRouter.use(requireAuth);

const reportSchema = z.object({
  targetUsername: z.string().trim().toLowerCase().min(3).optional(),
  targetOrganizationId: z.string().uuid().optional(),
  targetTournamentId: z.string().uuid().optional(),
  category: z.enum(["SCAM", "FAKE_PRIZE", "IMPERSONATION", "CHEATING", "HARASSMENT", "OTHER"]),
  description: z.string().trim().min(20, "Describe what happened in at least 20 characters").max(3000),
  evidenceUrls: z.array(z.string().trim().url().max(500)).max(5).default([]),
  uploadIds: z.array(z.string().uuid()).max(5).default([]),
});

reportsRouter.post(
  "/",
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(reportSchema, req.body);
    const targets = [body.targetUsername, body.targetOrganizationId, body.targetTournamentId].filter(Boolean).length;
    if (targets !== 1) throw AppError.badRequest("Report exactly one account, organization or tournament");
    if (body.evidenceUrls.length + body.uploadIds.length === 0) throw AppError.badRequest("Reports must include evidence: add at least one link or file");
    const [{ today }] = await db.select({ today: sql<number>`count(*)::int` }).from(reports).where(and(eq(reports.reporterId, u.id), sql`${reports.createdAt} > now() - interval '24 hours'`));
    if (today >= 10) throw AppError.conflict("You have reached today's report limit", "REPORT_LIMIT");
    let targetUserId: string | undefined;
    if (body.targetUsername) {
      const [t] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.targetUsername));
      if (!t) throw AppError.badRequest("That username does not exist");
      if (t.id === u.id) throw AppError.badRequest("You cannot report yourself");
      targetUserId = t.id;
    }
    if (body.targetOrganizationId) {
      const [o] = await db.select({ ownerId: organizations.ownerId }).from(organizations).where(and(eq(organizations.id, body.targetOrganizationId), isNull(organizations.deletedAt)));
      if (!o) throw AppError.badRequest("That organization does not exist");
      if (o.ownerId === u.id) throw AppError.badRequest("You cannot report your own organization");
    }
    if (body.targetTournamentId) {
      const [t] = await db.select({ organizerId: tournaments.organizerId }).from(tournaments).where(eq(tournaments.id, body.targetTournamentId));
      if (!t) throw AppError.badRequest("That tournament does not exist");
      if (t.organizerId === u.id) throw AppError.badRequest("You cannot report your own tournament");
    }
    const [dup] = await db
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.reporterId, u.id), inArray(reports.status, ["PENDING", "REVIEWING", "ESCALATED"]), targetUserId ? eq(reports.targetUserId, targetUserId) : body.targetOrganizationId ? eq(reports.targetOrganizationId, body.targetOrganizationId) : eq(reports.targetTournamentId, body.targetTournamentId!)));
    if (dup) throw AppError.conflict("You already have an open report about this. Add more evidence there.", "DUPLICATE_REPORT");
    if (body.uploadIds.length) {
      const own = await db.select({ id: uploads.id }).from(uploads).where(and(inArray(uploads.id, body.uploadIds), eq(uploads.ownerId, u.id)));
      if (own.length !== body.uploadIds.length) throw AppError.badRequest("A file was not uploaded by you");
    }
    const row = await db.transaction(async (tx) => {
      const [r] = await tx.insert(reports).values({ reporterId: u.id, targetUserId, targetOrganizationId: body.targetOrganizationId, targetTournamentId: body.targetTournamentId, category: body.category, description: body.description }).returning();
      await tx.insert(evidenceItems).values([...body.evidenceUrls.map((url) => ({ reportId: r.id, submittedById: u.id, url })), ...body.uploadIds.map((uploadId) => ({ reportId: r.id, submittedById: u.id, uploadId }))]);
      await audit(tx, { action: "report.create", entityType: "report", entityId: r.id, after: { category: r.category }, req });
      return r;
    });
    created(res, { id: row.id });
  }),
);

/** Reporters see the outcome of their reports, never internal moderator notes. The reported party never sees who reported. */
reportsRouter.get(
  "/mine",
  wrap(async (req, res) => {
    const rows = await db.select().from(reports).where(eq(reports.reporterId, me(req).id)).orderBy(desc(reports.createdAt));
    ok(res, rows.map((r) => ({ id: r.id, category: r.category, status: r.status, outcome: r.status === "ACTION_TAKEN" ? "Action was taken" : r.status === "DISMISSED" ? "No action was needed" : null, createdAt: r.createdAt })));
  }),
);

/* ======================= moderation (staff queues) ======================= */
export const safetyModerationRouter = Router();
safetyModerationRouter.use(requirePermission("mod:review"));

safetyModerationRouter.get(
  "/disputes",
  wrap(async (req, res) => {
    const status = z.enum(["OPEN", "UNDER_REVIEW", "RESOLVED", "REJECTED", "APPEALED"]).optional().parse(req.query.status || undefined);
    const rows = await db
      .select({ d: disputes, reporter: users.username })
      .from(disputes)
      .innerJoin(users, eq(users.id, disputes.reporterId))
      .where(status ? eq(disputes.status, status) : inArray(disputes.status, ["OPEN", "UNDER_REVIEW", "APPEALED"]))
      .orderBy(asc(sql`case when ${disputes.status} = 'APPEALED' then 0 else 1 end`), asc(disputes.createdAt))
      .limit(100);
    ok(res, rows.map(({ d, reporter }) => ({ id: d.id, title: d.title, category: d.category, status: d.status, reporter, assignedToId: d.assignedToId, mine: d.assignedToId === me(req).id, createdAt: d.createdAt, appealCount: d.appealCount })));
  }),
);

safetyModerationRouter.post(
  "/disputes/:id/assign",
  wrap(async (req, res) => {
    const u = me(req);
    const { d } = await loadDispute(req.params.id as string, u);
    if (d.reporterId === u.id || d.againstUserId === u.id) throw AppError.forbidden("You are a party to this dispute and cannot moderate it");
    if (d.status !== "OPEN" && d.status !== "APPEALED") throw AppError.conflict("This dispute is not waiting for a moderator", "NOT_ASSIGNABLE");
    // Appeals need a different pair of eyes than the original decision.
    if (d.status === "APPEALED" && d.resolvedById === u.id) throw AppError.forbidden("An appeal must be reviewed by a different moderator than the one who decided it");
    const r = await db.update(disputes).set({ assignedToId: u.id, status: "UNDER_REVIEW" }).where(and(eq(disputes.id, d.id), inArray(disputes.status, ["OPEN", "APPEALED"]))).returning({ id: disputes.id });
    if (!r.length) throw AppError.conflict("Another moderator just took this dispute", "ALREADY_ASSIGNED");
    await audit(db, { action: "dispute.assign", entityType: "dispute", entityId: d.id, after: { moderator: u.id }, req });
    await notify(db, await partyIds(d), { type: "dispute", title: `A moderator is reviewing your dispute: ${d.title}`, link: `/disputes/${d.id}` });
    ok(res, { id: d.id, status: "UNDER_REVIEW" });
  }),
);

safetyModerationRouter.post(
  "/disputes/:id/note",
  wrap(async (req, res) => {
    const u = me(req);
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
    const { d } = await loadDispute(req.params.id as string, u);
    if (d.assignedToId !== u.id) throw AppError.forbidden("Only the assigned moderator can add notes");
    await db.insert(disputeMessages).values({ disputeId: d.id, authorId: u.id, kind: "INTERNAL_NOTE", body });
    ok(res, { id: d.id });
  }),
);

safetyModerationRouter.post(
  "/disputes/:id/resolve",
  wrap(async (req, res) => {
    const u = me(req);
    const { outcome, resolution } = parse(z.object({ outcome: z.enum(["RESOLVED", "REJECTED"]), resolution: z.string().trim().min(20, "Explain the decision in at least 20 characters").max(3000) }), req.body);
    const { d } = await loadDispute(req.params.id as string, u);
    if (d.assignedToId !== u.id) throw AppError.forbidden("Only the assigned moderator can decide");
    if (d.status !== "UNDER_REVIEW") throw AppError.conflict("This dispute is not under review", "NOT_UNDER_REVIEW");
    await db.transaction(async (tx) => {
      await tx.update(disputes).set({ status: outcome, resolution, resolvedById: u.id, resolvedAt: new Date() }).where(eq(disputes.id, d.id));
      await tx.insert(disputeMessages).values({ disputeId: d.id, authorId: u.id, kind: "DECISION", body: resolution });
      await audit(tx, { action: "dispute.resolve", entityType: "dispute", entityId: d.id, before: { status: d.status }, after: { outcome, appeal: d.appealCount > 0 }, req });
      await notify(tx, await partyIds(d), { type: "dispute", title: `Decision on your dispute: ${d.title}`, body: `${outcome === "RESOLVED" ? "Resolved" : "Not upheld"}. ${d.appealCount < 1 ? "You can appeal within 14 days." : ""}`.trim(), link: `/disputes/${d.id}` });
    });
    ok(res, { id: d.id, status: outcome });
  }),
);

safetyModerationRouter.get(
  "/reports",
  wrap(async (req, res) => {
    const status = z.enum(["PENDING", "REVIEWING", "ESCALATED", "ACTION_TAKEN", "DISMISSED"]).optional().parse(req.query.status || undefined);
    const rows = await db
      .select({ r: reports, reporter: users.username, tUser: sql<string | null>`tu.username`, tOrg: organizations.name, tTour: tournaments.title })
      .from(reports)
      .innerJoin(users, eq(users.id, reports.reporterId))
      .leftJoin(sql`users tu`, sql`tu.id = ${reports.targetUserId}`)
      .leftJoin(organizations, eq(organizations.id, reports.targetOrganizationId))
      .leftJoin(tournaments, eq(tournaments.id, reports.targetTournamentId))
      .where(status ? eq(reports.status, status) : inArray(reports.status, ["PENDING", "REVIEWING", "ESCALATED"]))
      .orderBy(asc(sql`case when ${reports.status} = 'ESCALATED' then 0 else 1 end`), asc(reports.createdAt))
      .limit(100);
    const ids = rows.map((x) => x.r.id);
    const ev = ids.length ? await db.select({ e: evidenceItems, mime: uploads.mimeType, fname: uploads.originalName }).from(evidenceItems).leftJoin(uploads, eq(uploads.id, evidenceItems.uploadId)).where(inArray(evidenceItems.reportId, ids)) : [];
    ok(res, rows.map((x) => ({ id: x.r.id, category: x.r.category, description: x.r.description, status: x.r.status, decision: x.r.decision, moderatorNote: x.r.moderatorNote, createdAt: x.r.createdAt, reporter: x.reporter, target: x.tUser ? `@${x.tUser}` : x.tOrg ?? x.tTour, targetType: x.tUser ? "USER" : x.tOrg ? "ORGANIZATION" : "TOURNAMENT", evidence: ev.filter((e) => e.e.reportId === x.r.id).map((e) => ({ id: e.e.id, url: e.e.url, uploadId: e.e.uploadId, fileName: e.fname, mimeType: e.mime })) })));
  }),
);

const decideSchema = z.object({
  decision: z.enum(["DISMISS", "WARN", "RECOMMEND_RESTRICTION", "RESTRICT"]),
  note: z.string().trim().min(10, "Record your reasoning (10+ characters)").max(2000),
  warningMessage: z.string().trim().min(10).max(300).optional(),
});

safetyModerationRouter.post(
  "/reports/:id/decide",
  wrap(async (req, res) => {
    const u = me(req);
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Report");
    const body = parse(decideSchema, req.body);
    const [r] = await db.select().from(reports).where(eq(reports.id, id));
    if (!r) throw AppError.notFound("Report");
    if (r.status === "ACTION_TAKEN" || r.status === "DISMISSED") throw AppError.conflict("This report was already decided", "ALREADY_DECIDED");
    if (r.targetUserId === u.id || r.reporterId === u.id) throw AppError.forbidden("You cannot decide a report you are involved in");
    // Tournament reports act on the organizer.
    let targetUserId = r.targetUserId;
    if (!targetUserId && r.targetTournamentId) targetUserId = (await db.select({ o: tournaments.organizerId }).from(tournaments).where(eq(tournaments.id, r.targetTournamentId)))[0]?.o ?? null;
    let orgOwnerId: string | null = null;
    if (r.targetOrganizationId) orgOwnerId = (await db.select({ o: organizations.ownerId }).from(organizations).where(eq(organizations.id, r.targetOrganizationId)))[0]?.o ?? null;
    if (body.decision === "WARN" && !body.warningMessage) throw AppError.badRequest("Write the public warning message");
    if (body.decision === "RESTRICT" && !u.permissions.has("admin:users")) throw AppError.forbidden("Only a super administrator can restrict an account. Use “Recommend restriction” to escalate.");
    if (body.decision === "RESTRICT" && !targetUserId) throw AppError.badRequest("Organizations cannot be restricted directly. Issue a warning or restrict the owner after review.");

    await db.transaction(async (tx) => {
      const base = { moderatorId: u.id, moderatorNote: body.note, decidedAt: new Date() };
      if (body.decision === "DISMISS") await tx.update(reports).set({ ...base, status: "DISMISSED", decision: "DISMISSED" }).where(eq(reports.id, id));
      if (body.decision === "RECOMMEND_RESTRICTION") await tx.update(reports).set({ moderatorId: u.id, moderatorNote: body.note, status: "ESCALATED", decision: "RESTRICTION_RECOMMENDED" }).where(eq(reports.id, id));
      if (body.decision === "WARN") {
        await tx.update(reports).set({ ...base, status: "ACTION_TAKEN", decision: "WARNING_ISSUED" }).where(eq(reports.id, id));
        await tx.insert(riskWarnings).values({ targetUserId: r.targetOrganizationId ? null : targetUserId, targetOrganizationId: r.targetOrganizationId, message: body.warningMessage!, reportId: id, createdById: u.id });
        await notify(tx, [orgOwnerId ?? targetUserId].filter((x): x is string => !!x), { type: "warning", title: "A warning was added after a moderation review", body: body.warningMessage, link: "/trust" });
      }
      if (body.decision === "RESTRICT") {
        const [t] = await tx.select({ status: users.status }).from(users).where(eq(users.id, targetUserId!));
        await tx.update(users).set({ status: "SUSPENDED", tokenVersion: sql`${users.tokenVersion} + 1` }).where(eq(users.id, targetUserId!));
        await tx.update(reports).set({ ...base, status: "ACTION_TAKEN", decision: "ACCOUNT_RESTRICTED" }).where(eq(reports.id, id));
        await audit(tx, { action: "user.restrict", entityType: "user", entityId: targetUserId!, before: { status: t?.status }, after: { status: "SUSPENDED", reportId: id }, req });
      }
      await audit(tx, { action: `report.${body.decision.toLowerCase()}`, entityType: "report", entityId: id, after: { note: body.note, target: targetUserId ?? r.targetOrganizationId }, req });
      if (body.decision !== "RECOMMEND_RESTRICTION") await notify(tx, [r.reporterId], { type: "report", title: body.decision === "DISMISS" ? "Your report was reviewed; no action was needed" : "Your report was reviewed and action was taken", link: "/reports" });
    });
    ok(res, { id, decision: body.decision });
  }),
);

safetyModerationRouter.delete(
  "/risk-warnings/:id",
  wrap(async (req, res) => {
    const id = req.params.id as string;
    if (!isUuid(id)) throw AppError.notFound("Warning");
    const r = await db.update(riskWarnings).set({ active: false }).where(and(eq(riskWarnings.id, id), eq(riskWarnings.active, true))).returning({ id: riskWarnings.id });
    if (!r.length) throw AppError.notFound("Warning");
    await audit(db, { action: "risk_warning.revoke", entityType: "risk_warning", entityId: id, req });
    ok(res, { id });
  }),
);
