import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { registrationMembers, tournamentMatches, tournamentRegistrations, tournaments } from "../db/schema.js";
import { notify } from "./notify.js";

/**
 * Sends one-time reminders. Safe to run as often as you like: every notice carries a dedupe key,
 * so a repeat run (or two servers running it at once) never sends the same reminder twice.
 */
export async function runReminders(now = new Date()) {
  let sent = 0;
  const in24h = new Date(now.getTime() + 24 * 3_600_000);
  const in1h = new Date(now.getTime() + 3_600_000);

  const starting = await db.select({ id: tournaments.id, title: tournaments.title, slug: tournaments.slug, startsAt: tournaments.startsAt }).from(tournaments).where(and(inArray(tournaments.status, ["REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE"]), gt(tournaments.startsAt, now), lte(tournaments.startsAt, in24h), sql`${tournaments.deletedAt} is null`));
  for (const t of starting) {
    const members = await db.select({ userId: registrationMembers.userId }).from(registrationMembers).innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId)).where(and(eq(registrationMembers.tournamentId, t.id), eq(registrationMembers.active, true), eq(tournamentRegistrations.status, "APPROVED")));
    if (!members.length) continue;
    await notify(db, members.map((m) => m.userId), { type: "reminder", title: `${t.title} starts within 24 hours`, body: "Check your roster and be ready on time.", link: `/tournaments/${t.slug}`, dedupeKey: `t24:${t.id}` });
    sent += members.length;
  }

  const matches = await db.select({ id: tournamentMatches.id, n: tournamentMatches.matchNumber, tournamentId: tournamentMatches.tournamentId, title: tournaments.title, slug: tournaments.slug }).from(tournamentMatches).innerJoin(tournaments, eq(tournaments.id, tournamentMatches.tournamentId)).where(and(eq(tournamentMatches.status, "SCHEDULED"), gt(tournamentMatches.scheduledAt, now), lte(tournamentMatches.scheduledAt, in1h)));
  for (const m of matches) {
    const members = await db.select({ userId: registrationMembers.userId }).from(registrationMembers).innerJoin(tournamentRegistrations, eq(tournamentRegistrations.id, registrationMembers.registrationId)).where(and(eq(registrationMembers.tournamentId, m.tournamentId), eq(registrationMembers.active, true), eq(tournamentRegistrations.status, "APPROVED")));
    if (!members.length) continue;
    await notify(db, members.map((x) => x.userId), { type: "reminder", title: `${m.title}: match ${m.n} starts within an hour`, body: "Room details are on the tournament page.", link: `/tournaments/${m.slug}`, dedupeKey: `m1h:${m.id}` });
    sent += members.length;
  }
  return { sent };
}

/** Starts the in-process scheduler. One tick every 10 minutes; failures are logged, never thrown. */
export function startReminderLoop() {
  const tick = () => runReminders().catch((e) => console.error("Reminder run failed:", e));
  const id = setInterval(tick, 10 * 60_000);
  id.unref();
  setTimeout(tick, 15_000).unref();
}
