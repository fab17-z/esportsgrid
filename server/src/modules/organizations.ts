import { and, desc, eq, ilike, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { organizationMembers, organizations, roles, teams, tournaments, userRoles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, isUuid, ok, paginationSchema, parse, randomSuffix, slugify, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";

export const organizationsRouter = Router();

const orgSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(1000).nullable().optional(),
  website: z.string().trim().url().max(300).nullable().optional(),
  contactEmail: z.string().trim().email().max(255).nullable().optional(),
});

async function orgOr404(idOrSlug: string) {
  const [o] = await db
    .select()
    .from(organizations)
    .where(and(isUuid(idOrSlug) ? eq(organizations.id, idOrSlug) : eq(organizations.slug, idOrSlug), isNull(organizations.deletedAt)));
  if (!o) throw AppError.notFound("Organization");
  return o;
}

organizationsRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const verifiedOnly = req.query.verified === "true";
    const mine = req.query.mine === "true" && req.user;
    const where = and(
      isNull(organizations.deletedAt),
      q ? ilike(organizations.name, `%${escapeLike(q)}%`) : undefined,
      verifiedOnly ? eq(organizations.verificationStatus, "VERIFIED") : undefined,
      mine ? eq(organizations.ownerId, req.user!.id) : undefined,
    );
    const rows = await db
      .select({
        id: organizations.id,
        slug: organizations.slug,
        name: organizations.name,
        description: organizations.description,
        verificationStatus: organizations.verificationStatus,
        teamCount: sql<number>`(select count(*)::int from teams t where t.organization_id = ${organizations.id} and t.deleted_at is null)`,
      })
      .from(organizations)
      .where(where)
      .orderBy(desc(organizations.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(organizations).where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);

organizationsRouter.post(
  "/",
  requirePermission("org:create"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(orgSchema, req.body);
    const slug = `${slugify(body.name)}-${randomSuffix()}`;
    const org = await db.transaction(async (tx) => {
      const [o] = await tx
        .insert(organizations)
        .values({ ...body, slug, ownerId: u.id, description: body.description ?? null, website: body.website ?? null, contactEmail: body.contactEmail ?? null })
        .returning();
      await tx.insert(organizationMembers).values({ organizationId: o.id, userId: u.id, role: "OWNER" });
      const grant = await tx.select().from(roles).where(sql`${roles.key} in ('ORG_OWNER', 'ORGANIZER')`);
      for (const r of grant) await tx.insert(userRoles).values({ userId: u.id, roleId: r.id }).onConflictDoNothing();
      await audit(tx, { action: "organization.create", entityType: "organization", entityId: o.id, after: o, req });
      return o;
    });
    created(res, org);
  }),
);

organizationsRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const org = await orgOr404((req.params.id as string));
    const orgTeams = await db
      .select({ id: teams.id, name: teams.name, tag: teams.tag, isRecruiting: teams.isRecruiting })
      .from(teams)
      .where(and(eq(teams.organizationId, org.id), isNull(teams.deletedAt)));
    const orgTournaments = await db
      .select({ id: tournaments.id, slug: tournaments.slug, title: tournaments.title, status: tournaments.status, startsAt: tournaments.startsAt, prizePoolBdt: tournaments.prizePoolBdt })
      .from(tournaments)
      .where(and(eq(tournaments.organizationId, org.id), isNull(tournaments.deletedAt), sql`${tournaments.status} <> 'DRAFT'`))
      .orderBy(desc(tournaments.startsAt))
      .limit(20);
    const [owner] = await db.select({ username: users.username }).from(users).where(eq(users.id, org.ownerId));
    const isOwner = req.user?.id === org.ownerId;
    const { ownerId: _o, verificationNote, ...pub } = org;
    ok(res, { ...pub, verificationNote: isOwner ? verificationNote : null, ownerUsername: owner?.username, isOwner, teams: orgTeams, tournaments: orgTournaments });
  }),
);

organizationsRouter.patch(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const org = await orgOr404((req.params.id as string));
    if (org.ownerId !== u.id && !u.permissions.has("admin:orgs")) throw AppError.forbidden("Only the owner can edit this organization");
    const body = parse(orgSchema.partial(), req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");
    const [updated] = await db.update(organizations).set(body).where(eq(organizations.id, org.id)).returning();
    await audit(db, { action: "organization.update", entityType: "organization", entityId: org.id, before: org, after: updated, req });
    ok(res, updated);
  }),
);

organizationsRouter.post(
  "/:id/verification",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const org = await orgOr404((req.params.id as string));
    if (org.ownerId !== u.id) throw AppError.forbidden("Only the owner can request verification");
    if (org.verificationStatus === "VERIFIED") throw AppError.conflict("Already verified", "ALREADY_VERIFIED");
    if (org.verificationStatus === "PENDING") throw AppError.conflict("A verification request is already pending", "ALREADY_PENDING");
    const { note } = parse(z.object({ note: z.string().trim().min(10, "Describe your organization (at least 10 characters)").max(1000) }), req.body);

    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ verificationStatus: "PENDING", verificationNote: note }).where(eq(organizations.id, org.id));
      const admins = await tx
        .select({ id: userRoles.userId })
        .from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .where(eq(roles.key, "SUPER_ADMIN"));
      await notify(tx, admins.map((a) => a.id), {
        type: "admin",
        title: `Verification requested: ${org.name}`,
        link: "/admin/organizations",
      });
      await audit(tx, { action: "organization.verification_requested", entityType: "organization", entityId: org.id, after: { note }, req });
    });
    ok(res, { status: "PENDING" });
  }),
);
