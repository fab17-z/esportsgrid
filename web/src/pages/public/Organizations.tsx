import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Card, CardSkeletons, EmptyState, ErrorState, PageHeader, Pagination } from "@/components/ui";
import { qs } from "@/lib/api";
import { usePaged } from "@/lib/hooks";
import type { OrgListItem } from "@/lib/types";

const PAGE_SIZE = 12;

export default function Organizations() {
  const [page, setPage] = useState(1);
  const [verified, setVerified] = useState(false);
  const q = usePaged<OrgListItem>(["orgs", page, verified], `/organizations${qs({ page, pageSize: PAGE_SIZE, verified })}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Organizations"
        description="Esports organizations and tournament hosts. A verified badge means a platform administrator reviewed them."
        actions={<label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="size-4 accent-primary" checked={verified} onChange={(e) => { setVerified(e.target.checked); setPage(1); }} />Verified only</label>}
      />
      {q.isLoading ? <CardSkeletons count={6} /> : q.isError ? <ErrorState message="Couldn't load organizations." onRetry={() => q.refetch()} /> : q.data!.data.length === 0 ? (
        <EmptyState title="No organizations yet" description={verified ? "No verified organizations yet." : "Be the first to register one."} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {q.data!.data.map((o) => (
              <Link key={o.id} to={`/organizations/${o.slug}`} className="rounded-card">
                <Card className="h-full p-5 transition-colors hover:border-line-strong">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold">{o.name}</h2>
                    {o.verificationStatus === "VERIFIED" && <Badge tone="green"><ShieldCheck className="size-3" aria-hidden />Verified</Badge>}
                  </div>
                  <p className="mt-2 line-clamp-3 text-sm text-muted">{o.description ?? "No description yet."}</p>
                  <p className="mt-4 text-xs text-faint">{o.teamCount} team{o.teamCount === 1 ? "" : "s"}</p>
                </Card>
              </Link>
            ))}
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={q.data!.meta.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
