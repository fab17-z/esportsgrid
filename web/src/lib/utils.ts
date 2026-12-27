import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const TZ = "Asia/Dhaka";

export const formatBDT = (n: number) => `৳${new Intl.NumberFormat("en-IN").format(n)}`;

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : formatDate(iso);
}

/** <input type="datetime-local"> values are Dhaka wall-clock time (UTC+6, no DST). */
export const dhakaInputToISO = (v: string) => new Date(`${v}:00+06:00`).toISOString();
export const isoToDhakaInput = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 6 * 3600_000);
  return d.toISOString().slice(0, 16);
};
export const nowDhakaInput = (plusDays = 0) => isoToDhakaInput(new Date(Date.now() + plusDays * 86_400_000).toISOString());

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

export const FORMAT_LABEL = { SOLO: "Solo", DUO: "Duo", SQUAD: "Squad" } as const;
export const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  REGISTRATION_OPEN: "Registration open",
  REGISTRATION_CLOSED: "Registration closed",
  LIVE: "Live",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
