import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, tokenStore } from "./api";
import type { SessionUser } from "./types";

type AuthState = {
  user: SessionUser | null;
  loading: boolean;
  can: (permission: string) => boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: { email: string; username: string; displayName: string; password: string }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  const clear = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    qc.clear();
  }, [qc]);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      return;
    }
    try {
      setUser((await api.get<SessionUser>("/auth/me")).data);
    } catch {
      /* the unauthorized handler clears an invalid session */
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clear);
    refresh().finally(() => setLoading(false));
  }, [clear, refresh]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      can: (p) => !!user?.permissions?.includes(p),
      login: async (identifier, password) => {
        const { data } = await api.post<{ token: string }>("/auth/login", { identifier, password });
        tokenStore.set(data.token);
        qc.clear();
        // Not refresh(): a failure here must reach the form instead of silently bouncing back to /login.
        setUser((await api.get<SessionUser>("/auth/me")).data);
      },
      register: async (input) => {
        const { data } = await api.post<{ token: string }>("/auth/register", input);
        tokenStore.set(data.token);
        qc.clear();
        setUser((await api.get<SessionUser>("/auth/me")).data);
      },
      logout: () => {
        api.post("/auth/logout").catch(() => undefined);
        clear();
      },
      refresh,
    }),
    [user, loading, qc, refresh, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
