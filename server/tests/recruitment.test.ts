import { beforeAll, describe, expect, it } from "vitest";
import { syncRbac } from "../src/lib/rbac.js";
import { api, days, grantRole, makeTeam, nextUid, playedTournament, registerUser, uniq } from "./helpers.js";

beforeAll(async () => {
  await syncRbac();
});

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

describe("network", () => {
  it("lets players follow organizations and see follower counts", async () => {
    const owner = await registerUser("own");
    const fan = await registerUser("fan");
    const org = await api(owner.token).post("/organizations", { name: `Net Org ${uniq()}`, description: "Org for follow tests" });
    const id = org.body.data.id;
    expect((await api().post(`/network/follow/${id}`)).status).toBe(401);
    expect((await api(fan.token).post(`/network/follow/${id}`)).status).toBe(200);
    expect((await api(fan.token).post(`/network/follow/${id}`)).status).toBe(200); // idempotent
    expect((await api().get(`/network/org/${id}`)).body.data).toEqual({ followers: 1, following: false });
    expect((await api(fan.token).get(`/network/org/${id}`)).body.data.following).toBe(true);
    expect((await api(fan.token).get("/network/following")).body.data).toHaveLength(1);
    await api(fan.token).del(`/network/follow/${id}`);
    expect((await api().get(`/network/org/${id}`)).body.data.followers).toBe(0);
  });

  it("handles connection requests: no self/duplicate/reverse-duplicate, only the addressee responds", async () => {
    const a = await registerUser("ca");
    const b = await registerUser("cb");
    const c = await registerUser("cc");
    expect((await api(a.token).post("/network/connections", { username: a.username })).status).toBe(400);
    const req = await api(a.token).post("/network/connections", { username: b.username });
    expect(req.status).toBe(201);
    expect((await api(a.token).post("/network/connections", { username: b.username })).status).toBe(409);
    expect((await api(b.token).post("/network/connections", { username: a.username })).status).toBe(409); // reverse pair is the same connection
    expect((await api(c.token).post(`/network/connections/${req.body.data.id}/respond`, { accept: true })).status).toBe(404);
    expect((await api(a.token).post(`/network/connections/${req.body.data.id}/respond`, { accept: true })).status).toBe(404); // requester can't self-accept
    expect((await api(b.token).get("/network/connections")).body.data[0]).toMatchObject({ direction: "INCOMING", status: "PENDING", username: a.username });
    expect((await api(b.token).post(`/network/connections/${req.body.data.id}/respond`, { accept: true })).status).toBe(200);
    expect((await api(b.token).post(`/network/connections/${req.body.data.id}/respond`, { accept: false })).status).toBe(409);
    expect((await api(a.token).get("/network/connections")).body.data[0].status).toBe("ACCEPTED");
    expect((await api(a.token).get("/notifications")).body.data.some((n: { title: string }) => n.title.includes("accepted"))).toBe(true);
  });

  it("filters public player discovery", async () => {
    const p = await registerUser("disc");
    await api(p.token).patch("/users/me/profile", { preferredRole: "Sniper", city: "Rajshahi", lookingForTeam: true });
    const hit = await api().get(`/players?q=${p.username}&role=Sniper&city=rajsh&lookingForTeam=true`);
    expect(hit.body.data).toHaveLength(1);
    expect((await api().get(`/players?q=${p.username}&role=Rusher`)).body.data).toHaveLength(0);
    expect((await api().get(`/players?q=${p.username}&verified=true`)).body.data).toHaveLength(0);
  });
});

