import { Link } from "react-router-dom";
import { TournamentCard } from "@/components/shared";
import { Button, CardSkeletons, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import { usePaged } from "@/lib/hooks";
import type { TournamentListItem } from "@/lib/types";

export default function OrganizerHub() {
  const q = usePaged<TournamentListItem>(["tournaments", "mine"], "/tournaments?mine=true&pageSize=50");
  return (
    <div>
      <PageHeader title="Run tournaments" description="Tournaments you organize. Open one and use the Manage tab to approve entries, schedule rooms and verify results." actions={<Button asChild><Link to="/organizer/new">New tournament</Link></Button>} />
      {q.isLoading ? <CardSkeletons count={3} /> : q.isError ? <ErrorState message="Couldn't load your tournaments." onRetry={() => q.refetch()} /> : !q.data!.data.length ? (
        <EmptyState title="You haven't created a tournament yet" description="Drafts stay private until you open registration." action={<Button asChild><Link to="/organizer/new">Create your first tournament</Link></Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data!.data.map((t) => <TournamentCard key={t.id} t={t} />)}</div>
      )}
    </div>
  );
}
