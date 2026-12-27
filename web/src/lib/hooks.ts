import { useMutation, useQuery, useQueryClient, keepPreviousData, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError, type Paged } from "./api";

export function useGet<T>(key: QueryKey, url: string, opts: { enabled?: boolean; refetchInterval?: number } = {}) {
  return useQuery({ queryKey: key, queryFn: async () => (await api.get<T>(url)).data, ...opts });
}

export function usePaged<T>(key: QueryKey, url: string, enabled = true) {
  return useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<T[]>(url)) as unknown as Paged<T>,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

/** Mutation with toast feedback and cache invalidation. */
export function useAction<TVars, TRes = unknown>(
  fn: (vars: TVars) => Promise<TRes>,
  opts: { success?: string | ((r: TRes) => string); invalidate?: QueryKey[]; onSuccess?: (r: TRes) => void } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      if (opts.success) toast.success(typeof opts.success === "function" ? opts.success(r) : opts.success);
      for (const key of opts.invalidate ?? []) qc.invalidateQueries({ queryKey: key });
      opts.onSuccess?.(r);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}
