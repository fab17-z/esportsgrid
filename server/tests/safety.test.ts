import { describe, expect, it } from "vitest";
import request from "supertest";
import { api, app, grantRole, registerUser } from "./helpers.js";

const upload = (token: string, type: string, body: Buffer) => request(app).post("/api/v1/uploads").set("Authorization", `Bearer ${token}`).set("Content-Type", type).send(body);

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const longText = "This is a sufficiently long description of what happened.";

async function activeContract() {
  const a = await registerUser("ca");
  const b = await registerUser("cb");
  const c = await api(a.token).post("/contracts", { kind: "PLAYER", title: "Scrim partner agreement", body: "Both parties agree to play scrims twice a week for one month.", parties: [{ username: b.username, role: "Player" }] });
  expect(c.status).toBe(201);
  const id = c.body.data.id as string;
  expect((await api(a.token).post(`/contracts/${id}/send`, { consent: true })).status).toBe(200);
  return { a, b, id };
}

describe("contracts", () => {
  it("requires consent, records acceptance with hash, and activates when all accept", async () => {
    const { a, b, id } = await activeContract();
    expect((await api(b.token).post(`/contracts/${id}/respond`, { accept: true })).status).toBe(400); // no consent
    expect((await api(b.token).post(`/contracts/${id}/respond`, { accept: true, consent: true, legalReviewObtained: true })).status).toBe(200);
    const d = await api(a.token).get(`/contracts/${id}`);
    expect(d.body.data.status).toBe("ACTIVE");
    expect(JSON.stringify(d.body.data)).toMatch(/not legal advice|legally binding/i);
    expect((await api(b.token).post(`/contracts/${id}/respond`, { accept: true, consent: true })).status).toBe(409);
  });
  it("is invisible to non-parties and cannot be edited after sending", async () => {
    const { a, id } = await activeContract();
    const stranger = await registerUser("st");
    expect((await api(stranger.token).get(`/contracts/${id}`)).status).toBe(404);
    expect((await api(a.token).patch(`/contracts/${id}`, { title: "Changed title" })).status).toBe(409);
    const mod = await registerUser("mo");
    await grantRole(mod.id, "MODERATOR");
    expect((await api(mod.token).get(`/contracts/${id}`)).status).toBe(404); // staff only via assigned dispute
  });
  it("decline ends the agreement", async () => {
    const { b, id, a } = await activeContract();
    expect((await api(b.token).post(`/contracts/${id}/respond`, { accept: false })).status).toBe(200);
    expect((await api(a.token).get(`/contracts/${id}`)).body.data.status).toBe("DECLINED");
  });
});

describe("uploads", () => {
  it("accepts a real image, rejects spoofed content, and restricts reading to owner", async () => {
    const u = await registerUser("up");
    const res = await upload(u.token, "image/png", PNG);
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    const got = await api(u.token).get(`/uploads/${id}/file`);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("image/png");
    const other = await registerUser("up2");
    expect((await api(other.token).get(`/uploads/${id}/file`)).status).toBe(404);
    const bad = await upload(u.token, "image/png", Buffer.from("<html><script>alert(1)</script></html>"));
    expect(bad.status).toBe(400);
    expect((await api().get(`/uploads/${id}/file`)).status).toBe(401);
  });
});

