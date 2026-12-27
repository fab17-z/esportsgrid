import { inArray, sql } from "drizzle-orm";
import { db, type Executor } from "../db/client.js";
import { notificationPreferences, notifications, users } from "../db/schema.js";
import { emailEnabled, sendMail } from "./mailer.js";
import { env } from "../config/env.js";

/** Security and moderation notices always arrive; everything else can be muted. */
export const UNMUTABLE_TYPES = ["dispute", "warning", "report", "security", "contract"];
/** Types worth an email when the user allows it. */
const EMAIL_TYPES = ["dispute", "warning", "contract", "order", "tournament"];

export async function notify(
  exec: Executor,
  userIds: string[],
  n: { type: string; title: string; body?: string; link?: string; dedupeKey?: string },
) {
  let unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const prefs = await exec.select().from(notificationPreferences).where(inArray(notificationPreferences.userId, unique));
  const muted = new Set(prefs.filter((p) => p.mutedTypes.includes(n.type) && !UNMUTABLE_TYPES.includes(n.type)).map((p) => p.userId));
  unique = unique.filter((id) => !muted.has(id));
  if (unique.length === 0) return;
  const inserted = await exec.insert(notifications).values(unique.map((userId) => ({ userId, ...n }))).onConflictDoNothing().returning({ userId: notifications.userId });
  if (emailEnabled() && EMAIL_TYPES.includes(n.type) && inserted.length) {
    const noEmail = new Set(prefs.filter((p) => !p.emailEnabled).map((p) => p.userId));
    const targets = inserted.map((r) => r.userId).filter((id) => !noEmail.has(id));
    // Best effort and off the request path: a mail failure must never fail the action that caused it.
    if (targets.length) void emailUsers(targets, n);
  }
}

async function emailUsers(ids: string[], n: { title: string; body?: string; link?: string }) {
  const rows = await db.select({ email: users.email }).from(users).where(sql`${users.id} in ${ids} and ${users.status} = 'ACTIVE'`);
  for (const r of rows) await sendMail(r.email, n.title, `${n.title}\n\n${n.body ?? ""}\n\n${n.link ? `${env.APP_URL}${n.link}` : env.APP_URL}\n\nYou can change email settings under Settings → Notifications.`);
}

