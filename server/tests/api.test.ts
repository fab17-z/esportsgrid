import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/db/client.js";
import { auditLogs, users } from "../src/db/schema.js";
import { syncRbac } from "../src/lib/rbac.js";
import { computeScore, defaultScoring } from "../src/services/scoring.js";
import { api, createAppFresh, days, grantRole, makeTeam, makeTournament, nextUid, registerUser, rosterFor, uniq, type TestUser } from "./helpers.js";

beforeAll(async () => {
  await syncRbac();
});

describe("authentication", () => {
  it("registers, logs in, and returns the session", async () => {
    const u = await registerUser("auth");
    const login = await api().post("/auth/login", { identifier: u.email, password: u.password });
    expect(login.status).toBe(200);
    expect(login.body.data.token).toBeTruthy();
    const loginByName = await api().post("/auth/login", { identifier: u.username.toUpperCase(), password: u.password });
    expect(loginByName.status).toBe(200);

    const me = await api(login.body.data.token).get("/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.username).toBe(u.username);
    expect(me.body.data.roles).toEqual(["PLAYER"]);
    expect(me.body.data.permissions).toContain("tournament:register");
    expect(me.body.data.permissions).not.toContain("admin:access");
  });

  it("rejects duplicate emails/usernames and weak input", async () => {
    const u = await registerUser("dup");
    const sameEmail = await api().post("/auth/register", { email: u.email, username: `other_${uniq()}`, displayName: "Other", password: "Passw0rdTest" });
    expect(sameEmail.status).toBe(409);
    expect(sameEmail.body.error.code).toBe("EMAIL_TAKEN");
    const sameName = await api().post("/auth/register", { email: `x_${uniq()}@example.com`, username: u.username, displayName: "Other", password: "Passw0rdTest" });
    expect(sameName.status).toBe(409);
    expect(sameName.body.error.code).toBe("USERNAME_TAKEN");
    const weak = await api().post("/auth/register", { email: `w_${uniq()}@example.com`, username: `w_${uniq()}`, displayName: "Weak", password: "short" });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe("VALIDATION_ERROR");
    expect(weak.body.error.details.password).toBeTruthy();
  });

  it("returns a generic error for incorrect credentials", async () => {
    const u = await registerUser("cred");
    const wrongPw = await api().post("/auth/login", { identifier: u.email, password: "WrongPassw0rd" });
    const noUser = await api().post("/auth/login", { identifier: "nobody@example.com", password: "WrongPassw0rd" });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPw.body.error.message).toBe(noUser.body.error.message);
  });

  it("blocks protected routes without a valid token", async () => {
    expect((await api().get("/auth/me")).status).toBe(401);
    expect((await api("not.a.token").get("/auth/me")).status).toBe(401);
    expect((await api().get("/notifications")).status).toBe(401);
    expect((await api().post("/teams", { name: "Nope Team", tag: "NOPE" })).status).toBe(401);
  });
});

