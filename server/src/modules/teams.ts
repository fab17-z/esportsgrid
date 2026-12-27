import { and, desc, eq, ilike, inArray, isNull, ne, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import {
  registrationMembers,
  roles,
  teamInvites,
  teamMembers,
  teams,
  tournamentRegistrations,
  tournaments,
  userProfiles,
  userRoles,
  users,
} from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { created, escapeLike, ok, paginationSchema, parse, wrap } from "../lib/http.js";
import { me, requireAuth, requirePermission } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify } from "../services/notify.js";

export const teamsRouter = Router();

const MAX_ROSTER = 10;

const teamSchema = z.object({
  name: z.string().trim().min(3).max(60),
  tag: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "2-6 letters or numbers"),
  description: z.string().trim().max(500).nullable().optional(),
  isRecruiting: z.boolean().optional(),
});

async function teamOr404(id: string) {
  const [t] = await db
    .select()
    .from(teams)
    .where(and(eq(teams.id, id), isNull(teams.deletedAt)));
  if (!t) throw AppError.notFound("Team");
  return t;
}

const requireCaptain = (team: { captainId: string }, userId: string, admin = false) => {
  if (team.captainId !== userId && !admin) throw AppError.forbidden("Only the team captain can do this");
};

const memberCount = sql<number>`(select count(*)::int from team_members tm where tm.team_id = ${teams.id})`;

teamsRouter.get(
  "/",
  wrap(async (req, res) => {
    const { page, pageSize } = parse(paginationSchema, req.query);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const recruiting = req.query.recruiting === "true";
    const where = and(
      isNull(teams.deletedAt),
      q ? ilike(teams.name, `%${escapeLike(q)}%`) : undefined,
      recruiting ? eq(teams.isRecruiting, true) : undefined,
    );
    const rows = await db
      .select({
        id: teams.id,
        name: teams.name,
        tag: teams.tag,
        description: teams.description,
        isRecruiting: teams.isRecruiting,
        memberCount,
        captain: userProfiles.displayName,
      })
      .from(teams)
      .innerJoin(userProfiles, eq(userProfiles.userId, teams.captainId))
      .where(where)
      .orderBy(desc(teams.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(teams).where(where);
    ok(res, rows, { page, pageSize, total });
  }),
);

teamsRouter.get(
  "/mine",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await db
      .select({
        id: teams.id,
        name: teams.name,
        tag: teams.tag,
        isRecruiting: teams.isRecruiting,
        myRole: teamMembers.role,
        memberCount,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.userId, me(req).id), isNull(teams.deletedAt)))
      .orderBy(teams.name);
    ok(res, rows);
  }),
);

teamsRouter.get(
  "/invites/mine",
  requireAuth,
  wrap(async (req, res) => {
    const rows = await db
      .select({
        id: teamInvites.id,
        createdAt: teamInvites.createdAt,
        team: { id: teams.id, name: teams.name, tag: teams.tag },
        invitedBy: userProfiles.displayName,
      })
      .from(teamInvites)
      .innerJoin(teams, eq(teams.id, teamInvites.teamId))
      .innerJoin(userProfiles, eq(userProfiles.userId, teamInvites.invitedById))
      .where(and(eq(teamInvites.inviteeId, me(req).id), eq(teamInvites.status, "PENDING"), isNull(teams.deletedAt)))
      .orderBy(desc(teamInvites.createdAt));
    ok(res, rows);
  }),
);

