// Accepts VITE_API_URL with or without "/api/v1" or a trailing slash; unset means same origin (dev proxy).
const rawBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, "");
const BASE = !rawBase ? "/api/v1" : rawBase.endsWith("/api/v1") ? rawBase : `${rawBase}/api/v1`;

const UNAVAILABLE = "The API server isn't connected. Start the backend, or check VITE_API_URL if this site is deployed.";
const TOKEN_KEY = "esportsgrid.token";

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, t);
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export type Paged<T> = { data: T[]; meta: { page: number; pageSize: number; total: number; unread?: number } };

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

async function request<T>(method: string, url: string, body?: unknown): Promise<{ data: T; meta?: Paged<T>["meta"] }> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${BASE}${url}`, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return { data: undefined as T };
  const json = await res.json().catch(() => null);
  // A non-JSON answer (a static host returning index.html, or a dead proxy) is never a success.
  if (json === null || typeof json !== "object") throw new ApiError(res.ok ? 503 : res.status, "API_UNAVAILABLE", UNAVAILABLE);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(res.status, json?.error?.code ?? "ERROR", json?.error?.message ?? "Something went wrong", json?.error?.details);
  }
  return json;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>("PUT", url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>("PATCH", url, body ?? {}),
  del: <T = void>(url: string) => request<T>("DELETE", url),
};

/** Upload a validated evidence file (PNG, JPEG, WebP or PDF). The server re-checks the file's real type. */
export async function uploadFile(file: File): Promise<{ id: string; originalName: string | null }> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${BASE}/uploads?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": file.type, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: file });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection and try again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new ApiError(res.status, json?.error?.code ?? "ERROR", json?.error?.message ?? "Upload failed");
  return json.data;
}

/** Fetch a protected file with the session token and open it in a new tab. */
export async function openProtectedFile(uploadId: string) {
  const token = tokenStore.get();
  const res = await fetch(`${BASE}/uploads/${uploadId}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "Couldn't open that file");
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