describe("profile and game accounts", () => {
  it("persists profile changes and exposes only public data", async () => {
    const u = await registerUser("prof");
    const patch = await api(u.token).patch("/users/me/profile", { bio: "Rusher from Rajshahi", city: "Rajshahi", preferredRole: "Rusher", language: "bn" });
    expect(patch.status).toBe(200);

    // A brand-new app instance (as after a server restart) still sees the data.
    const fresh = await createAppFresh();
    const me = await fresh.get("/auth/me", u.token);
    expect(me.body.data.profile.bio).toBe("Rusher from Rajshahi");
    expect(me.body.data.profile.language).toBe("bn");

    const uid = nextUid();
    const acct = await api(u.token).post("/users/me/game-accounts", { inGameUid: uid, inGameName: "RajshahiRush" });
    expect(acct.status).toBe(201);
    expect(acct.body.data.isPrimary).toBe(true);

    const pub = await api().get(`/players/${u.username}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.preferredRole).toBe("Rusher");
    expect(pub.body.data.gameAccounts[0].inGameName).toBe("RajshahiRush");
    expect(JSON.stringify(pub.body.data)).not.toContain(uid); // UIDs and emails are not public
    expect(JSON.stringify(pub.body.data)).not.toContain(u.email);

    await api(u.token).patch("/users/me/profile", { isPublic: false });
    expect((await api().get(`/players/${u.username}`)).status).toBe(404);
    expect((await api(u.token).get(`/players/${u.username}`)).status).toBe(200);
  });

  it("rejects a UID that is already linked", async () => {
    const a = await registerUser("uid");
    const b = await registerUser("uid");
    const uid = nextUid();
    expect((await api(a.token).post("/users/me/game-accounts", { inGameUid: uid, inGameName: "A" })).status).toBe(201);
    const clash = await api(b.token).post("/users/me/game-accounts", { inGameUid: uid, inGameName: "B" });
    expect(clash.status).toBe(409);
    expect((await api(b.token).post("/users/me/game-accounts", { inGameUid: "abc", inGameName: "B" })).status).toBe(400);
  });
});

describe("teams", () => {
  it("creates a team, invites and accepts, and enforces captain-only actions", async () => {
    const captain = await registerUser("cap");
    const p1 = await registerUser("pl");
    const p2 = await registerUser("pl");
    const { teamId } = await makeTeam(captain, [p1]);

    const me = await api(captain.token).get("/auth/me");
    expect(me.body.data.roles).toContain("TEAM_CAPTAIN");

    const team = await api().get(`/teams/${teamId}`);
    expect(team.body.data.members.map((m: { username: string }) => m.username).sort()).toEqual([captain.username, p1.username].sort());

    // non-captain cannot invite or edit
    expect((await api(p1.token).post(`/teams/${teamId}/invites`, { username: p2.username })).status).toBe(403);
    expect((await api(p1.token).patch(`/teams/${teamId}`, { description: "hack" })).status).toBe(403);

    // duplicate and already-member invites
    const inv = await api(captain.token).post(`/teams/${teamId}/invites`, { username: p2.username });
    expect(inv.status).toBe(201);
    expect((await api(captain.token).post(`/teams/${teamId}/invites`, { username: p2.username })).status).toBe(409);
    expect((await api(captain.token).post(`/teams/${teamId}/invites`, { username: p1.username })).status).toBe(409);

    // only the invitee can respond; the invite arrives as a notification
    expect((await api(p1.token).post(`/teams/invites/${inv.body.data.id}/respond`, { accept: true })).status).toBe(404);
    const mine = await api(p2.token).get("/teams/invites/mine");
    expect(mine.body.data).toHaveLength(1);
    const notes = await api(p2.token).get("/notifications");
    expect(notes.body.data.some((n: { type: string }) => n.type === "team")).toBe(true);
    expect((await api(p2.token).post(`/teams/invites/${inv.body.data.id}/respond`, { accept: false })).status).toBe(200);
    expect((await api(p2.token).get("/teams/invites/mine")).body.data).toHaveLength(0);

    // duplicate team name (case-insensitive)
    const dupName = await api(p1.token).post("/teams", { name: (await api().get(`/teams/${teamId}`)).body.data.name.toUpperCase(), tag: "ZZZ" });
    expect(dupName.status).toBe(409);
    expect(dupName.body.error.code).toBe("TEAM_NAME_TAKEN");
  });
});

describe("scoring engine", () => {
  it("computes placement, kill and bonus points from the config", () => {
    const cfg = defaultScoring();
    expect(computeScore(cfg, 1, 5)).toMatchObject({ placementPoints: 12, killPoints: 5, totalPoints: 17, isBooyah: true });
    expect(computeScore(cfg, 12, 4).totalPoints).toBe(4);
    expect(computeScore(cfg, 30, 2).totalPoints).toBe(2);
    const custom = { placementPoints: { "1": 20, "2": 10 }, killPoints: 2, booyahBonus: 5, tieBreakers: [] as never[] };
    expect(computeScore(custom, 1, 3).totalPoints).toBe(31);
    expect(computeScore(custom, 2, 3).totalPoints).toBe(16);
  });
});

describe("tournament lifecycle", () => {
  let organizer: TestUser;
  let outsider: TestUser;

  beforeAll(async () => {
    organizer = await registerUser("org");
    outsider = await registerUser("out");
    const org = await api(organizer.token).post("/organizations", { name: `Org ${uniq()}`, description: "Rajshahi esports community" });
    expect(org.status).toBe(201);
  });

  it("only authorized organizers can create tournaments; drafts are private", async () => {
    const body = { title: "Rajshahi Open", format: "SQUAD", maxParticipants: 12, registrationDeadline: days(2), startsAt: days(3) };
    expect((await api(outsider.token).post("/tournaments", body)).status).toBe(403);
    expect((await api().post("/tournaments", body)).status).toBe(401);

    const t = await makeTournament(organizer);
    expect((await api().get(`/tournaments/${t.slug}`)).status).toBe(404); // draft hidden from guests
    expect((await api(outsider.token).get(`/tournaments/${t.slug}`)).status).toBe(404);
    expect((await api(organizer.token).get(`/tournaments/${t.slug}`)).status).toBe(200);

    expect((await api(outsider.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" })).status).toBe(404);
    expect((await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" })).status).toBe(200);
    const list = await api().get("/tournaments");
    expect(list.body.data.some((x: { id: string }) => x.id === t.id)).toBe(true);
    expect((await api(outsider.token).patch(`/tournaments/${t.id}`, { title: "Hijacked title" })).status).toBe(403);
  });

  it("validates tournament input", async () => {
    const bad = await api(organizer.token).post("/tournaments", { title: "x", format: "TRIO", maxParticipants: 1, registrationDeadline: days(5), startsAt: days(3) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details).toBeTruthy();
    const dates = await api(organizer.token).post("/tournaments", { title: "Valid title", format: "SOLO", maxParticipants: 10, registrationDeadline: days(5), startsAt: days(3) });
    expect(dates.status).toBe(400);
  });

  it("runs a full squad tournament: register, approve, schedule, results, verify, standings", async () => {
    const t = await makeTournament(organizer, { title: `Squad Cup ${uniq()}` });
    await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" });

    const alphaPlayers = await Promise.all([1, 2, 3, 4].map(() => registerUser("al")));
    const bravoPlayers = await Promise.all([1, 2, 3, 4].map(() => registerUser("br")));
    const [alphaCap, ...alphaRest] = alphaPlayers;
    const [bravoCap, ...bravoRest] = bravoPlayers;
    const alpha = await makeTeam(alphaCap, alphaRest, `Alpha ${uniq()}`);
    const bravo = await makeTeam(bravoCap, bravoRest, `Bravo ${uniq()}`);

    // validation: wrong roster size, not captain, outsider on roster
    expect((await api(alphaCap.token).post(`/tournaments/${t.id}/registrations`, { teamId: alpha.teamId, members: rosterFor(alphaPlayers.slice(0, 3)) })).status).toBe(400);
    expect((await api(alphaRest[0].token).post(`/tournaments/${t.id}/registrations`, { teamId: alpha.teamId, members: rosterFor(alphaPlayers) })).status).toBe(403);
    const stranger = await registerUser("str");
    expect((await api(alphaCap.token).post(`/tournaments/${t.id}/registrations`, { teamId: alpha.teamId, members: rosterFor([alphaCap, ...alphaRest.slice(0, 2), stranger]) })).status).toBe(400);

    // happy path
    const regA = await api(alphaCap.token).post(`/tournaments/${t.id}/registrations`, { teamId: alpha.teamId, members: rosterFor(alphaPlayers) });
    expect(regA.status).toBe(201);
    expect(regA.body.data.status).toBe("PENDING");

    // duplicate prevention: same team again, and another team reusing a player
    const dupTeam = await api(alphaCap.token).post(`/tournaments/${t.id}/registrations`, { teamId: alpha.teamId, members: rosterFor(alphaPlayers) });
    expect(dupTeam.status).toBe(409);
    expect(dupTeam.body.error.code).toBe("DUPLICATE_REGISTRATION");
    const shared = await registerUser("shr");
    const sharedTeam = await makeTeam(shared, [alphaRest[0], bravoRest[0], bravoRest[1]], `Shared ${uniq()}`);
    const dupPlayer = await api(shared.token).post(`/tournaments/${t.id}/registrations`, { teamId: sharedTeam.teamId, members: rosterFor([shared, alphaRest[0], bravoRest[0], bravoRest[1]]) });
    expect(dupPlayer.status).toBe(409);

    // pending registrations are invisible to the public; organizer sees roster and UIDs
    expect((await api().get(`/tournaments/${t.id}/registrations`)).body.data).toHaveLength(0);
    const orgView = await api(organizer.token).get(`/tournaments/${t.id}/registrations`);
    expect(orgView.body.data).toHaveLength(1);
    expect(orgView.body.data[0].members).toHaveLength(4);

    // only the organizer can approve
    expect((await api(alphaCap.token).patch(`/tournaments/${t.id}/registrations/${regA.body.data.id}`, { status: "APPROVED" })).status).toBe(403);
    expect((await api(organizer.token).patch(`/tournaments/${t.id}/registrations/${regA.body.data.id}`, { status: "APPROVED" })).status).toBe(200);

    const regB = await api(bravoCap.token).post(`/tournaments/${t.id}/registrations`, { teamId: bravo.teamId, members: rosterFor(bravoPlayers) });
    expect(regB.status).toBe(201);
    await api(organizer.token).patch(`/tournaments/${t.id}/registrations/${regB.body.data.id}`, { status: "APPROVED" });

    // approval notifies the roster
    const alphaNotes = await api(alphaRest[1].token).get("/notifications");
    expect(alphaNotes.body.data.some((n: { title: string }) => n.title.includes("approved"))).toBe(true);
    const unread = alphaNotes.body.meta.unread;
    await api(alphaRest[1].token).post(`/notifications/${alphaNotes.body.data[0].id}/read`);
    expect((await api(alphaRest[1].token).get("/notifications")).body.meta.unread).toBe(unread - 1);
    await api(alphaRest[1].token).post("/notifications/read-all");
    expect((await api(alphaRest[1].token).get("/notifications")).body.meta.unread).toBe(0);

    // players can see their own tournaments
    const mine = await api(bravoRest[2].token).get("/tournaments/me/registrations");
    expect(mine.body.data.some((r: { tournament: { id: string } }) => r.tournament.id === t.id)).toBe(true);

    // matches: cannot enter results before going live
    const match = await api(organizer.token).post(`/tournaments/${t.id}/matches`, { scheduledAt: days(3), mapName: "Bermuda", roomId: "ROOM4821", roomPassword: "s3cret" });
    expect(match.status).toBe(201);
    expect(match.body.data.matchNumber).toBe(1);
    const results = [
      { registrationId: regA.body.data.id, placement: 1, kills: 5 },
      { registrationId: regB.body.data.id, placement: 2, kills: 3 },
    ];
    expect((await api(organizer.token).put(`/matches/${match.body.data.id}/results`, { results })).status).toBe(409);
    expect((await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "LIVE" })).status).toBe(200);

    // room details are restricted
    const guestMatch = await api().get(`/matches/${match.body.data.id}`);
    expect(guestMatch.body.data.roomRestricted).toBe(true);
    expect(JSON.stringify(guestMatch.body.data)).not.toContain("s3cret");
    const outsiderMatch = await api(outsider.token).get(`/matches/${match.body.data.id}`);
    expect(JSON.stringify(outsiderMatch.body.data)).not.toContain("s3cret");
    const playerMatch = await api(alphaRest[0].token).get(`/matches/${match.body.data.id}`);
    expect(playerMatch.body.data.room).toEqual({ roomId: "ROOM4821", roomPassword: "s3cret" });
    const guestList = await api().get(`/tournaments/${t.id}/matches`);
    expect(JSON.stringify(guestList.body)).not.toContain("ROOM4821");

    // result submission: authorization + validation
    expect((await api(alphaCap.token).put(`/matches/${match.body.data.id}/results`, { results })).status).toBe(403);
    expect((await api(organizer.token).put(`/matches/${match.body.data.id}/results`, { results: [results[0], { ...results[1], placement: 1 }] })).status).toBe(400);
    expect((await api(organizer.token).put(`/matches/${match.body.data.id}/results`, { results: [results[0], { ...results[1], registrationId: regA.body.data.id }] })).status).toBe(400);
    expect((await api(organizer.token).put(`/matches/${match.body.data.id}/results`, { results: [{ ...results[0], placement: 9 }] })).status).toBe(400);

    const submit = await api(organizer.token).put(`/matches/${match.body.data.id}/results`, { results });
    expect(submit.status).toBe(200);
    expect(submit.body.data.map((r: { totalPoints: number }) => r.totalPoints).sort()).toEqual([12, 17]);

    // unverified results do not count and are not public
    const before = await api().get(`/tournaments/${t.id}/standings`);
    expect(before.body.data.standings.every((s: { totalPoints: number }) => s.totalPoints === 0)).toBe(true);
    expect((await api().get(`/matches/${match.body.data.id}`)).body.data.results).toHaveLength(0);

    // verification
    expect((await api(alphaCap.token).post(`/matches/${match.body.data.id}/results/verify`)).status).toBe(403);
    expect((await api(organizer.token).post(`/matches/${match.body.data.id}/results/verify`)).status).toBe(200);
    expect((await api(organizer.token).post(`/matches/${match.body.data.id}/results/verify`)).status).toBe(409);

    const standings = await api().get(`/tournaments/${t.id}/standings`);
    expect(standings.body.data.verifiedMatches).toBe(1);
    const rows = standings.body.data.standings;
    expect(rows[0]).toMatchObject({ rank: 1, displayName: alpha.name, totalPoints: 17, totalKills: 5, booyahs: 1, bestPlacement: 1 });
    expect(rows[1]).toMatchObject({ rank: 2, displayName: bravo.name, totalPoints: 12, totalKills: 3, booyahs: 0 });
    const publicMatch = await api().get(`/matches/${match.body.data.id}`);
    expect(publicMatch.body.data.results).toHaveLength(2);
    expect(publicMatch.body.data.status).toBe("COMPLETED");

    // a second match with swapped placements produces tie-break ordering by booyahs
    const match2 = await api(organizer.token).post(`/tournaments/${t.id}/matches`, { scheduledAt: days(3) });
    expect(match2.body.data.matchNumber).toBe(2);
    await api(organizer.token).put(`/matches/${match2.body.data.id}/results`, {
      results: [{ registrationId: regA.body.data.id, placement: 2, kills: 0 }, { registrationId: regB.body.data.id, placement: 1, kills: 8 }],
    });
    await api(organizer.token).post(`/matches/${match2.body.data.id}/results/verify`);
    const after = (await api().get(`/tournaments/${t.id}/standings`)).body.data.standings;
    // A: 17 + 9 = 26, B: 12 + 20 = 32
    expect(after[0]).toMatchObject({ displayName: bravo.name, totalPoints: 32, booyahs: 1 });
    expect(after[1]).toMatchObject({ displayName: alpha.name, totalPoints: 26 });

    // editing a verified result is audited with before/after and needs re-verification
    const edit = await api(organizer.token).put(`/matches/${match2.body.data.id}/results`, {
      results: [{ registrationId: regA.body.data.id, placement: 1, kills: 0 }, { registrationId: regB.body.data.id, placement: 2, kills: 8 }],
    });
    expect(edit.status).toBe(200);
    expect(edit.body.data.every((r: { status: string }) => r.status === "SUBMITTED")).toBe(true);
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, match2.body.data.id));
    const editLog = logs.find((l) => l.action === "result.edit");
    expect(editLog).toBeTruthy();
    expect(JSON.stringify(editLog!.before)).toContain("VERIFIED");
    expect(JSON.stringify(editLog!.after)).toContain("SUBMITTED");
    const afterEdit = (await api().get(`/tournaments/${t.id}/standings`)).body.data.standings;
    expect(afterEdit[0]).toMatchObject({ displayName: alpha.name, totalPoints: 17 }); // match 2 no longer counts until re-verified

    // scoring is locked once results are verified
    expect((await api(organizer.token).patch(`/tournaments/${t.id}`, { scoring: defaultScoring() })).status).toBe(409);

    // team rankings aggregate verified points across tournaments
    const teamRank = await api().get("/leaderboards/teams");
    expect(teamRank.body.data.find((r: { name: string }) => r.name === alpha.name)).toBeTruthy();
  });

  it("enforces tournament capacity and solo registration rules", async () => {
    const t = await makeTournament(organizer, { format: "SOLO", maxParticipants: 2, title: `Solo Cup ${uniq()}` });
    await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" });
    const [p1, p2, p3] = await Promise.all([registerUser("so"), registerUser("so"), registerUser("so")]);
    const solo = (p: TestUser) => ({ members: [{ userId: p.id, inGameUid: nextUid(), inGameName: p.username }] });

    expect((await api(p1.token).post(`/tournaments/${t.id}/registrations`, { members: [{ userId: p2.id, inGameUid: nextUid(), inGameName: "x" }] })).status).toBe(403);
    const r1 = await api(p1.token).post(`/tournaments/${t.id}/registrations`, solo(p1));
    expect(r1.status).toBe(201);
    expect((await api(p1.token).post(`/tournaments/${t.id}/registrations`, solo(p1))).status).toBe(409);
    expect((await api(p2.token).post(`/tournaments/${t.id}/registrations`, solo(p2))).status).toBe(201);
    const full = await api(p3.token).post(`/tournaments/${t.id}/registrations`, solo(p3));
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe("TOURNAMENT_FULL");

    // cancelling frees the slot and the player can register again
    expect((await api(p2.token).del(`/tournaments/${t.id}/registrations/${r1.body.data.id}`)).status).toBe(403);
    expect((await api(p1.token).del(`/tournaments/${t.id}/registrations/${r1.body.data.id}`)).status).toBe(204);
    expect((await api(p3.token).post(`/tournaments/${t.id}/registrations`, solo(p3))).status).toBe(201);
    expect((await api(p1.token).post(`/tournaments/${t.id}/registrations`, solo(p1))).status).toBe(409); // full again
  });

  it("closes registration after the deadline or when not open", async () => {
    const t = await makeTournament(organizer, { format: "SOLO", maxParticipants: 8, title: `Closed Cup ${uniq()}` });
    const p = await registerUser("cl");
    const body = { members: [{ userId: p.id, inGameUid: nextUid(), inGameName: p.username }] };
    const draft = await api(p.token).post(`/tournaments/${t.id}/registrations`, body);
    expect(draft.status).toBe(404); // draft is invisible
    await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_OPEN" });
    await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "REGISTRATION_CLOSED" });
    const closed = await api(p.token).post(`/tournaments/${t.id}/registrations`, body);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe("REGISTRATION_CLOSED");
    expect((await api(organizer.token).post(`/tournaments/${t.id}/status`, { status: "COMPLETED" })).status).toBe(409); // invalid transition
  });
});

describe("administration", () => {
  let admin: TestUser;
  let moderator: TestUser;

  beforeAll(async () => {
    admin = await registerUser("adm");
    await grantRole(admin.id, "SUPER_ADMIN");
    moderator = await registerUser("mod");
    await grantRole(moderator.id, "MODERATOR");
  });

  it("restricts the admin area by permission", async () => {
    const player = await registerUser("pl");
    expect((await api().get("/admin/overview")).status).toBe(401);
    expect((await api(player.token).get("/admin/overview")).status).toBe(403);
    expect((await api(player.token).get("/admin/users")).status).toBe(403);
    expect((await api(moderator.token).get("/admin/overview")).status).toBe(200);
    expect((await api(moderator.token).get("/admin/users")).status).toBe(403); // moderators cannot manage users
    expect((await api(moderator.token).get("/admin/audit-logs")).status).toBe(200);
    const overview = await api(admin.token).get("/admin/overview");
    expect(overview.status).toBe(200);
    expect(overview.body.data.users.active).toBeGreaterThan(0);
  });

  it("verifies organizations and records the decision", async () => {
    const owner = await registerUser("own");
    const org = await api(owner.token).post("/organizations", { name: `Verified Org ${uniq()}` });
    expect(org.body.data.verificationStatus).toBe("UNVERIFIED");
    expect((await api(owner.token).post(`/organizations/${org.body.data.id}/verification`, { note: "short" })).status).toBe(400);
    expect((await api(owner.token).post(`/organizations/${org.body.data.id}/verification`, { note: "Registered community with 3 years of events" })).status).toBe(200);
    expect((await api(owner.token).post(`/admin/organizations/${org.body.data.id}/verify`, { approve: true })).status).toBe(403);
    const pending = await api(admin.token).get("/admin/organizations?status=PENDING");
    expect(pending.body.data.some((o: { id: string }) => o.id === org.body.data.id)).toBe(true);
    expect((await api(admin.token).post(`/admin/organizations/${org.body.data.id}/verify`, { approve: true })).status).toBe(200);
    expect((await api().get(`/organizations/${org.body.data.slug}`)).body.data.verificationStatus).toBe("VERIFIED");
    const notes = await api(owner.token).get("/notifications");
    expect(notes.body.data.some((n: { type: string }) => n.type === "verification")).toBe(true);
  });

  it("suspends and reactivates accounts, takes effect immediately, and audits", async () => {
    const target = await registerUser("sus");
    expect((await api(admin.token).patch(`/admin/users/${target.id}`, { status: "SUSPENDED" })).status).toBe(400); // reason required
    expect((await api(admin.token).patch(`/admin/users/${target.id}`, { status: "SUSPENDED", reason: "Cheating in lobby" })).status).toBe(200);
    expect((await api(target.token).get("/auth/me")).status).toBe(403);
    expect((await api().post("/auth/login", { identifier: target.email, password: target.password })).status).toBe(403);
    expect((await api(admin.token).patch(`/admin/users/${target.id}`, { status: "ACTIVE" })).status).toBe(200);
    expect((await api(target.token).get("/auth/me")).status).toBe(200);
    expect((await api(admin.token).patch(`/admin/users/${admin.id}`, { status: "SUSPENDED", reason: "oops" })).status).toBe(409);
    const logs = await api(admin.token).get("/admin/audit-logs?entityType=user");
    expect(logs.body.data.some((l: { action: string; entityId: string }) => l.action === "user.suspend" && l.entityId === target.id)).toBe(true);
  });

  it("changes roles through the backend only and applies them immediately", async () => {
    const target = await registerUser("rol");
    const body = { title: "Role Cup Open", format: "SOLO", maxParticipants: 8, registrationDeadline: days(2), startsAt: days(3) };
    expect((await api(target.token).post("/tournaments", body)).status).toBe(403);
    expect((await api(target.token).put(`/admin/users/${target.id}/roles`, { roles: ["SUPER_ADMIN"] })).status).toBe(403); // self-escalation
    expect((await api(moderator.token).put(`/admin/users/${target.id}/roles`, { roles: ["ORGANIZER"] })).status).toBe(403);
    expect((await api(admin.token).put(`/admin/users/${target.id}/roles`, { roles: ["ORGANIZER"] })).status).toBe(200);
    expect((await api(target.token).post("/tournaments", body)).status).toBe(201);
    expect((await api(admin.token).put(`/admin/users/${target.id}/roles`, { roles: [] })).status).toBe(200);
    expect((await api(target.token).post("/tournaments", body)).status).toBe(403);
    const [row] = await db.select({ status: users.status }).from(users).where(eq(users.id, target.id));
    expect(row.status).toBe("ACTIVE");
  });
});
