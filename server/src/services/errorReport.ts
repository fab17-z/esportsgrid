import type { Request } from "express";
import { env } from "../config/env.js";

/**
 * Central place for unexpected (5xx) errors. Always logs one structured line. If ERROR_WEBHOOK_URL is set it
 * also posts a short JSON summary, best effort. It sends no request bodies, headers or tokens.
 */
export function reportError(err: unknown, req?: Request) {
  const e = err as Error;
  const summary = { level: "error", time: new Date().toISOString(), message: e?.message ?? String(err), stack: e?.stack?.split("\n").slice(0, 6).join("\n"), method: req?.method, path: req?.path };
  console.error(JSON.stringify(summary));
  if (!env.ERROR_WEBHOOK_URL || env.NODE_ENV === "test") return;
  void fetch(env.ERROR_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: `EsportsGrid error: ${summary.message} (${summary.method} ${summary.path})`, ...summary }), signal: AbortSignal.timeout(5000) }).catch(() => undefined);
}
