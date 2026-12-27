import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Card, ErrorState, Field, Input, Modal, Skeleton, Textarea } from "@/components/ui";
import { ReportButton } from "@/components/safety/ReportButton";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import { CATEGORY_LABEL, type ListingDetail } from "@/lib/market-types";
import { dhakaInputToISO, formatBDT, formatDate, nowDhakaInput } from "@/lib/utils";
import { Rating } from "./Market";

export default function MarketDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const q = useGet<ListingDetail>(["market", "listing", id], `/marketplace/listings/${id}`);
  if (q.isLoading) return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10"><Skeleton className="h-40" /><Skeleton className="h-32" /></div>;
  if (q.isError || !q.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="This listing isn't available." /></div>;
  const l = q.data;
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-2"><Badge tone="blue">{CATEGORY_LABEL[l.category]}</Badge>{l.status !== "ACTIVE" && <Badge tone="amber">{l.status.toLowerCase()}</Badge>}<Rating value={l.rating} count={l.ratingCount} /></div>
        <h1 className="mt-3 text-4xl font-extrabold">{l.title}</h1>
        <p className="mt-1 text-sm text-muted">by <Link className="hover:underline" to={`/players/${l.sellerUsername}`}>{l.sellerName} (@{l.sellerUsername})</Link>{l.sellerVerified && <Badge tone="green" className="ml-2">Verified seller</Badge>}</p>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-muted">{l.description}</p>
        {l.deliveryNote && <p className="mt-3 text-sm"><span className="text-muted">Delivery:</span> {l.deliveryNote}</p>}
        {l.durationMinutes && <p className="text-sm"><span className="text-muted">Session length:</span> {l.durationMinutes} min</p>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-2xl font-semibold">{formatBDT(l.priceBdt)} <span className="text-sm font-normal text-muted">{l.priceUnit}</span></span>
          <div className="flex items-center gap-2">
            {!l.isMine && l.status === "ACTIVE" && (user ? <Button onClick={() => setOpen(true)}>Request order</Button> : <Button asChild><Link to="/login">Sign in to order</Link></Button>)}
            {l.isMine && <Button variant="secondary" asChild><Link to="/market/selling">Manage listing</Link></Button>}
            {!l.isMine && <ReportButton target={{ username: l.sellerUsername }} label="Report seller" />}
          </div>
        </div>
      </Card>
      <p className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">{l.disclaimer}</p>
      <h2 className="mt-8 font-semibold">Reviews</h2>
      <div className="mt-3 space-y-3">{l.reviews.length === 0 && <p className="text-sm text-faint">No reviews yet. Only buyers who completed an order can review.</p>}{l.reviews.map((r, i) => (
        <Card key={i} className="p-4 text-sm"><div className="flex justify-between"><span className="font-medium">@{r.reviewer}</span><span className="text-xs text-faint">{formatDate(r.createdAt)}</span></div><p className="mt-1">{"★".repeat(r.rating)}<span className="text-faint">{"★".repeat(5 - r.rating)}</span></p>{r.comment && <p className="mt-1 text-muted">{r.comment}</p>}</Card>))}
      </div>
      {open && <OrderModal l={l} onClose={() => setOpen(false)} />}
    </div>
  );
}

function OrderModal({ l, onClose }: { l: ListingDetail; onClose: () => void }) {
  const nav = useNavigate();
  const booking = l.category !== "TOPUP";
  const [qty, setQty] = useState("1");
  const [when, setWhen] = useState(nowDhakaInput(1));
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const total = l.priceBdt * (booking ? 1 : Math.max(1, Number(qty) || 1));
  const order = useAction(() => api.post<{ id: string }>("/marketplace/orders", { listingId: l.id, quantity: booking ? 1 : Number(qty) || 1, note: note.trim() || undefined, bookingAt: booking ? dhakaInputToISO(when) : undefined }), { success: "Order requested. The seller was notified.", invalidate: [["market"]], onSuccess: (r) => { onClose(); nav(`/market/orders/${(r as unknown as { data: { id: string } }).data.id}`); } });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Request this order" description="The seller must accept first. You arrange payment and delivery with the seller directly; EsportsGrid does not handle money.">
      <div className="space-y-4">
        {booking ? <Field label="Date and time (Asia/Dhaka)"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field> : <Field label="Quantity"><Input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        <Field label="Note for the seller (optional)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        <p className="text-sm">Total: <b>{formatBDT(total)}</b></p>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={order.isPending} onClick={() => { setErr(null); if (booking && !when) return setErr("Pick a date and time."); order.mutate(undefined); }}>Send request</Button></div>
      </div>
    </Modal>
  );
}
