/**
 * DEMO DATA ONLY. Never run this against a production database.
 * Creates clearly labelled demo accounts (all share the password printed at the end), two teams,
 * and a verified-results tournament so the UI has something to show during development.
 *   npm run seed:demo
 */
import { eq, like } from "drizzle-orm";
import { env } from "../src/config/env.js";
import { db, pool } from "../src/db/client.js";
import { organizations, roles, tournaments, userProfiles, userRoles, users } from "../src/db/schema.js";
import { hashPassword } from "../src/lib/auth.js";
import { syncRbac } from "../src/lib/rbac.js";
import { createApp } from "../src/app.js";
import request from "supertest";

if (env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

const PASSWORD = "DemoPass123";
const app = createApp();
const call = (method: "get" | "post" | "put" | "patch", url: string, token?: string, body?: object) => {
  const r = request(app)[method](`/api/v1${url}`);
  if (token) r.set("Authorization", `Bearer ${token}`);
  return body ? r.send(body) : r;
};
const must = <T extends { status: number; body: unknown }>(res: T, label: string) => {
  if (res.status >= 300) throw new Error(`${label}: ${res.status} ${JSON.stringify(res.body)}`);
  return res;
};
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

await syncRbac();
const existing = await db.select({ id: users.id }).from(users).where(like(users.email, "%@demo.esportsgrid.test"));
if (existing.length > 0) {
  console.log("Demo data already present (found @demo.esportsgrid.test users). Nothing to do.");
  await pool.end();
  process.exit(0);
}

async function player(username: string, displayName: string, role?: string, city = "Rajshahi") {
  const res = must(await call("post", "/auth/register", undefined, { email: `${username}@demo.esportsgrid.test`, username, displayName, password: PASSWORD }), `register ${username}`);
  const id = res.body.data.user.id as string;
  const token = res.body.data.token as string;
  await call("patch", "/users/me/profile", token, { city, preferredRole: role ?? "Rusher", bio: "Demo account for development." });
  return { id, token, username, displayName };
}

const admin = await player("demo_admin", "Demo Admin");
const [superRole] = await db.select().from(roles).where(eq(roles.key, "SUPER_ADMIN"));
await db.insert(userRoles).values({ userId: admin.id, roleId: superRole.id });

const organizer = await player("demo_organizer", "Demo Organizer");
must(await call("post", "/organizations", organizer.token, { name: "Demo Esports BD", description: "Demo organization hosting community Free Fire tournaments in Bangladesh." }), "org");
const [org] = await db.select().from(organizations).where(eq(organizations.ownerId, organizer.id));
must(await call("post", `/organizations/${org.id}/verification`, organizer.token, { note: "Demo organization used for development" }), "verify request");
must(await call("post", `/admin/organizations/${org.id}/verify`, admin.token, { approve: true, note: "Demo data" }), "verify");

let uid = 410_000_000;
const squads: Record<string, Awaited<ReturnType<typeof player>>[]> = { "Rajshahi Rushers": [], "Padma Predators": [] };
const roleNames = ["Rusher", "Support", "Sniper", "Rusher"];
for (const [team, list] of Object.entries(squads)) {
  const prefix = team.startsWith("Raj") ? "rr" : "pp";
  for (let i = 1; i <= 4; i++) list.push(await player(`demo_${prefix}${i}`, `${prefix.toUpperCase()} Player ${i}`, roleNames[i - 1], i % 2 ? "Rajshahi" : "Dhaka"));
}
const teamIds: Record<string, string> = {};
for (const [team, list] of Object.entries(squads)) {
  const [cap, ...rest] = list;
  const created = must(await call("post", "/teams", cap.token, { name: team, tag: team.split(" ").map((w) => w[0]).join("") + "BD", description: "Demo squad.", isRecruiting: true }), "team");
  teamIds[team] = created.body.data.id;
  for (const m of rest) {
    const inv = must(await call("post", `/teams/${created.body.data.id}/invites`, cap.token, { username: m.username }), "invite");
    must(await call("post", `/teams/invites/${inv.body.data.id}/respond`, m.token, { accept: true }), "accept");
  }
}

const t = must(
  await call("post", "/tournaments", organizer.token, {
    title: "Rajshahi Community Cup (Demo)",
    description: "Demo tournament. Squad format, two matches, verified standings.",
    format: "SQUAD",
    maxParticipants: 12,
    prizePoolBdt: 10000,
    prizeDescription: "1st ৳6,000 · 2nd ৳3,000 · 3rd ৳1,000 (demo figures)",
    entryRequirements: "Bangladesh server, Level 40+",
    rules: "No emulators. Teaming is a disqualification. Organizer decisions are final.",
    registrationDeadline: days(5),
    startsAt: days(6),
    organizationId: org.id,
  }),
  "tournament",
).body.data;
must(await call("post", `/tournaments/${t.id}/status`, organizer.token, { status: "REGISTRATION_OPEN" }), "open");
const regIds: Record<string, string> = {};
for (const [team, list] of Object.entries(squads)) {
  const reg = must(
    await call("post", `/tournaments/${t.id}/registrations`, list[0].token, {
      teamId: teamIds[team],
      members: list.map((p) => ({ userId: p.id, inGameUid: String(uid++), inGameName: `${p.displayName}`, isSubstitute: false })),
    }),
    "register",
  );
  regIds[team] = reg.body.data.id;
  must(await call("patch", `/tournaments/${t.id}/registrations/${reg.body.data.id}`, organizer.token, { status: "APPROVED" }), "approve");
}
must(await call("post", `/tournaments/${t.id}/status`, organizer.token, { status: "LIVE" }), "live");
const scores: [number, number][][] = [
  [[1, 6], [2, 4]],
  [[2, 2], [1, 7]],
];
for (const [i, placements] of scores.entries()) {
  const m = must(await call("post", `/tournaments/${t.id}/matches`, organizer.token, { scheduledAt: days(0), mapName: ["Bermuda", "Purgatory"][i], roomId: `DEMO${i + 1}00`, roomPassword: "demo" }), "match");
  const names = Object.keys(regIds);
  must(await call("put", `/matches/${m.body.data.id}/results`, organizer.token, { results: placements.map(([placement, kills], j) => ({ registrationId: regIds[names[j]], placement, kills })) }), "results");
  must(await call("post", `/matches/${m.body.data.id}/results/verify`, organizer.token), "verify results");
}

// An open tournament to register for.
const open = must(
  await call("post", "/tournaments", organizer.token, {
    title: "Weekend Solo Showdown (Demo)",
    description: "Open demo tournament accepting registrations.",
    format: "SOLO",
    maxParticipants: 48,
    prizePoolBdt: 2000,
    registrationDeadline: days(7),
    startsAt: days(8),
    organizationId: org.id,
  }),
  "open tournament",
).body.data;
must(await call("post", `/tournaments/${open.id}/status`, organizer.token, { status: "REGISTRATION_OPEN" }), "open it");

console.log(`\nDemo data created. Every demo account uses the password: ${PASSWORD}`);
console.log("  demo_admin@demo.esportsgrid.test      (Super Administrator)");
console.log("  demo_organizer@demo.esportsgrid.test  (Organizer, owns a verified demo organization)");
console.log("  demo_rr1@demo.esportsgrid.test        (captain of Rajshahi Rushers; also demo_rr2..4)");
console.log("  demo_pp1@demo.esportsgrid.test        (captain of Padma Predators; also demo_pp2..4)\n");
await pool.end();
void tournaments;
void userProfiles;
