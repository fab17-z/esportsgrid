import { beforeAll, describe, expect, it } from "vitest";
import { syncRbac } from "../src/lib/rbac.js";
import { api, grantRole, nextUid, playedTournament, registerUser } from "./helpers.js";

beforeAll(async () => {
  await syncRbac();
});

describe("Universal Esports ID and QR identity", () => {
  it("issues a unique Esports ID and a public verification payload that masks UIDs", async () => {
    const p = await registerUser("idp");
    const uid = nextUid();
    await api(p.token).post("/users/me/game-accounts", { inGameUid: uid, inGameName: "Ghost" });
    const me = await api(p.token).get("/identity/me");
    expect(me.status).toBe(200);
    expect(me.body.data.esportsId).toMatch(/^EG[0-9A-F]{8}$/);
    expect(me.body.data.gameAccounts[0].uid).toBe(uid); // the owner sees the full UID

    const pub = await api().get(`/identity/${me.body.data.esportsId}`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.username).toBe(p.username);
    expect(pub.body.data.gameAccounts[0].uid).not.toBe(uid);
    expect(pub.body.data.gameAccounts[0].uid.endsWith(uid.slice(-4))).toBe(true);
    expect(JSON.stringify(pub.body)).not.toContain(p.email);
    expect((await api().get(`/identity/${me.body.data.esportsId.toLowerCase()}`)).status).toBe(200);
    expect((await api().get("/identity/EGDOESNOTEXIST")).status).toBe(404);
    expect((await api().get("/identity/me")).status).toBe(401);
  });

  it("respects privacy: private profiles are hidden and section toggles apply", async () => {
    const p = await registerUser("prv");
    const other = await registerUser("oth");
    const key = (await api(p.token).get("/identity/me")).body.data.esportsId;
    expect((await api(other.token).get(`/identity/${key}`)).body.data.stats).not.toBeNull();
    await api(p.token).patch("/users/me/profile", { showStats: false, showTrust: false });
    const hidden = await api(other.token).get(`/identity/${key}`);
    expect(hidden.body.data.stats).toBeNull();
    expect(hidden.body.data.trust).toBeNull();
    expect((await api(p.token).get("/identity/me")).body.data.stats).not.toBeNull(); // owner still sees it
    await api(p.token).patch("/users/me/profile", { isPublic: false });
    expect((await api(other.token).get(`/identity/${key}`)).status).toBe(404);
    expect((await api(p.token).get(`/identity/${key}`)).status).toBe(200);
  });
});

describe("Achievement Vault", () => {
  it("keeps self-claims pending until a moderator verifies them", async () => {
    const p = await registerUser("ach");
    const mod = await registerUser("mod");
    await grantRole(mod.id, "MODERATOR");
    const claim = await api(p.token).post("/achievements", { kind: "CERTIFICATE", title: "Regional qualifier certificate", evidenceUrl: "https://example.com/cert.png" });
    expect(claim.status).toBe(201);
    expect(claim.body.data.status).toBe("PENDING");
    expect((await api(p.token).post("/achievements", { kind: "PLACEMENT", title: "Fake first place" })).status).toBe(400); // placements are never self-claimed

    const key = (await api(p.token).get("/identity/me")).body.data.esportsId;
    expect((await api().get(`/identity/${key}`)).body.data.achievements).toHaveLength(0);

    expect((await api(p.token).get("/moderation/achievements")).status).toBe(403);
    expect((await api(p.token).post(`/moderation/achievements/${claim.body.data.id}/review`, { approve: true })).status).toBe(403);
    expect((await api(mod.token).post(`/moderation/achievements/${claim.body.data.id}/review`, { approve: true })).status).toBe(200);
    expect((await api(mod.token).post(`/moderation/achievements/${claim.body.data.id}/review`, { approve: true })).status).toBe(409);
    expect((await api().get(`/identity/${key}`)).body.data.achievements).toHaveLength(1);
    expect((await api(p.token).del(`/achievements/${claim.body.data.id}`)).status).toBe(409); // verified records can't be withdrawn
  });

  it("lets the organizer issue awards to participants only, and auto-issue placements idempotently", async () => {
    const g = await playedTournament();
    const stranger = await registerUser("str");
    const award = { username: g.alpha[1].username, kind: "AWARD", title: "Most valuable player" };
    expect((await api(stranger.token).post(`/tournaments/${g.t.id}/achievements`, award)).status).toBe(403);
    expect((await api(g.organizer.token).post(`/tournaments/${g.t.id}/achievements`, { ...award, username: stranger.username })).status).toBe(400);
    expect((await api(g.organizer.token).post(`/tournaments/${g.t.id}/achievements`, award)).status).toBe(201);

    expect((await api(stranger.token).post(`/tournaments/${g.t.id}/achievements/auto-issue`)).status).toBe(403);
    const first = await api(g.organizer.token).post(`/tournaments/${g.t.id}/achievements/auto-issue`);
    expect(first.status).toBe(200);
    expect(first.body.data.issued).toBe(8); // both squads placed in the top 3
    expect((await api(g.organizer.token).post(`/tournaments/${g.t.id}/achievements/auto-issue`)).body.data.issued).toBe(0);

    const mine = await api(g.alpha[0].token).get("/achievements/me");
    const placement = mine.body.data.find((a: { kind: string }) => a.kind === "PLACEMENT");
    expect(placement).toMatchObject({ placement: 1, status: "APPROVED" });
    expect(placement.title).toContain("1st place");
  });
});