describe("recruitment, tryouts and applications", () => {
  it("only team captains and organization managers can publish; validates input", async () => {
    const captain = await registerUser("cap");
    const outsider = await registerUser("out");
    const team = await makeTeam(captain, [], `Rec ${uniq()}`);
    const base = { kind: "RECRUITMENT", teamId: team.teamId, title: "Looking for a rusher", roleWanted: "Rusher" };
    expect((await api().post("/recruitment", base)).status).toBe(401);
    expect((await api(outsider.token).post("/recruitment", base)).status).toBe(403);
    expect((await api(captain.token).post("/recruitment", { ...base, title: "x" })).status).toBe(400);
    expect((await api(captain.token).post("/recruitment", { kind: "RECRUITMENT", title: "No owner given" })).status).toBe(400);
    expect((await api(captain.token).post("/recruitment", { ...base, kind: "TRYOUT" })).status).toBe(400); // needs a date
    expect((await api(captain.token).post("/recruitment", { ...base, kind: "TRYOUT", eventAt: hours(-2) })).status).toBe(400);
    expect((await api(captain.token).post("/recruitment", base)).status).toBe(201);
  });

  it("runs the tryout flow: apply, no duplicates, shortlist, select sends a team invite", async () => {
    const captain = await registerUser("cap");
    const player = await registerUser("pl");
    const other = await registerUser("ot");
    const team = await makeTeam(captain, [], `Try ${uniq()}`);
    const post = await api(captain.token).post("/recruitment", { kind: "TRYOUT", teamId: team.teamId, title: "Open tryout this week", roleWanted: "Support", eventAt: hours(48), location: "Online (Discord)", slots: 2 });
    expect(post.status).toBe(201);
    const id = post.body.data.id;

    expect((await api().get(`/recruitment?kind=TRYOUT&q=Open tryout`)).body.data.some((p: { id: string }) => p.id === id)).toBe(true);
    expect((await api().get(`/recruitment/${id}`)).body.data.canManage).toBe(false);
    expect((await api(captain.token).get(`/recruitment/${id}`)).body.data.canManage).toBe(true);

    expect((await api(captain.token).post(`/recruitment/${id}/apply`, {})).status).toBe(400); // own post
    expect((await api().post(`/recruitment/${id}/apply`, {})).status).toBe(401);
    const apply = await api(player.token).post(`/recruitment/${id}/apply`, { message: "I main support and I'm free all week." });
    expect(apply.status).toBe(201);
    expect((await api(player.token).post(`/recruitment/${id}/apply`, {})).status).toBe(409);
    expect((await api(player.token).get(`/recruitment/${id}`)).body.data.myApplication.status).toBe("APPLIED");
    expect((await api(captain.token).get("/notifications")).body.data.some((n: { title: string }) => n.title.includes("applied"))).toBe(true);

    // only managers see applications and decide
    expect((await api(other.token).get(`/recruitment/${id}/applications`)).status).toBe(403);
    expect((await api(player.token).patch(`/recruitment/applications/${apply.body.data.id}`, { status: "SELECTED" })).status).toBe(403);
    const list = await api(captain.token).get(`/recruitment/${id}/applications`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ username: player.username, status: "APPLIED" });
    expect((await api(captain.token).get("/recruitment/mine/posts")).body.data.find((p: { id: string }) => p.id === id).applicants).toBe(1);

    expect((await api(captain.token).patch(`/recruitment/applications/${apply.body.data.id}`, { status: "SHORTLISTED", note: "See you at the tryout" })).status).toBe(200);
    expect((await api(captain.token).patch(`/recruitment/applications/${apply.body.data.id}`, { status: "SELECTED" })).status).toBe(200);
    const mine = await api(player.token).get("/recruitment/mine/applications");
    expect(mine.body.data[0]).toMatchObject({ status: "SELECTED", title: "Open tryout this week" });
    const invites = await api(player.token).get("/teams/invites/mine");
    expect(invites.body.data.some((i: { teamId?: string; team?: { id: string } }) => i.teamId === team.teamId || i.team?.id === team.teamId)).toBe(true);

    // closing a post stops new applications; withdrawn applicants can reapply only while open
    expect((await api(captain.token).patch(`/recruitment/${id}`, { status: "CLOSED" })).status).toBe(200);
    expect((await api(other.token).post(`/recruitment/${id}/apply`, {})).status).toBe(409);
    expect((await api().get("/recruitment?q=Open tryout")).body.data.some((p: { id: string }) => p.id === id)).toBe(false);
  });

  it("enforces minimum verified tournament experience", async () => {
    const g = await playedTournament();
    const veteran = g.alpha[1];
    const rookie = await registerUser("rk");
    const captain = await registerUser("cap");
    const team = await makeTeam(captain, [], `Exp ${uniq()}`);
    const post = await api(captain.token).post("/recruitment", { kind: "RECRUITMENT", teamId: team.teamId, title: "Experienced player wanted", minTournaments: 1 });
    const r = await api(rookie.token).post(`/recruitment/${post.body.data.id}/apply`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("REQUIREMENTS_NOT_MET");
    expect((await api(veteran.token).post(`/recruitment/${post.body.data.id}/apply`, {})).status).toBe(201);
    expect((await api(veteran.token).post(`/recruitment/${post.body.data.id}/withdraw`)).status).toBe(200);
    expect((await api(veteran.token).post(`/recruitment/${post.body.data.id}/apply`, {})).status).toBe(201); // may reapply after withdrawing
  });

  it("recommends players from verified data and explains every point", async () => {
    const g = await playedTournament();
    const star = g.alpha[0];
    await api(star.token).patch("/users/me/profile", { preferredRole: "Rusher", lookingForTeam: true });
    const rookie = await registerUser("rk");
    await api(rookie.token).patch("/users/me/profile", { preferredRole: "Rusher", lookingForTeam: true });
    const captain = await registerUser("cap");
    const team = await makeTeam(captain, [], `Rcm ${uniq()}`);
    const post = await api(captain.token).post("/recruitment", { kind: "RECRUITMENT", teamId: team.teamId, title: "Rusher wanted urgently", roleWanted: "Rusher" });
    expect((await api(rookie.token).get(`/recruitment/${post.body.data.id}/recommendations`)).status).toBe(403);
    const rec = await api(captain.token).get(`/recruitment/${post.body.data.id}/recommendations`);
    const names = rec.body.data.map((c: { username: string }) => c.username);
    expect(names).toContain(star.username);
    expect(names).toContain(rookie.username);
    expect(names.indexOf(star.username)).toBeLessThan(names.indexOf(rookie.username));
    const top = rec.body.data.find((c: { username: string }) => c.username === star.username);
    expect(top.reasons.join(" ")).toMatch(/verified tournament/);
    expect(top.score).toBeGreaterThan(rec.body.data.find((c: { username: string }) => c.username === rookie.username).score);
  });
});

