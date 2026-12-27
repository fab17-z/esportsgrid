import { useState } from "react";
import { Badge, Button, Card, ErrorState, Field, Input, Select, Skeleton, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { formatBDT } from "@/lib/utils";

type Analytics = { followers: { total: number; last30: number }; tournamentsByStatus: Record<string, number>; registrations: { total: number; approved: number; rejected: number; pending: number; approvalRate: number | null }; perTournament: { id: string; title: string; status: string; maxParticipants: number; prizePoolBdt: number; registrations: number; approved: number; fillRate: number }[] };
type Staff = { owner: { username: string; displayName: string }; staff: { userId: string; role: string; username: string; displayName: string }[]; canManage: boolean };

export function OrgTools({ orgId }: { orgId: string }) {
  const a = useGet<Analytics>(["org", orgId, "analytics"], `/organizations/${orgId}/analytics`);
  const s = useGet<Staff>(["org", orgId, "staff"], `/organizations/${orgId}/staff`);
  const [u, setU] = useState("");
  const [role, setRole] = useState("STAFF");
  const inv = [["org", orgId, "staff"]];
  const add = useAction(() => api.post(`/organizations/${orgId}/staff`, { username: u.trim().replace(/^@/, ""), role }), { success: "Staff member added", invalidate: inv, onSuccess: () => setU("") });
  const del = useAction((id: string) => api.del(`/organizations/${orgId}/staff/${id}`), { success: "Removed", invalidate: inv });
  return (
    <div className="mt-8 space-y-6">
      <section>
        <h2 className="mb-3 font-semibold">Analytics</h2>
        {a.isLoading ? <Skeleton className="h-32" /> : a.isError || !a.data ? <ErrorState message="Couldn't load analytics." onRetry={() => a.refetch()} /> : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Followers" value={a.data.followers.total} hint={`+${a.data.followers.last30} in 30 days`} />
              <Stat label="Registrations" value={a.data.registrations.total} hint={`${a.data.registrations.pending} pending`} />
              <Stat label="Approval rate" value={a.data.registrations.approvalRate === null ? "n/a" : `${a.data.registrations.approvalRate}%`} />
              <Stat label="Tournaments" value={Object.values(a.data.tournamentsByStatus).reduce((x, y) => x + y, 0)} />
            </div>
            {a.data.perTournament.length > 0 && (
              <Card className="mt-3 divide-y divide-line">{a.data.perTournament.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span className="font-medium">{t.title}</span><span className="text-muted">{t.approved}/{t.maxParticipants} approved ({t.fillRate}% full) · {formatBDT(t.prizePoolBdt)} pool · {t.status.toLowerCase().replace("_", " ")}</span></div>))}
              </Card>
            )}
          </>
        )}
      </section>
      <section>
        <h2 className="mb-3 font-semibold">Staff</h2>
        {s.isLoading ? <Skeleton className="h-20" /> : s.isError || !s.data ? <ErrorState message="Couldn't load staff." onRetry={() => s.refetch()} /> : (
          <Card className="space-y-3 p-4">
            <p className="text-sm">{s.data.owner.displayName} <span className="text-muted">@{s.data.owner.username}</span> <Badge>owner</Badge></p>
            {s.data.staff.map((m) => <div key={m.userId} className="flex items-center justify-between text-sm"><span>{m.displayName} <span className="text-muted">@{m.username}</span> <Badge tone="blue">{m.role.toLowerCase()}</Badge></span>{s.data!.canManage && <Button size="sm" variant="ghost" onClick={() => del.mutate(m.userId)}>Remove</Button>}</div>)}
            {s.data.canManage && (
              <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-end">
                <div className="flex-1"><Field label="Add by username"><Input value={u} onChange={(e) => setU(e.target.value)} placeholder="@username" /></Field></div>
                <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value)}><option value="STAFF">Staff</option><option value="MANAGER">Manager (can run events and post recruitment)</option></Select></Field>
                <Button loading={add.isPending} disabled={u.trim().length < 3} onClick={() => add.mutate(undefined)}>Add</Button>
              </div>
            )}
          </Card>
        )}
      </section>
    </div>
  );
}