describe("disputes", () => {
  it("runs open → assign → decide → appeal with a different moderator", async () => {
    const a = await registerUser("da");
    const b = await registerUser("db");
    const mod1 = await registerUser("m1");
    const mod2 = await registerUser("m2");
    await grantRole(mod1.id, "MODERATOR");
    await grantRole(mod2.id, "MODERATOR");

    const open = await api(a.token).post("/disputes", { category: "PRIZE_PAYMENT", title: "Prize not paid", description: longText, againstUsername: b.username });
    expect(open.status).toBe(201);
    const id = open.body.data.id;
    expect((await api(b.token).get(`/disputes/${id}`)).status).toBe(200);
    const stranger = await registerUser("sx");
    expect((await api(stranger.token).get(`/disputes/${id}`)).status).toBe(404);
    expect((await api(a.token).post("/disputes", { category: "OTHER", title: "Self dispute", description: longText, againstUsername: a.username })).status).toBe(400);

    expect((await api(a.token).post(`/disputes/${id}/evidence`, { url: "https://example.com/proof" })).status).toBe(201);
    expect((await api(mod1.token).post(`/moderation/disputes/${id}/assign`)).status).toBe(200);
    expect((await api(mod1.token).post(`/moderation/disputes/${id}/note`, { body: "Internal thinking" })).status).toBe(200);
    const partyView = await api(a.token).get(`/disputes/${id}`);
    expect(JSON.stringify(partyView.body.data.messages)).not.toContain("Internal thinking");
    const staffView = await api(mod1.token).get(`/disputes/${id}`);
    expect(JSON.stringify(staffView.body.data.messages)).toContain("Internal thinking");

    expect((await api(a.token).post(`/disputes/${id}/appeal`, { message: "Please reconsider this decision for me" })).status).toBe(409); // not decided
    expect((await api(mod1.token).post(`/moderation/disputes/${id}/resolve`, { outcome: "REJECTED", resolution: "Insufficient evidence was provided by the reporter." })).status).toBe(200);
    expect((await api(a.token).post(`/disputes/${id}/messages`, { body: "hello" })).status).toBe(409);
    expect((await api(a.token).post(`/disputes/${id}/appeal`, { message: "I have more evidence and the decision missed the screenshots." })).status).toBe(200);
    expect((await api(mod1.token).post(`/moderation/disputes/${id}/assign`)).status).toBe(403); // same moderator
    expect((await api(mod2.token).post(`/moderation/disputes/${id}/assign`)).status).toBe(200);
    expect((await api(mod2.token).post(`/moderation/disputes/${id}/resolve`, { outcome: "RESOLVED", resolution: "On appeal the evidence supports the reporter." })).status).toBe(200);
    expect((await api(a.token).post(`/disputes/${id}/appeal`, { message: "Another appeal that should not be allowed" })).status).toBe(409);
  });
  it("a party cannot moderate and normal users cannot use staff routes", async () => {
    const a = await registerUser("dp");
    expect((await api(a.token).get("/moderation/disputes")).status).toBe(403);
    expect((await api().get("/disputes")).status).toBe(401);
  });
});

describe("reports and risk warnings", () => {
  it("requires evidence, blocks duplicates, and a warning becomes public on the target identity", async () => {
    const r = await registerUser("rp");
    const t = await registerUser("tg");
    const mod = await registerUser("mr");
    await grantRole(mod.id, "MODERATOR");
    expect((await api(r.token).post("/reports", { targetUsername: t.username, category: "SCAM", description: longText })).status).toBe(400); // no evidence
    const rep = await api(r.token).post("/reports", { targetUsername: t.username, category: "SCAM", description: longText, evidenceUrls: ["https://example.com/x"] });
    expect(rep.status).toBe(201);
    expect((await api(r.token).post("/reports", { targetUsername: t.username, category: "SCAM", description: longText, evidenceUrls: ["https://example.com/y"] })).status).toBe(409);
    expect((await api(r.token).post("/reports", { targetUsername: r.username, category: "SCAM", description: longText, evidenceUrls: ["https://example.com/y"] })).status).toBe(400);

    const id = rep.body.data.id;
    expect((await api(mod.token).post(`/moderation/reports/${id}/decide`, { decision: "WARN", note: "Verified the screenshots" })).status).toBe(400); // needs message
    expect((await api(mod.token).post(`/moderation/reports/${id}/decide`, { decision: "RESTRICT", note: "Clear scam behaviour", warningMessage: undefined })).status).toBe(403); // admin only
    expect((await api(mod.token).post(`/moderation/reports/${id}/decide`, { decision: "WARN", note: "Verified the screenshots", warningMessage: "Reported for payment disputes. Be careful." })).status).toBe(200);
    const pub = await api().get(`/identity/${t.username}`);
    expect(pub.status).toBe(200);
    expect(JSON.stringify(pub.body.data.riskWarnings)).toContain("Be careful");
    expect(JSON.stringify(pub.body.data)).not.toContain(r.username); // reporter never exposed
    expect((await api(mod.token).post(`/moderation/reports/${id}/decide`, { decision: "DISMISS", note: "Changing my mind later" })).status).toBe(409);
    const mine = await api(r.token).get("/reports/mine");
    expect(mine.body.data[0].outcome).toBe("Action was taken");
    expect(JSON.stringify(mine.body.data)).not.toContain("Verified the screenshots");
  });
  it("admin can restrict and the account is locked out", async () => {
    const r = await registerUser("ra");
    const t = await registerUser("tb");
    const admin = await registerUser("ad");
    await grantRole(admin.id, "SUPER_ADMIN");
    const rep = await api(r.token).post("/reports", { targetUsername: t.username, category: "CHEATING", description: longText, evidenceUrls: ["https://example.com/z"] });
    expect((await api(admin.token).post(`/moderation/reports/${rep.body.data.id}/decide`, { decision: "RESTRICT", note: "Confirmed repeated cheating" })).status).toBe(200);
    const login = await api().post("/auth/login", { identifier: t.email, password: t.password });
    expect(login.status).toBeGreaterThanOrEqual(401);
  });
});
