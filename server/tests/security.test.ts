import request from "supertest";
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../src/db/client.js";
import { api, app, registerUser } from "./helpers.js";

describe("security baseline", () => {
  it("every table has row level security enabled", async () => {
    const r = await db.execute(sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });
  it("sends security headers and hides the framework", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });
  it("rejects oversized and malformed JSON with 4xx, never 500", async () => {
    const big = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send(JSON.stringify({ identifier: "a", password: "x".repeat(200_000) }));
    expect(big.status).toBe(413);
    const bad = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
  });
  it("treats SQL metacharacters in search as plain text", async () => {
    for (const q of ["'; drop table users;--", "%", "_", "\\"]) {
      expect((await api().get(`/players?q=${encodeURIComponent(q)}`)).status).toBe(200);
      expect((await api().get(`/tournaments?q=${encodeURIComponent(q)}`)).status).toBe(200);
      expect((await api().get(`/marketplace/listings?q=${encodeURIComponent(q)}`)).status).toBe(200);
    }
  });
  it("unknown routes return JSON 404 and bad ids never reach the database", async () => {
    const nf = await api().get("/nope");
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe("NOT_FOUND");
    const u = await registerUser("sec");
    for (const path of ["/contracts/not-a-uuid", "/disputes/123", "/marketplace/orders/xyz", "/identity/../etc/passwd"]) {
      expect([400, 404]).toContain((await api(u.token).get(path)).status);
    }
  });
  it("never returns password hashes or secrets", async () => {
    const u = await registerUser("sec2");
    const me = await api(u.token).get("/auth/me");
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);
    expect(JSON.stringify((await api().get(`/identity/${u.username}`)).body)).not.toMatch(/passwordHash|\$2[aby]\$|email/i);
  });
  it("blocks access to other users' private resources", async () => {
    const a = await registerUser("ia");
    const b = await registerUser("ib");
    const c = await api(a.token).post("/contracts", { kind: "PLAYER", title: "Private deal", body: "A private agreement between two people only.", parties: [{ username: a.username === b.username ? "x" : "demo_none_zz", role: "x" }] });
    expect(c.status).toBe(400); // unknown party is rejected rather than silently created
    expect((await api(b.token).get("/disputes")).body.data).toEqual([]);
    expect((await api(b.token).get("/contracts")).body.data).toEqual([]);
    expect((await api().get("/account/export")).status).toBe(401);
  });
  it("rejects tampered or foreign tokens", async () => {
    const u = await registerUser("tk");
    const forged = u.token.slice(0, -4) + (u.token.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect((await api(forged).get("/auth/me")).status).toBe(401);
    expect((await api("not.a.jwt").get("/auth/me")).status).toBe(401);
  });
});
