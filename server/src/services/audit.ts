import type { Request } from "express";
import type { Executor } from "../db/client.js";
import { auditLogs } from "../db/schema.js";

export async function audit(
  exec: Executor,
  entry: {
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
    req?: Request;
  },
) {
  await exec.insert(auditLogs).values({
    actorId: entry.actorId ?? entry.req?.user?.id ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    ip: entry.req?.ip ?? null,
  });
}