describe("Trust Passport", () => {
  it("computes a transparent score from verified data and keeps private records private", async () => {
    const g = await playedTournament();
    const player = g.alpha[2];
    const mod = await registerUser("mod");
    await grantRole(mod.id, "MODERATOR");
    const viewer = await registerUser("vw");

    const key = (await api(player.token).get("/identity/me")).body.data.esportsId;
    const before = (await api(viewer.token).get(`/identity/${key}`)).body.data;
    expect(before.stats).toMatchObject({ matches: 1, kills: 5, booyahs: 1, tournaments: 1 });
    expect(before.trust.reliability).toMatchObject({ completed: 1, noShows: 0, rate: 1 });
    const total = before.trust.breakdown.reduce((n: number, i: { points: number }) => n + i.points, 0);
    expect(before.trust.score).toBe(total - before.trust.penalty.points);
    const base = before.trust.score;

    // verification request -> moderator approval raises the score by the verified-identity points
    const req = await api(player.token).post("/verification-requests", { kind: "PLAYER", note: "Please verify my account, I am a regular player." });
    expect(req.status).toBe(201);
    expect((await api(player.token).post("/verification-requests", { kind: "PLAYER", note: "Duplicate pending request here" })).status).toBe(409);
    expect((await api(viewer.token).post(`/moderation/verification-requests/${req.body.data.id}/review`, { approve: true })).status).toBe(403);
    expect((await api(mod.token).post(`/moderation/verification-requests/${req.body.data.id}/review`, { approve: true })).status).toBe(200);
    const verified = (await api(viewer.token).get(`/identity/${key}`)).body.data;
    expect(verified.verificationStatus).toBe("VERIFIED");
    expect(verified.trust.score).toBe(base + 25);

    // organization endorsement is public and counted; non-owners cannot endorse
    expect((await api(viewer.token).post("/trust/endorsements", { username: player.username, title: "Great teammate" })).status).toBe(403);
    expect((await api(g.organizer.token).post("/trust/endorsements", { username: player.username, title: "Reliable and professional" })).status).toBe(201);
    expect((await api(viewer.token).get(`/identity/${key}`)).body.data.trust.score).toBe(base + 25 + 5);

    // a PRIVATE disciplinary record is visible to the player and staff only, and does not change the public score
    const rec = await api(mod.token).post("/moderation/trust-records", { username: player.username, kind: "DISCIPLINARY", title: "Late to lobby (warning)" });
    expect(rec.status).toBe(201);
    expect(rec.body.data.visibility).toBe("PRIVATE");
    const titles = (token: string) => api(token).get(`/identity/${key}`).then((r) => r.body.data.trust.records.map((x: { title: string }) => x.title));
    expect(await titles(viewer.token)).not.toContain("Late to lobby (warning)");
    expect(await titles(player.token)).toContain("Late to lobby (warning)");
    expect(await titles(mod.token)).toContain("Late to lobby (warning)");
    expect((await api(viewer.token).get(`/identity/${key}`)).body.data.trust.score).toBe(base + 30);

    // a PUBLIC warning lowers the score by 15; revocation restores it
    const pub = await api(mod.token).post("/moderation/trust-records", { username: player.username, kind: "WARNING", title: "Public warning", visibility: "PUBLIC" });
    expect((await api(viewer.token).get(`/identity/${key}`)).body.data.trust.score).toBe(base + 15);
    expect((await api(viewer.token).del(`/trust/records/${pub.body.data.id}`)).status).toBe(403);
    expect((await api(mod.token).del(`/trust/records/${pub.body.data.id}`)).status).toBe(200);
    expect((await api(viewer.token).get(`/identity/${key}`)).body.data.trust.score).toBe(base + 30);
    expect((await api(player.token).get("/notifications")).body.data.some((n: { type: string }) => n.type === "trust")).toBe(true);
  });

  it("grants marketplace roles through verification approval", async () => {
    const p = await registerUser("sel");
    const mod = await registerUser("mod");
    await grantRole(mod.id, "MODERATOR");
    const req = await api(p.token).post("/verification-requests", { kind: "SELLER", note: "I run a legitimate top-up shop in Rajshahi." });
    await api(mod.token).post(`/moderation/verification-requests/${req.body.data.id}/review`, { approve: true });
    expect((await api(p.token).get("/auth/me")).body.data.roles).toContain("SELLER");
    expect((await api(p.token).post("/verification-requests", { kind: "SELLER", note: "Applying again by mistake" })).status).toBe(409);
  });
});
