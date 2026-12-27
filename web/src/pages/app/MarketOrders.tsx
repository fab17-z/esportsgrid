import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, PageHeader, Select, Skeleton, Tabs, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { CATEGORY_LABEL, type OrderDetail, type OrderItem } from "@/lib/market-types";
import { formatBDT, formatDateTime } from "@/lib/utils";

export default function MarketOrders() {
  const [role, setRole] = useState("buyer");
  const q = useGet<OrderItem[]>(["market", "orders", role], `/marketplace/orders?role=${role}`);
  return (
    <div>
      <PageHeader title="Marketplace orders" description="Orders you placed and orders you received." actions={<Button variant="secondary" asChild><Link to="/market">Browse</Link></Button>} />
      <Tabs tabs={[{ id: "buyer", label: "Buying" }, { id: "seller", label: "Selling" }]} value={role} onChange={setRole} />
      <div className="mt-6">{q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState message="Couldn't load orders." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No orders" description={role === "buyer" ? "Browse the marketplace to place your first order." : "Orders for your listings will appear here."} /> : (
        <div className="space-y-3">{q.data!.map((o) => (
          <Link key={o.id} to={`/market/orders/${o.id}`} className="block rounded-card"><Card className="p-4 hover:border-line-strong">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{o.title}</span><Badge tone={statusTone(o.status)}>{o.status.toLowerCase()}</Badge></div>
            <p className="text-sm text-muted">{CATEGORY_LABEL[o.category]} · {formatBDT(o.totalBdt)} · {role === "buyer" ? "seller" : "buyer"} @{o.other}{o.bookingAt ? ` · ${formatDateTime(o.bookingAt)}` : ""}</p>
          </Card></Link>))}
        </div>)}
      </div>
    </div>
  );
}

export function OrderPage() {
  const { id } = useParams();
  const q = useGet<OrderDetail>(["market", "order", id], `/marketplace/orders/${id}`);
  const [confirm, setConfirm] = useState<null | "cancel" | "decline">(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const inv = [["market"], ["disputes"]];
  const step = useAction((a: string) => api.post(`/marketplace/orders/${id}/${a}`), { success: "Order updated", invalidate: inv, onSuccess: () => setConfirm(null) });
  const review = useAction(() => api.post(`/marketplace/orders/${id}/review`, { rating: Number(rating), comment: comment.trim() || undefined }), { success: "Thanks for your review", invalidate: inv });
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError || !q.data) return <ErrorState message="This order doesn't exist or isn't yours." />;
  const o = q.data;
  const seller = o.myRole === "SELLER";
  return (
    <div className="max-w-2xl">
      <PageHeader title={o.title} description={`${CATEGORY_LABEL[o.category]} order · ${seller ? `buyer @${o.buyer}` : `seller @${o.seller}`}`} actions={<Badge tone={statusTone(o.status)}>{o.status.toLowerCase()}</Badge>} />
      <Card className="space-y-2 p-5 text-sm">
        <p>Total: <b>{formatBDT(o.totalBdt)}</b> ({o.quantity} × {formatBDT(o.unitPriceBdt)})</p>
        {o.bookingAt && <p>Booking: {formatDateTime(o.bookingAt)}{o.durationMinutes ? ` · ${o.durationMinutes} min` : ""}</p>}
        {o.buyerNote && <p className="text-muted">Buyer note: {o.buyerNote}</p>}
        {o.statusNote && <p className="text-muted">Latest note: {o.statusNote}</p>}
      </Card>
      <p className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">{o.disclaimer}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {seller && o.status === "REQUESTED" && <><Button loading={step.isPending} onClick={() => step.mutate("accept")}>Accept</Button><Button variant="danger" onClick={() => setConfirm("decline")}>Decline</Button></>}
        {seller && o.status === "ACCEPTED" && <Button loading={step.isPending} onClick={() => step.mutate("deliver")}>Mark as delivered</Button>}
        {!seller && o.status === "DELIVERED" && <Button loading={step.isPending} onClick={() => step.mutate("complete")}>Confirm delivery</Button>}
        {(o.status === "REQUESTED" || o.status === "ACCEPTED") && !(seller && o.status === "REQUESTED") && <Button variant="secondary" onClick={() => setConfirm("cancel")}>Cancel order</Button>}
        {["ACCEPTED", "DELIVERED", "COMPLETED"].includes(o.status) && <Button variant="secondary" asChild><Link to={`/disputes?new=1&order=${o.id}`}>Report a problem</Link></Button>}
      </div>
      {o.review && <Card className="mt-6 p-4 text-sm"><p className="font-medium">Your review: {"★".repeat(o.review.rating)}</p>{o.review.comment && <p className="text-muted">{o.review.comment}</p>}</Card>}
      {o.canReview && (
        <Card className="mt-6 space-y-3 p-5"><h2 className="font-semibold">Leave a review</h2>
          <Field label="Rating"><Select value={rating} onChange={(e) => setRating(e.target.value)}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? "s" : ""}</option>)}</Select></Field>
          <Field label="Comment (optional)"><Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} /></Field>
          <Button loading={review.isPending} onClick={() => review.mutate(undefined)}>Submit review</Button></Card>
      )}
      <ConfirmDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)} title={confirm === "decline" ? "Decline this order?" : "Cancel this order?"} description="The other party will be notified." confirmLabel={confirm === "decline" ? "Decline" : "Cancel order"} danger loading={step.isPending} onConfirm={() => step.mutate(confirm!)} />
    </div>
  );
}