describe("availability calendar and emergency substitutes", () => {
  it("manages availability slots with validation and ownership", async () => {
    const p = await registerUser("av");
    const other = await registerUser("ov");
    expect((await api().get("/availability")).status).toBe(401);
    expect((await api(p.token).post("/availability", { startsAt: hours(5), endsAt: hours(3) })).status).toBe(400);
    expect((await api(p.token).post("/availability", { startsAt: hours(1), endsAt: hours(24 * 30) })).status).toBe(400);
    const slot = await api(p.token).post("/availability", { startsAt: hours(2), endsAt: hours(6), note: "Evenings" });
    expect(slot.status).toBe(201);
    expect((await api(other.token).del(`/availability/${slot.body.data.id}`)).status).toBe(404);
    expect((await api(p.token).get("/availability")).body.data).toHaveLength(1);
    await api(p.token).del(`/availability/${slot.body.data.id}`);
    expect((await api(p.token).get("/availability")).body.data).toHaveLength(0);
  });

  it("alerts available players when a substitute is needed, and merges events into the calendar", async () => {
    const free = await registerUser("fr");
    const busy = await registerUser("bz");
    const captain = await registerUser("cap");
    await api(free.token).patch("/users/me/profile", { preferredRole: "Support" });
    await api(busy.token).patch("/users/me/profile", { preferredRole: "Support" });
    await api(free.token).post("/availability", { startsAt: hours(1), endsAt: hours(10) });
    await api(busy.token).post("/availability", { status: "UNAVAILABLE", startsAt: hours(1), endsAt: hours(10) });
    const team = await makeTeam(captain, [], `Sub ${uniq()}`);
    const sub = await api(captain.token).post("/recruitment", { kind: "SUBSTITUTE", teamId: team.teamId, title: "Need a support sub tonight", roleWanted: "Support", eventAt: hours(5) });
    expect(sub.status).toBe(201);
    const alert = (token: string) => api(token).get("/notifications").then((r) => r.body.data.some((n: { title: string }) => n.title.startsWith("Substitute needed")));
    expect(await alert(free.token)).toBe(true);
    expect(await alert(busy.token)).toBe(false);

    await api(free.token).post(`/recruitment/${sub.body.data.id}/apply`, {});
    const cal = await api(free.token).get("/calendar");
    expect(cal.status).toBe(200);
    expect(cal.body.data.availability).toHaveLength(1);
    expect(cal.body.data.events.some((e: { type: string; id: string }) => e.type === "TRYOUT" && e.id === sub.body.data.id)).toBe(true);

    // tournament matches appear for rostered players
    const g = await playedTournament();
    const c2 = await api(g.alpha[2].token).get(`/calendar?from=${encodeURIComponent(days(0))}&to=${encodeURIComponent(days(10))}`);
    expect(c2.body.data.events.some((e: { type: string }) => e.type === "MATCH")).toBe(true);
    expect((await api(free.token).get("/calendar?from=bad")).status).toBe(400);
    expect(nextUid()).toBeTruthy();
    void grantRole;
  });
});
