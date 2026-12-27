import { eq } from "drizzle-orm";
import request from "supertest";
import { createApp } from "../src/app.js";
import { db } from "../src/db/client.js";
import { roles, userRoles } from "../src/db/schema.js";

export const app = createApp();

let counter = 0;
export const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;
let uidCounter = 10_000_000 + Math.floor(Math.random() * 1_000_000) * 100;
export const nextUid = () => String(uidCounter++);

export const api = (token?: string) => {
  const auth = (r: request.Test) => (token ? r.set("Authorization", `Bearer ${token}`) : r);
  return {
    get: (url: string) => auth(request(app).get(`/api/v1${url}`)),
    post: (url: string, body?: object) => auth(request(app).post(`/api/v1${url}`)).send(body ?? {}),
    put: (url: string, body?: object) => auth(request(app).put(`/api/v1${url}`)).send(body ?? {}),
    patch: (url: string, body?: object) => auth(request(app).patch(`/api/v1${url}`)).send(body ?? {}),
    del: (url: string) => auth(request(app).delete(`/api/v1${url}`)),
  };
};

export type TestUser = { id: string; username: string; email: string; token: string; password: string };

export async function registerUser(prefix = "user"): Promise<TestUser> {
  const id = uniq();
  const username = `${prefix}_${id}`.slice(0, 24);
  const password = "Passw0rdTest";
  const res = await api().post("/auth/register", { email: `${username}@example.com`, username, displayName: `${prefix} ${id}`, password });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.data.user.id, username, email: `${username}@example.com`, token: res.body.data.token, password };
}

export async function grantRole(userId: string, key: string) {
  const [role] = await db.select().from(roles).where(eq(roles.key, key));
  await db.insert(userRoles).values({ userId, roleId: role.id }).onConflictDoNothing();
}

/** A team whose captain has invited the given players and they have all accepted. */
export async function makeTeam(captain: TestUser, members: TestUser[], name = `Team ${uniq()}`) {
  const created = await api(captain.token).post("/teams", { name, tag: uniq().slice(0, 4).toUpperCase() });
  if (created.status !== 201) throw new Error(`team failed: ${JSON.stringify(created.body)}`);
  const teamId = created.body.data.id as string;
  for (const m of members) {
    const inv = await api(captain.token).post(`/teams/${teamId}/invites`, { username: m.username });
    if (inv.status !== 201) throw new Error(`invite failed: ${JSON.stringify(inv.body)}`);
    const accepted = await api(m.token).post(`/teams/invites/${inv.body.data.id}/respond`, { accept: true });
    if (accepted.status !== 200) throw new Error(`accept failed: ${JSON.stringify(accepted.body)}`);
  }
  return { teamId, name };
}

export const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

export async function makeTournament(organizer: TestUser, overrides: Record<string, unknown> = {}) {
  const res = await api(organizer.token).post("/tournaments", {
    title: `Test Cup ${uniq()}`,
    format: "SQUAD",
    maxParticipants: 12,
    prizePoolBdt: 5000,
    registrationDeadline: days(2),
    startsAt: days(3),
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`tournament failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; slug: string };
}

export const rosterFor = (players: TestUser[], subs: TestUser[] = []) => [
  ...players.map((p) => ({ userId: p.id, inGameUid: nextUid(), inGameName: `IGN_${p.username}`, isSubstitute: false })),
  ...subs.map((p) => ({ userId: p.id, inGameUid: nextUid(), inGameName: `IGN_${p.username}`, isSubstitute: true })),
];

/** A second, independent Express app instance over the same database (simulates a server restart). */
export async function createAppFresh() {
  const other = createApp();
  return {
    get: (url: string, token?: string) => {
      const r = request(other).get(`/api/v1${url}`);
      return token ? r.set("Authorization", `Bearer ${token}`) : r;
    },
  };
}

/** A finished tournament: two squads, one verified match (alpha 1st, bravo 2nd), status COMPLETED. */
export async function playedTournament() {
  const organizer = await registerUser("org");
  const org = await api(organizer.token).post("/organizations", { name: `Org ${uniq()}`, description: "Test organization" });
  if (org.status !== 201) throw new Error(`org failed ${JSON.stringify(org.body)}`);
  const t = await makeTournament(organizer);
  await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" });
  const alpha = await Promise.all([1, 2, 3, 4].map(() => registerUser("pa")));
  const bravo = await Promise.all([1, 2, 3, 4].map(() => registerUser("pb")));
  const teamA = await makeTeam(alpha[0], alpha.slice(1), `Alpha ${uniq()}`);
  const teamB = await makeTeam(bravo[0], bravo.slice(1), `Bravo ${uniq()}`);
  const regA = await api(alpha[0].token).post(`/tournaments/${t.id}/registrations`, { teamId: teamA.teamId, members: rosterFor(alpha) });
  const regB = await api(bravo[0].token).post(`/tournaments/${t.id}/registrations`, { teamId: teamB.teamId, members: rosterFor(bravo) });
  if (regA.status !== 201 || regB.status !== 201) throw new Error(`registration failed ${JSON.stringify([regA.body, regB.body])}`);
  for (const r of [regA, regB]) await api(organizer.token).patch(`/tournaments/${t.id}/registrations/${r.body.data.id}`, { status: "APPROVED" });
  const match = await api(organizer.token).post(`/tournaments/${t.id}/matches`, { scheduledAt: days(3) });
  await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "LIVE" });
  await api(organizer.token).put(`/matches/${match.body.data.id}/results`, {
    results: [
      { registrationId: regA.body.data.id, placement: 1, kills: 5 },
      { registrationId: regB.body.data.id, placement: 2, kills: 3 },
    ],
  });
  await api(organizer.token).post(`/matches/${match.body.data.id}/results/verify`);
  const done = await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "COMPLETED" });
  if (done.status !== 200) throw new Error(`complete failed ${JSON.stringify(done.body)}`);
  return { organizer, t, alpha, bravo, regA: regA.body.data.id as string, regB: regB.body.data.id as string, matchId: match.body.data.id as string, teamA, teamB };
}
