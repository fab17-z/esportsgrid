import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env, isProd } from "../config/env.js";
import { AppError } from "../lib/errors.js";

/**
 * Private file storage. Files are never public: every download goes through an authorized API route.
 *  - Supabase Storage (private bucket) when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 *  - Local disk in development and tests only.
 *  - Disabled in production without Supabase credentials (uploads respond 503).
 */
export const storageMode = (): "supabase" | "local" | null => (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? "supabase" : isProd ? null : "local");

const ALLOWED = {
  "image/png": (b: Buffer) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b: Buffer) => b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP",
  "application/pdf": (b: Buffer) => b.length > 5 && b.subarray(0, 5).toString() === "%PDF-",
} as const;
export const ALLOWED_TYPES = Object.keys(ALLOWED);

/** Verifies the declared content type against the file's magic bytes, so renamed executables are rejected. */
export function validateFile(buf: Buffer, mime: string) {
  const check = ALLOWED[mime as keyof typeof ALLOWED];
  if (!check) throw AppError.badRequest("Only PNG, JPEG, WebP and PDF files are allowed");
  if (buf.length === 0) throw AppError.badRequest("The file is empty");
  if (buf.length > env.UPLOAD_MAX_BYTES) throw AppError.badRequest(`Files can be at most ${Math.round(env.UPLOAD_MAX_BYTES / 1024 / 1024)} MB`);
  if (!check(buf)) throw AppError.badRequest("The file content does not match its type");
}

export const sha256 = (buf: Buffer | string) => createHash("sha256").update(buf).digest("hex");

const supa = (suffix: string) => `${env.SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/${env.SUPABASE_STORAGE_BUCKET}/${suffix}`;
const supaHeaders = (extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY!, ...extra });

export async function putObject(buf: Buffer, mime: string): Promise<string> {
  const mode = storageMode();
  if (!mode) throw new AppError(503, "STORAGE_DISABLED", "File storage is not configured on this server");
  const key = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}`;
  if (mode === "local") {
    const file = path.join(env.UPLOAD_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buf);
    return key;
  }
  const res = await fetch(supa(key), { method: "POST", headers: supaHeaders({ "Content-Type": mime, "x-upsert": "false" }), body: new Uint8Array(buf) });
  if (!res.ok) throw new AppError(502, "STORAGE_ERROR", "Could not store the file. Please try again.");
  return key;
}

export async function getObject(key: string): Promise<Buffer> {
  const mode = storageMode();
  if (!mode) throw new AppError(503, "STORAGE_DISABLED", "File storage is not configured on this server");
  if (mode === "local") {
    const file = path.resolve(env.UPLOAD_DIR, key);
    if (!file.startsWith(path.resolve(env.UPLOAD_DIR) + path.sep)) throw AppError.notFound("File"); // path traversal guard
    return readFile(file).catch(() => {
      throw AppError.notFound("File");
    });
  }
  const res = await fetch(supa(key), { headers: supaHeaders() });
  if (!res.ok) throw AppError.notFound("File");
  return Buffer.from(await res.arrayBuffer());
}
