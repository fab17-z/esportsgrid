import { useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, usePaged } from "@/lib/hooks";
import type { Notification } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

const PAGE_SIZE = 15;

export default function Notifications() {
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = usePaged<Notification>(["notifications", page], `/notifications?page=${page}&pageSize=${PAGE_SIZE}`);
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const readAll = useAction(() => api.post("/notifications/read-all"), { success: "All caught up", onSuccess: refresh });

  async function open(n: Notification) {
    if (!n.readAt) {
      await api.post(`/notifications/${n.id}/read`).catch(() => undefined);
      refresh();
    }
    if (n.link) navigate(n.link);
  }

  const unread = q.data?.meta.unread ?? 0;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Notifications" description="Registration decisions, match schedules, verified results and team invites." actions={<Button variant="secondary" disabled={!unread} loading={readAll.isPending} onClick={() => readAll.mutate(undefined as never)}>Mark all read{unread ? ` (${unread})` : ""}</Button>} />
      {q.isLoading ? <Skeleton className="h-48" /> : q.isError ? <ErrorState message="Couldn't load notifications." onRetry={() => q.refetch()} /> : !q.data!.data.length ? (
        <EmptyState title="Nothing here yet" description="You'll be notified about registrations, matches and invites." icon={<Bell className="size-8" />} />
      ) : (
        <>
          <Card className="divide-y divide-line overflow-hidden">
            {q.data!.data.map((n) => (
              <button key={n.id} onClick={() => open(n)} className={cn("flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-elevated", !n.readAt && "bg-primary/5")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-label={n.readAt ? undefined : "Unread"} />
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{n.title}</span>{n.body && <span className="mt-0.5 block text-sm text-muted">{n.body}</span>}</span>
                <span className="shrink-0 text-xs text-faint">{timeAgo(n.createdAt)}</span>
              </button>
            ))}
          </Card>
          <Pagination page={page} pageSize={PAGE_SIZE} total={q.data!.meta.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
