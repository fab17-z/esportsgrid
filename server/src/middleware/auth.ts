import { eq } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db } from "../db/client.js";
import { roles, userRoles, users } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { verifyToken } from "../lib/auth.js";
import { permissionsForRoles } from "../lib/rbac.js";

export type AuthUser = {
  id: string;
  email: string;
  username: string;
  roles: string[];
  permissions: Set<string>;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Resolves the bearer token (if any) to a user. Roles/status are read from the DB on every request. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return next();
    const tok = verifyToken(header.slice(7));
    if (!tok) return next(AppError.unauthorized("Session expired or invalid"));
    const userId = tok.userId;

    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user || user.status === "DELETED") return next(AppError.unauthorized("Account not found"));
    if (user.tokenVersion !== tok.tv) return next(AppError.unauthorized("Your session was ended. Please sign in again."));
    if (user.status === "SUSPENDED") return next(new AppError(403, "ACCOUNT_SUSPENDED", "This account is suspended"));

    const roleRows = await db
      .select({ key: roles.key })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(userRoles.userId, userId));
    const roleKeys = roleRows.map((r) => r.key);

    req.user = {
      id: user.id,
      email: user.email,
      username: user.username,
      roles: roleKeys,
      permissions: permissionsForRoles(roleKeys),
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(AppError.unauthorized());
  next();
}

export const requirePermission =
  (...needed: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!needed.every((p) => req.user!.permissions.has(p))) return next(AppError.forbidden());
    next();
  };

export const me = (req: Request) => {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
};
