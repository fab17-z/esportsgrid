import { eq, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { passwordResetTokens, roles, userProfiles, userRoles, users } from "../db/schema.js";
import { createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { getSettings } from "./ops.js";
import { emailEnabled, sendMail } from "../services/mailer.js";
import { DUMMY_HASH, hashPassword, signToken, verifyPassword } from "../lib/auth.js";
import { AppError } from "../lib/errors.js";
import { created, ok, parse, wrap } from "../lib/http.js";
import { me, requireAuth } from "../middleware/auth.js";
import { audit } from "../services/audit.js";

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "3-24 characters: letters, numbers, underscore"),
  displayName: z.string().trim().min(2).max(80),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .max(128)
    .regex(/[A-Za-z]/, "Must contain a letter")
    .regex(/\d/, "Must contain a number"),
});

export const passwordRule = registerSchema.shape.password;

const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

export async function loadSession(userId: string) {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      status: users.status,
      createdAt: users.createdAt,
      profile: userProfiles,
    })
    .from(users)
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(eq(users.id, userId));
  const roleRows = await db
    .select({ key: roles.key })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, userId));
  return { ...row, roles: roleRows.map((r) => r.key) };
}

authRouter.post(
  "/register",
  wrap(async (req, res) => {
    if (!(await getSettings()).signupsEnabled) throw new AppError(403, "SIGNUPS_DISABLED", "New sign-ups are temporarily closed.");
    const body = parse(registerSchema, req.body);
    const passwordHash = await hashPassword(body.password);

    const [dup] = await db
      .select({ email: users.email, username: users.username })
      .from(users)
      .where(or(eq(users.email, body.email), eq(users.username, body.username)));
    if (dup) {
      throw dup.email === body.email
        ? AppError.conflict("An account with this email already exists", "EMAIL_TAKEN")
        : AppError.conflict("This username is already taken", "USERNAME_TAKEN");
    }

    const userId = await db.transaction(async (tx) => {
      const [u] = await tx.insert(users).values({ email: body.email, username: body.username, passwordHash }).returning();
      await tx.insert(userProfiles).values({ userId: u.id, displayName: body.displayName });
      const [playerRole] = await tx.select().from(roles).where(eq(roles.key, "PLAYER"));
      if (!playerRole) throw new Error("Roles are not seeded. Run the migrations first.");
      await tx.insert(userRoles).values({ userId: u.id, roleId: playerRole.id });
      await audit(tx, { actorId: u.id, action: "user.register", entityType: "user", entityId: u.id, req });
      return u.id;
    });

    created(res, { token: signToken(userId, 0), user: await loadSession(userId) });
  }),
);

authRouter.post(
  "/login",
  wrap(async (req, res) => {
    const body = parse(loginSchema, req.body);
    const [user] = await db
      .select()
      .from(users)
      .where(or(eq(users.email, body.identifier), eq(users.username, body.identifier)));

    const valid = await verifyPassword(body.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid || user.status === "DELETED") {
      throw new AppError(401, "INVALID_CREDENTIALS", "Incorrect email/username or password");
    }
    if (user.status === "SUSPENDED") throw new AppError(403, "ACCOUNT_SUSPENDED", "This account is suspended");

    await db.update(users).set({ lastLoginAt: sql`now()` }).where(eq(users.id, user.id));
    ok(res, { token: signToken(user.id, user.tokenVersion), user: await loadSession(user.id) });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    ok(res, { ...(await loadSession(u.id)), permissions: [...u.permissions] });
  }),
);

authRouter.post("/logout", requireAuth, (_req, res) => res.status(204).end());

/** Ends every session on every device (including this one), then issues a fresh token for this device. */
authRouter.post(
  "/logout-all",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const [row] = await db.update(users).set({ tokenVersion: sql`${users.tokenVersion} + 1` }).where(eq(users.id, u.id)).returning({ tv: users.tokenVersion });
    await audit(db, { actorId: u.id, action: "auth.logout_all", entityType: "user", entityId: u.id, req });
    ok(res, { token: signToken(u.id, row.tv) });
  }),
);

authRouter.post(
  "/change-password",
  requireAuth,
  wrap(async (req, res) => {
    const u = me(req);
    const body = parse(z.object({ currentPassword: z.string().min(1), newPassword: passwordRule }), req.body);
    const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, u.id));
    if (!(await verifyPassword(body.currentPassword, row.hash))) throw new AppError(400, "WRONG_PASSWORD", "Your current password is incorrect");
    if (body.currentPassword === body.newPassword) throw AppError.badRequest("Choose a new password that differs from the current one");
    const [upd] = await db.update(users).set({ passwordHash: await hashPassword(body.newPassword), tokenVersion: sql`${users.tokenVersion} + 1` }).where(eq(users.id, u.id)).returning({ tv: users.tokenVersion });
    await audit(db, { actorId: u.id, action: "auth.change_password", entityType: "user", entityId: u.id, req });
    ok(res, { token: signToken(u.id, upd.tv) }); // other devices are signed out; this one continues
  }),
);

/** Tells the UI whether password-reset email can actually be delivered, so it never promises an email that won't come. */
authRouter.get("/config", (_req, res) => ok(res, { passwordResetEmail: emailEnabled() || env.NODE_ENV === "test" }));

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

authRouter.post(
  "/forgot-password",
  wrap(async (req, res) => {
    const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
    const [user] = await db.select({ id: users.id, status: users.status }).from(users).where(eq(users.email, email));
    // Same answer whether or not the account exists, so this can't be used to discover registered emails.
    if (user && user.status === "ACTIVE") {
      const token = randomBytes(32).toString("base64url");
      await db.insert(passwordResetTokens).values({ userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60_000) });
      await sendMail(email, "Reset your EsportsGrid password", `Use this link within 1 hour to choose a new password:\n\n${env.APP_URL}/reset-password?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`);
    }
    ok(res, { message: "If an account exists for that email, a reset link has been sent." });
  }),
);

authRouter.post(
  "/reset-password",
  wrap(async (req, res) => {
    const { token, newPassword } = parse(z.object({ token: z.string().min(20).max(100), newPassword: passwordRule }), req.body);
    const hash = hashToken(token);
    const done = await db.transaction(async (tx) => {
      // Single-use: only an unused, unexpired token can be claimed, and claiming is atomic.
      const [t] = await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(sql`${passwordResetTokens.tokenHash} = ${hash} and ${passwordResetTokens.usedAt} is null and ${passwordResetTokens.expiresAt} > now()`).returning({ userId: passwordResetTokens.userId });
      if (!t) return false;
      await tx.update(users).set({ passwordHash: await hashPassword(newPassword), tokenVersion: sql`${users.tokenVersion} + 1` }).where(eq(users.id, t.userId));
      await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(sql`${passwordResetTokens.userId} = ${t.userId} and ${passwordResetTokens.usedAt} is null`);
      await audit(tx, { actorId: t.userId, action: "auth.reset_password", entityType: "user", entityId: t.userId, req });
      return true;
    });
    if (!done) throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link is invalid or has expired. Request a new one.");
    ok(res, { message: "Password updated. You can sign in now." });
  }),
);
