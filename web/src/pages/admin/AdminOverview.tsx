import { Link } from "react-router-dom";
import { Card, ErrorState, PageHeader, Skeleton, Stat } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import { STATUS_LABEL } from "@/lib/utils";

type Overview = {
  users: { active: number; suspended: number };
  teams: number;
  organizations: { total: number; pendingVerification: number };
  tournaments: { total: number; byStatus: Record<string, number> };
  pendingRegistrations: number;
  verifiedResults: number;
  signupsLast14Days: { day: string; n: number }[];
};

export default function AdminOverview() {
  const q = useGet<Overview>(["admin", "overview"], "/admin/overview");
  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-10 w-48" /><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  if (q.isError || !q.data) return <ErrorState message="Couldn't load the overview." onRetry={() => q.refetch()} />;
  const o = q.data;
  const max = Math.max(1, ...o.signupsLast14Days.map((s) => s.n));

  return (
    <div className="space-y-8">
      <PageHeader title="Admin overview" description="Platform health at a glance." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Active users" value={o.users.active} hint={`${o.users.suspended} suspended`} />
        <Stat label="Teams" value={o.teams} />
        <Stat label="Tournaments" value={o.tournaments.total} />
        <Stat label="Verified results" value={o.verifiedResults} />
        <Stat label="Organizations" value={o.organizations.total} />
        <Link to="/admin/organizations?status=PENDING" className="rounded-card"><Stat label="Awaiting verification" value={o.organizations.pendingVerification} hint="Review queue →" /></Link>
        <Stat label="Pending registrations" value={o.pendingRegistrations} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Sign-ups, last 14 days</h2>
          {o.signupsLast14Days.length === 0 ? <p className="mt-4 text-sm text-faint">No sign-ups in this period.</p> : (
            <div className="mt-4 flex h-32 items-end gap-1.5" role="img" aria-label={`Sign-ups per day: ${o.signupsLast14Days.map((s) => `${s.day}: ${s.n}`).join(", ")}`}>
              {o.signupsLast14Days.map((s) => (
                <div key={s.day} className="flex flex-1 flex-col items-center gap-1" title={`${s.day}: ${s.n}`}>
                  <span className="text-[10px] tabular-nums text-muted">{s.n}</span>
                  <div className="w-full rounded-sm bg-gradient-to-t from-primary/60 to-primary" style={{ height: `${Math.max(6, Math.round((s.n / max) * 96))}px` }} />
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Tournaments by status</h2>
          <ul className="mt-4 space-y-2 text-sm">
            {Object.entries(o.tournaments.byStatus).length === 0 && <li className="text-faint">None yet.</li>}
            {Object.entries(o.tournaments.byStatus).map(([s, n]) => <li key={s} className="flex justify-between"><span className="text-muted">{STATUS_LABEL[s] ?? s}</span><span className="font-medium tabular-nums">{n}</span></li>)}
          </ul>
        </Card>
      </div>
    </div>
  );
}
