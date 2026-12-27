import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./db/client.js";
import { syncRbac } from "./lib/rbac.js";
import { startReminderLoop } from "./services/reminders.js";

async function main() {
  await syncRbac(); // keeps roles/permissions in the database in step with lib/rbac.ts
  const server = createApp().listen(env.PORT, () => console.log(`EsportsGrid API listening on :${env.PORT}`));
  startReminderLoop();
  const shutdown = () => server.close(() => pool.end().then(() => process.exit(0)));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