teamsRouter.post(
  "/invites/:inviteId/respond",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const { accept } = parse(z.object({ accept: z.boolean() }), req.body);
    const result = await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(teamInvites)
        .where(and(eq(teamInvites.id, (req.params.inviteId as string)), eq(teamInvites.inviteeId, u.id), eq(teamInvites.status, "PENDING")));
      if (!inv) throw AppError.notFound("Invitation");
      const [team] = await tx.select().from(teams).where(and(eq(teams.id, inv.teamId), isNull(teams.deletedAt)));
      if (!team) throw AppError.notFound("Team");

      if (accept) {
        await tx.execute(sql`select id from teams where id = ${team.id} for update`);
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(teamMembers).where(eq(teamMembers.teamId, team.id));
        if (n >= MAX_ROSTER) throw AppError.conflict("This team's roster is full", "ROSTER_FULL");
        await tx.insert(teamMembers).values({ teamId: team.id, userId: u.id, role: "PLAYER" }).onConflictDoNothing();
      }
      await tx
        .update(teamInvites)
        .set({ status: accept ? "ACCEPTED" : "DECLINED", respondedAt: sql`now()` })
        .where(eq(teamInvites.id, inv.id));
      await notify(tx, [team.captainId], {
        type: "team",
        title: accept ? `${u.username} joined ${team.name}` : `${u.username} declined your invitation`,
        link: `/teams/${team.id}`,
      });
      return { teamId: team.id, accepted: accept };
    });
    ok(res, result);
  }),
);

teamsRouter.post(
  "/",
  requirePermission("team:create"),
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(teamSchema, req.body);
    const team = await db.transaction(async (tx) => {
      const [t] = await tx
        .insert(teams)
        .values({ ...body, description: body.description ?? null, captainId: u.id })
        .returning();
      await tx.insert(teamMembers).values({ teamId: t.id, userId: u.id, role: "CAPTAIN" });
      const [captainRole] = await tx.select().from(roles).where(eq(roles.key, "TEAM_CAPTAIN"));
      if (captainRole) await tx.insert(userRoles).values({ userId: u.id, roleId: captainRole.id }).onConflictDoNothing();
      await audit(tx, { action: "team.create", entityType: "team", entityId: t.id, after: t, req });
      return t;
    });
    created(res, team);
  }),
);

teamsRouter.get(
  "/:id",
  wrap(async (req, res) => {
    const team = await teamOr404((req.params.id as string));
    const members = await db
      .select({
        userId: users.id,
        username: users.username,
        displayName: userProfiles.displayName,
        preferredRole: userProfiles.preferredRole,
        role: teamMembers.role,
        joinedAt: teamMembers.joinedAt,
      })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(teamMembers.teamId, team.id))
      .orderBy(teamMembers.joinedAt);
    const isCaptain = req.user?.id === team.captainId;
    const pendingInvites = isCaptain
      ? await db
          .select({ id: teamInvites.id, username: users.username, displayName: userProfiles.displayName, createdAt: teamInvites.createdAt })
          .from(teamInvites)
          .innerJoin(users, eq(users.id, teamInvites.inviteeId))
          .innerJoin(userProfiles, eq(userProfiles.userId, users.id))
          .where(and(eq(teamInvites.teamId, team.id), eq(teamInvites.status, "PENDING")))
      : [];
    ok(res, { ...team, members, pendingInvites, isCaptain, rosterLimit: MAX_ROSTER });
  }),
);

teamsRouter.patch(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const team = await teamOr404((req.params.id as string));
    requireCaptain(team, u.id, u.permissions.has("admin:tournaments"));
    const body = parse(teamSchema.partial(), req.body);
    if (Object.keys(body).length === 0) throw AppError.badRequest("Nothing to update");
    const [updated] = await db.update(teams).set(body).where(eq(teams.id, team.id)).returning();
    await audit(db, { action: "team.update", entityType: "team", entityId: team.id, before: team, after: updated, req });
    ok(res, updated);
  }),
);

teamsRouter.delete(
  "/:id",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const team = await teamOr404((req.params.id as string));
    requireCaptain(team, u.id, u.permissions.has("admin:tournaments"));
    const [active] = await db
      .select({ id: tournamentRegistrations.id })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(
        and(
          eq(tournamentRegistrations.teamId, team.id),
          inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"]),
          ne(tournaments.status, "COMPLETED"),
          ne(tournaments.status, "CANCELLED"),
        ),
      )
      .limit(1);
    if (active) throw AppError.conflict("Cancel the team's tournament registrations before disbanding", "TEAM_IN_TOURNAMENT");
    await db.transaction(async (tx) => {
      await tx.update(teams).set({ deletedAt: sql`now()` }).where(eq(teams.id, team.id));
      await tx.update(teamInvites).set({ status: "CANCELLED" }).where(and(eq(teamInvites.teamId, team.id), eq(teamInvites.status, "PENDING")));
      await audit(tx, { action: "team.disband", entityType: "team", entityId: team.id, before: team, req });
    });
    res.status(204).end();
  }),
);

