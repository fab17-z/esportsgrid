// Runs the whole app locally with one command: database, migrations, demo data, API and web.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = path.join(root, "server");
const web = path.join(root, "web");
const win = process.platform === "win32";

const envFile = path.join(server, ".env");
if (!existsSync(envFile)) writeFileSync(envFile, `JWT_SECRET=${randomBytes(48).toString("hex")}\n`);
const configured = readFileSync(envFile, "utf8").match(/^DATABASE_URL=(.+)$/m)?.[1]?.trim();
const env = { ...process.env };
let pg;

function run(args, cwd) {
  const r = spawnSync("npm", args, { cwd, env, stdio: "inherit", shell: win });
  if (r.status !== 0) throw new Error(`"npm ${args.join(" ")}" failed (see the messages above)`);
}

async function stop(code = 0) {
  await pg?.stop().catch(() => {});
  process.exit(code);
}

try {
  if (!configured) {
    // No database configured: run a private PostgreSQL inside the project folder (.localdb).
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const dir = path.join(root, ".localdb");
    pg = new EmbeddedPostgres({ databaseDir: dir, user: "esports", password: "esports", port: 54329, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {} });
    const fresh = !existsSync(path.join(dir, "PG_VERSION"));
    if (fresh) await pg.initialise();
    await pg.start();
    const client = pg.getPgClient();
    await client.connect();
    const found = await client.query("select 1 from pg_database where datname = 'esportsgrid'");
    await client.end();
    if (!found.rowCount) await pg.createDatabase("esportsgrid");
    env.DATABASE_URL = "postgresql://esports:esports@localhost:54329/esportsgrid";
    env.DATABASE_SSL = "false";
  }

  run(["run", "migrate"], server);
  // Demo accounts go only into the private local database, and only once.
  const marker = path.join(root, ".localdb", ".seeded");
  if (pg && !existsSync(marker)) {
    run(["run", "seed:demo"], server);
    writeFileSync(marker, "ok");
  }

  for (const cwd of [server, web]) {
    const child = spawn("npm", ["run", "dev"], { cwd, env, stdio: "inherit", shell: win });
    child.on("exit", (code) => stop(code ?? 0));
  }
  process.on("SIGINT", () => stop());
  process.on("SIGTERM", () => stop());
  console.log("\n  Open http://localhost:5173");
  if (pg) console.log("  Demo login: demo_admin@demo.esportsgrid.test / DemoPass123\n");
} catch (e) {
  console.error("\nCould not start:", e?.message ?? e);
  await stop(1);
}
