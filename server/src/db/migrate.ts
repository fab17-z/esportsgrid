import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath, pathToFileURL } from "node:url";
import { db, pool } from "./client.js";
import { syncRbac } from "../lib/rbac.js";

/** Applies SQL migrations from ./drizzle, then syncs roles/permissions. Safe to run repeatedly. */
export async function runMigrations() {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  await syncRbac();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations()
    .then(() => {
      console.log("Migrations applied and roles synced.");
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
