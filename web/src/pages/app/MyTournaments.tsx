import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/shared";
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import { FORMAT_LABEL, formatDateTime } from "@/lib/utils";

type MyReg = { registrationId: string; status: string; decisionNote: string | null; displayName: string; slot: number | null; tournament: { id: string; slug: string; title: string; status: string; format: "SOLO" | "DUO" | "SQUAD"; startsAt: string } };

export default function MyTournaments() {
  const q = useGet<MyReg[]>(["my-registrations"], "/tournaments/me/registrations");
  return (
    <div>
      <PageHeader title="My tournaments" description="Every tournament you've registered for, directly or through a team." />
      {q.isLoading ? <Skeleton className="h-40" /> : q.isError ? <ErrorState message="Couldn't load your tournaments." onRetry={() => q.refetch()} /> : !q.data!.length ? (
        <EmptyState title="No registrations yet" description="Find a tournament and register." action={<Button asChild><Link to="/tournaments">Browse tournaments</Link></Button>} />
      ) : (
        <div className="space-y-3">
          {q.data!.map((r) => (
            <Card key={r.registrationId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Link to={`/tournaments/${r.tournament.slug}`} className="font-medium hover:underline">{r.tournament.title}</Link>
                <p className="mt-0.5 text-sm text-muted">{FORMAT_LABEL[r.tournament.format]} · {r.displayName} · {formatDateTime(r.tournament.startsAt)}</p>
                {r.decisionNote && <p className="mt-1 text-xs text-muted">Organizer note: “{r.decisionNote}”</p>}
              </div>
              <div className="flex items-center gap-2"><StatusBadge status={r.tournament.status} /><StatusBadge status={r.status} /></div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
