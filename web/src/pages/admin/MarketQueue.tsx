import { Link } from "react-router-dom";
import { CATEGORY_LABEL, type Listing } from "@/lib/market-types";
import { formatBDT } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Skeleton } from "@/components/ui";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";

function Row({ l }: { l: Listing }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const review = useAction((approve: boolean) => api.post(`/moderation/market/listings/${l.id}/review`, { approve, note: note.trim() || undefined }), { success: "Decision saved", invalidate: [["moderation"], ["market"]] });
  return (
    <Card className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{l.title}</h3><div className="flex gap-2"><Badge>{CATEGORY_LABEL[l.category]}</Badge>{l.sellerVerified && <Badge tone="green">verified seller</Badge>}</div></div>
      <p className="text-xs text-faint">@{l.sellerUsername} · {formatBDT(l.priceBdt)} {l.priceUnit}</p>
      <p className="whitespace-pre-wrap text-sm text-muted">{l.description}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the seller (required to reject)" aria-label="Review note" />
        <div className="flex gap-2"><Button size="sm" loading={review.isPending} onClick={() => review.mutate(true)}>Approve</Button><Button size="sm" variant="danger" disabled={review.isPending} onClick={() => { if (!note.trim()) return setErr("Add a reason before rejecting."); setErr(null); review.mutate(false); }}>Reject</Button></div>
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </Card>
  );
}

export function MarketQueue() {
  const q = useGet<Listing[]>(["moderation", "market"], "/moderation/market/listings");
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState message="Couldn't load the listing queue." onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No listings waiting" description="New and edited listings appear here for approval." action={<Button variant="secondary" asChild><Link to="/market">View marketplace</Link></Button>} />;
  return <div className="space-y-3">{q.data!.map((l) => <Row key={l.id} l={l} />)}</div>;
}
