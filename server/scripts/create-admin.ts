/**
 * Creates (or promotes) a Super Administrator. Intended for the first production admin.
 *   ADMIN_EMAIL=you@example.com ADMIN_USERNAME=admin ADMIN_PASSWORD='long-password' npm run create-admin
 */
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db/client.js";
import { roles, userProfiles, userRoles, users } from "../src/db/schema.js";
import { hashPassword } from "../src/lib/auth.js";
import { syncRbac } from "../src/lib/rbac.js";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !username || !password || password.length < 12) {
  console.error("Set ADMIN_EMAIL, ADMIN_USERNAME and ADMIN_PASSWORD (at least 12 characters).");
  process.exit(1);
}

await syncRbac();
let [user] = await db.select().from(users).where(eq(users.email, email));
if (!user) {
  [user] = await db.insert(users).values({ email, username, passwordHash: await hashPassword(password) }).returning();
  await db.insert(userProfiles).values({ userId: user.id, displayName: username });
  console.log(`Created user ${username}`);
} else {
  console.log(`User ${email} already exists; granting roles only (password unchanged).`);
}
const grant = await db.select().from(roles);
for (const r of grant.filter((x) => x.key === "PLAYER" || x.key === "SUPER_ADMIN")) {
  await db.insert(userRoles).values({ userId: user.id, roleId: r.id }).onConflictDoNothing();
}
console.log("Super administrator ready.");
await pool.end();
