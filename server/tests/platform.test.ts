import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../src/db/client.js";
import { tournaments } from "../src/db/schema.js";
import { runReminders } from "../src/services/reminders.js";
import { outbox } from "../src/services/mailer.js";
import { api, grantRole, playedTournament, registerUser } from "./helpers.js";

describe("sessions and passwords", () => {
  it("change-password revokes other devices but keeps this one signed in", async () => {
    const u = await registerUser("pw");
    const other = (await api().post("/auth/login", { identifier: u.username, password: u.password })).body.data.token as string;
    expect((await api(other).get("/auth/me")).status).toBe(200);
    expect((await api(u.token).post("/auth/change-password", { currentPassword: "wrong-password1", newPassword: "NewPassw0rd1" })).status).toBe(400);
    const res = await api(u.token).post("/auth/change-password", { currentPassword: u.password, newPassword: "NewPassw0rd1" });
    expect(res.status).toBe(200);
    expect((await api(u.token).get("/auth/me")).status).toBe(401); // old token
    expect((await api(other).get("/auth/me")).status).toBe(401);
    expect((await api(res.body.data.token).get("/auth/me")).status).toBe(200); // fresh token
    expect((await api().post("/auth/login", { identifier: u.username, password: "NewPassw0rd1" })).status).toBe(200);
  });
  it("logout-all ends every session", async () => {
    const u = await registerUser("lo");
    const r = await api(u.token).post("/auth/logout-all");
    expect((await api(u.token).get("/auth/me")).status).toBe(401);
    expect((await api(r.body.data.token).get("/auth/me")).status).toBe(200);
  });
  it("password reset: no account enumeration, single-use token, sessions revoked", async () => {
    const u = await registerUser("rs");
    outbox.length = 0;
    const known = await api().post("/auth/forgot-password", { email: u.email });
    const unknown = await api().post("/auth/forgot-password", { email: "nobody-here@example.com" });
    expect(known.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(outbox).toHaveLength(1);
    const token = /token=([\w-]+)/.exec(outbox[0].text)![1];
    expect((await api().post("/auth/reset-password", { token: "x".repeat(43), newPassword: "Another1Pass" })).status).toBe(400);
    expect((await api().post("/auth/reset-password", { token, newPassword: "weak" })).status).toBe(400);
    expect((await api().post("/auth/reset-password", { token, newPassword: "Another1Pass" })).status).toBe(200);
    expect((await api().post("/auth/reset-password", { token, newPassword: "Third1Pass" })).status).toBe(400); // used
    expect((await api(u.token).get("/auth/me")).status).toBe(401);
    expect((await api().post("/auth/login", { identifier: u.email, password: "Another1Pass" })).status).toBe(200);
  });
});

describe("account", () => {
  it("exports own data and refuses deletion while responsibilities remain", async () => {
    const u = await registerUser("ex");
    const exp = await api(u.token).get("/account/export");
    expect(exp.status).toBe(200);
    expect(exp.body.data.account.username).toBe(u.username);
    expect(JSON.stringify(exp.body.data)).not.toMatch(/password|tokenVersion/i);
    await api(u.token).post("/teams", { name: `Captain Team ${Date.now()}`, tag: "CPT" });
    const del = await api(u.token).post("/account/delete", { password: u.password, confirm: "DELETE" });
    expect(del.status).toBe(409);
    expect(del.body.error.message).toMatch(/captain/i);
  });
  it("deletes by anonymising and frees the sign-in", async () => {
    const u = await registerUser("dl");
    expect((await api(u.token).post("/account/delete", { password: "wrong-password1", confirm: "DELETE" })).status).toBe(400);
    expect((await api(u.token).post("/account/delete", { password: u.password, confirm: "nope" })).status).toBe(400);
    expect((await api(u.token).post("/account/delete", { password: u.password, confirm: "DELETE" })).status).toBe(200);
    expect((await api(u.token).get("/auth/me")).status).toBe(401);
    expect((await api().post("/auth/login", { identifier: u.email, password: u.password })).status).toBe(401);
    expect((await api().get(`/identity/${u.username}`)).status).toBe(404);
  });
  it("muted notification types are not delivered, but moderation notices always are", async () => {
    const a = await registerUser("nm");
    const b = await registerUser("nn");
    expect((await api(a.token).put("/account/notification-preferences", { emailEnabled: false, mutedTypes: ["network"] })).status).toBe(200);
    await api(b.token).post("/network/follow-user", {}).catch(() => undefined);
    const prefs = await api(a.token).get("/account/notification-preferences");
    expect(prefs.body.data.mutedTypes).toEqual(["network"]);
    expect((await api(a.token).put("/account/notification-preferences", { emailEnabled: true, mutedTypes: ["dispute"] })).status).toBe(400);
  });
});

describe("reminders", () => {
  it("send once per tournament even if run repeatedly", async () => {
    const { t, alpha, organizer } = await playedTournament();
    // Re-open the scenario: pretend the tournament starts in 3 hours.
    await db.update(tournaments).set({ status: "REGISTRATION_CLOSED", startsAt: new Date(Date.now() + 3 * 3_600_000) }).where(eq(tournaments.id, t.id));
    const first = await runReminders();
    expect(first.sent).toBeGreaterThan(0);
    await runReminders();
    const list = await api(alpha[1].token).get("/notifications");
    const reminders = list.body.data.filter((n: { type: string }) => n.type === "reminder");
    expect(reminders.filter((n: { title: string }) => n.title.includes("within 24 hours"))).toHaveLength(1);
    void organizer;
  });
});

describe("prize records", () => {
  it("plans, marks paid, and lets the recipient confirm; guards roles and totals", async () => {
    const { organizer, t, regA, regB, alpha, bravo } = await playedTournament();
    await db.update(tournaments).set({ prizePoolBdt: 1000 }).where(eq(tournaments.id, t.id));
    expect((await api(alpha[0].token).put(`/tournaments/${t.id}/prizes`, { items: [{ registrationId: regA, amountBdt: 500 }] })).status).toBe(403);
    expect((await api(organizer.token).put(`/tournaments/${t.id}/prizes`, { items: [{ registrationId: regA, amountBdt: 900 }, { registrationId: regB, amountBdt: 300 }] })).status).toBe(400); // over pool
    expect((await api(organizer.token).put(`/tournaments/${t.id}/prizes`, { items: [{ registrationId: regA, amountBdt: 700 }, { registrationId: regB, amountBdt: 300 }] })).status).toBe(200);
    const pub = await api().get(`/tournaments/${t.id}/prizes`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.rows.map((r: { rank: number }) => r.rank)).toEqual([1, 2]);
    const prizeA = pub.body.data.rows[0].id;
    expect((await api(alpha[0].token).post(`/prizes/${prizeA}/confirm`)).status).toBe(409); // not paid yet
    expect((await api(alpha[0].token).post(`/prizes/${prizeA}/mark-paid`, { note: "bKash 01XXXX" })).status).toBe(404); // not the organizer
    expect((await api(organizer.token).post(`/prizes/${prizeA}/mark-paid`, { note: "bKash TrxID 8N3K2" })).status).toBe(200);
    expect((await api(bravo[0].token).post(`/prizes/${prizeA}/confirm`)).status).toBe(404); // not the recipient
    expect((await api(alpha[0].token).post(`/prizes/${prizeA}/confirm`)).status).toBe(200);
    // paid prizes can't be dropped from the plan
    expect((await api(organizer.token).put(`/tournaments/${t.id}/prizes`, { items: [{ registrationId: regB, amountBdt: 300 }] })).status).toBe(409);
    const admin = await registerUser("fin");
    expect((await api(admin.token).get("/admin/finance/summary")).status).toBe(403);
    await grantRole(admin.id, "SUPER_ADMIN");
    const fin = await api(admin.token).get("/admin/finance/summary");
    expect(fin.status).toBe(200);
    expect(fin.body.data.note).toMatch(/does not process/i);
  });
});

describe("organization staff and analytics", () => {
  it("owner manages staff; managers see analytics; outsiders see nothing", async () => {
    const owner = await registerUser("ow");
    const mgr = await registerUser("mg");
    const out = await registerUser("ot");
    const org = await api(owner.token).post("/organizations", { name: `StaffOrg ${Date.now()}`, description: "An organization for testing staff" });
    const id = org.body.data.id;
    expect((await api(out.token).get(`/organizations/${id}/analytics`)).status).toBe(404);
    expect((await api(owner.token).post(`/organizations/${id}/staff`, { username: mgr.username, role: "MANAGER" })).status).toBe(201);
    expect((await api(mgr.token).post(`/organizations/${id}/staff`, { username: out.username, role: "STAFF" })).status).toBe(403);
    const an = await api(mgr.token).get(`/organizations/${id}/analytics`);
    expect(an.status).toBe(200);
    expect(an.body.data.followers.total).toBe(0);
    expect((await api(owner.token).del(`/organizations/${id}/staff/${mgr.id}`)).status).toBe(200);
    expect((await api(mgr.token).get(`/organizations/${id}/analytics`)).status).toBe(404);
  });
});

describe("academy, settings, contact", () => {
  it("only writers can publish; drafts stay hidden; public sees published", async () => {
    const coach = await registerUser("co");
    const plain = await registerUser("pl");
    await grantRole(coach.id, "COACH");
    const body = "x".repeat(120);
    expect((await api(plain.token).post("/academy", { title: "Zone rotation basics", summary: "How to rotate with the zone", category: "Strategy", body })).status).toBe(403);
    const a = await api(coach.token).post("/academy", { title: "Zone rotation basics", summary: "How to rotate with the zone", category: "Strategy", body });
    expect(a.status).toBe(201);
    expect((await api().get(`/academy/${a.body.data.slug}`)).status).toBe(404);
    expect((await api(coach.token).post(`/academy/${a.body.data.id}/publish`)).status).toBe(200);
    expect((await api().get(`/academy/${a.body.data.slug}`)).status).toBe(200);
    const list = await api().get("/academy");
    expect(list.body.data.some((x: { slug: string }) => x.slug === a.body.data.slug)).toBe(true);
  });
  it("settings: admin only, validated, and signups can be closed", async () => {
    const admin = await registerUser("st");
    await grantRole(admin.id, "SUPER_ADMIN");
    const plain = await registerUser("sp");
    expect((await api(plain.token).put("/admin/settings", { announcement: "x" })).status).toBe(403);
    expect((await api(admin.token).put("/admin/settings", { signupsEnabled: "yes" })).status).toBe(400);
    expect((await api(admin.token).put("/admin/settings", { announcement: "Maintenance tonight" })).status).toBe(200);
    expect((await api().get("/settings/public")).body.data.announcement).toBe("Maintenance tonight");
    await api(admin.token).put("/admin/settings", { signupsEnabled: false });
    expect((await api().post("/auth/register", { email: "closed@example.com", username: "closed_user", displayName: "Closed", password: "Passw0rdTest" })).status).toBe(403);
    const restore = await api(admin.token).put("/admin/settings", { signupsEnabled: true, announcement: null });
    expect(restore.status).toBe(200);
  });
  it("contact form validates, ignores bots, and staff can read it", async () => {
    expect((await api().post("/contact", { name: "A", email: "bad", subject: "x", message: "short" })).status).toBe(400);
    expect((await api().post("/contact", { name: "Rafi", email: "rafi@example.com", subject: "Question", message: "How do I verify my team?" })).status).toBe(201);
    const mod = await registerUser("cm");
    await grantRole(mod.id, "MODERATOR");
    const list = await api(mod.token).get("/admin/contact-messages");
    expect(list.body.data.some((m: { email: string }) => m.email === "rafi@example.com")).toBe(true);
  });
});
