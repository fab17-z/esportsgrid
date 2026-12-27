import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Says plainly when the backend can't be reached, instead of leaving empty or broken pages. */
export function ServerStatus() {
  const check = useQuery({ queryKey: ["api-status"], queryFn: async () => (await api.get("/auth/config")).data, retry: 1, refetchInterval: (q) => (q.state.status === "error" ? 5_000 : false) });
  if (!check.isError) return null;
  return (
    <div role="alert" className="fixed inset-x-0 bottom-0 z-[60] border-t border-danger/40 bg-surface px-4 py-3 text-center text-sm text-danger">
      {check.error.message}
    </div>
  );
}
