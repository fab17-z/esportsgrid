import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { permissions, rolePermissions, roles } from "../db/schema.js";

export const ROLES = {
  PLAYER: "Player",
  TEAM_CAPTAIN: "Team Captain",
  ORG_OWNER: "Organization Owner",
  ORGANIZER: "Tournament Organizer",
  COACH: "Coach / Service Provider",
  SELLER: "Marketplace Seller",
  MODERATOR: "Moderator",
  SUPER_ADMIN: "Super Administrator",
} as const;
export type RoleKey = keyof typeof ROLES;

export const PERMISSIONS = {
  "profile:edit": "Edit own profile and game accounts",
  "team:create": "Create teams",
  "org:create": "Create an organization",
  "tournament:create": "Create and manage own tournaments",
  "tournament:register": "Register for tournaments",
  "result:submit": "Submit match results (own tournaments)",
  "result:verify": "Verify match results (own tournaments)",
  "admin:access": "Open the admin area",
  "admin:users": "Manage users (suspend / reactivate)",
  "admin:roles": "Assign roles",
  "admin:orgs": "Verify organizations",
  "admin:tournaments": "Moderate any tournament",
  "admin:audit": "Read audit logs",
  "mod:review": "Review reports, disputes, verification requests and achievements",
  "admin:marketplace": "Moderate marketplace listings and orders",
  "admin:finance": "View financial records",
  "admin:settings": "Manage platform settings",
  "academy:write": "Publish Career Academy content",
} as const;
export type PermissionKey = keyof typeof PERMISSIONS;

const playerPerms: PermissionKey[] = ["profile:edit", "team:create", "org:create", "tournament:register"];

export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  PLAYER: playerPerms,
  TEAM_CAPTAIN: [...playerPerms],
  ORG_OWNER: [...playerPerms],
  ORGANIZER: [...playerPerms, "tournament:create", "result:submit", "result:verify"],
  COACH: [...playerPerms, "academy:write"],
  SELLER: [...playerPerms],
  MODERATOR: [...playerPerms, "admin:access", "admin:audit", "mod:review", "admin:marketplace"],
  SUPER_ADMIN: Object.keys(PERMISSIONS) as PermissionKey[],
};

export function permissionsForRoles(roleKeys: string[]): Set<string> {
  const set = new Set<string>();
  for (const key of roleKeys) for (const p of ROLE_PERMISSIONS[key as RoleKey] ?? []) set.add(p);
  return set;
}

/** Idempotently mirrors the role/permission matrix above into the database. */
export async function syncRbac() {
  for (const [key, name] of Object.entries(ROLES)) {
    await db.insert(roles).values({ key, name }).onConflictDoNothing();
  }
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await db.insert(permissions).values({ key, description }).onConflictDoNothing();
  }
  const roleRows = await db.select().from(roles);
  const permRows = await db.select().from(permissions);
  const roleId = new Map(roleRows.map((r) => [r.key, r.id]));
  const permId = new Map(permRows.map((p) => [p.key, p.id]));
  for (const [roleKey, perms] of Object.entries(ROLE_PERMISSIONS)) {
    for (const p of perms) {
      await db
        .insert(rolePermissions)
        .values({ roleId: roleId.get(roleKey)!, permissionId: permId.get(p)! })
        .onConflictDoNothing();
    }
  }
}

export async function getRoleIds(keys: string[]) {
  const rows = await db.select().from(roles);
  return rows.filter((r) => keys.includes(r.key));
}

export async function roleIdByKey(key: RoleKey) {
  const [row] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, key));
  return row?.id;
}