teamsRouter.post(
  "/:id/invites",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const team = await teamOr404((req.params.id as string));
    requireCaptain(team, u.id);
    const { username } = parse(z.object({ username: z.string().trim().toLowerCase().min(3).max(24) }), req.body);

    const [invitee] = await db.select().from(users).where(and(eq(users.username, username), eq(users.status, "ACTIVE")));
    if (!invitee) throw AppError.notFound("Player");
    if (invitee.id === u.id) throw AppError.badRequest("You are already on this team");

    const [isMember] = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, invitee.id)));
    if (isMember) throw AppError.conflict("This player is already on the team", "ALREADY_MEMBER");
    const [pending] = await db
      .select({ id: teamInvites.id })
      .from(teamInvites)
      .where(and(eq(teamInvites.teamId, team.id), eq(teamInvites.inviteeId, invitee.id), eq(teamInvites.status, "PENDING")));
    if (pending) throw AppError.conflict("An invitation is already pending for this player", "INVITE_PENDING");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(teamMembers).where(eq(teamMembers.teamId, team.id));
    if (n >= MAX_ROSTER) throw AppError.conflict("Your roster is full", "ROSTER_FULL");

    const invite = await db.transaction(async (tx) => {
      const [inv] = await tx.insert(teamInvites).values({ teamId: team.id, inviteeId: invitee.id, invitedById: u.id }).returning();
      await notify(tx, [invitee.id], {
        type: "team",
        title: `${team.name} invited you to join`,
        body: "Open your teams page to accept or decline.",
        link: "/teams",
      });
      return inv;
    });
    created(res, invite);
  }),
);

teamsRouter.delete(
  "/:id/invites/:inviteId",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const team = await teamOr404((req.params.id as string));
    requireCaptain(team, u.id);
    const [row] = await db
      .update(teamInvites)
      .set({ status: "CANCELLED", respondedAt: sql`now()` })
      .where(and(eq(teamInvites.id, (req.params.inviteId as string)), eq(teamInvites.teamId, team.id), eq(teamInvites.status, "PENDING")))
      .returning({ id: teamInvites.id });
    if (!row) throw AppError.notFound("Invitation");
    res.status(204).end();
  }),
);

teamsRouter.delete(
  "/:id/members/:userId",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const team = await teamOr404((req.params.id as string));
    const targetId = (req.params.userId as string);
    if (targetId === team.captainId) throw AppError.conflict("The captain cannot leave; disband the team instead", "CAPTAIN_CANNOT_LEAVE");
    if (targetId !== u.id) requireCaptain(team, u.id);

    const [inRoster] = await db
      .select({ id: registrationMembers.id })
      .from(registrationMembers)
      .innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId))
      .innerJoin(tournaments, eq(tournaments.id, registrationMembers.tournamentId))
      .where(
        and(
          eq(tournamentRegistrations.teamId, team.id),
          eq(registrationMembers.userId, targetId),
          eq(registrationMembers.active, true),
          inArray(tournamentRegistrations.status, ["PENDING", "APPROVED"]),
          ne(tournaments.status, "COMPLETED"),
          ne(tournaments.status, "CANCELLED"),
        ),
      )
      .limit(1);
    if (inRoster) throw AppError.conflict("This player is in an active tournament roster", "PLAYER_IN_TOURNAMENT");

    const [row] = await db
      .delete(teamMembers)
      .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, targetId)))
      .returning({ id: teamMembers.id });
    if (!row) throw AppError.notFound("Team member");
    if (targetId !== u.id) {
      await notify(db, [targetId], { type: "team", title: `You were removed from ${team.name}` });
    }
    res.status(204).end();
  }),
);
