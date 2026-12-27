import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { CATEGORY_LABEL, type Listing } from "@/lib/market-types";
import { formatBDT } from "@/lib/utils";

export default function Selling() {
  const q = useGet<Listing[]>(["market", "mine"], "/marketplace/mine/listings");
  const [open, setOpen] = useState(false);
  const inv = [["market"]];
  const act = useAction((v: { id: string; a: "submit" | "pause" | "resume" }) => api.post(`/marketplace/listings/${v.id}/${v.a}`), { success: "Updated", invalidate: inv });
  return (
    <div>
      <PageHeader title="My listings" description="Every new or edited listing is reviewed by a moderator before it appears publicly." actions={<><Button variant="secondary" asChild><Link to="/market/orders">Orders</Link></Button><Button onClick={() => setOpen(true)}>New listing</Button></>} />
      {q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState message="Couldn't load your listings." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="You aren't selling anything yet" description="Offer coaching, editing, casting or crew work. Top-up sellers need a verified identity." action={<Button onClick={() => setOpen(true)}>Create a listing</Button>} /> : (
        <div className="space-y-3">{q.data!.map((l) => (
          <Card key={l.id} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/market/${l.id}`} className="font-medium hover:underline">{l.title}</Link><div className="flex gap-2"><Badge>{CATEGORY_LABEL[l.category]}</Badge><Badge tone={statusTone(l.status)}>{l.status.toLowerCase()}</Badge></div></div>
            <p className="text-sm text-muted">{formatBDT(l.priceBdt)} {l.priceUnit} · {l.ratingCount} review{l.ratingCount === 1 ? "" : "s"}</p>
            {l.status === "REJECTED" && l.moderationNote && <p className="mt-1 text-sm text-danger">Moderator: {l.moderationNote}</p>}
            <div className="mt-3 flex gap-2">
              {(l.status === "DRAFT" || l.status === "REJECTED") && <Button size="sm" loading={act.isPending} onClick={() => act.mutate({ id: l.id, a: "submit" })}>Submit for review</Button>}
              {l.status === "ACTIVE" && <Button size="sm" variant="secondary" onClick={() => act.mutate({ id: l.id, a: "pause" })}>Pause</Button>}
              {l.status === "PAUSED" && <Button size="sm" variant="secondary" onClick={() => act.mutate({ id: l.id, a: "resume" })}>Resume</Button>}
            </div>
          </Card>))}
        </div>
      )}
      {open && <CreateModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function CreateModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ category: "SERVICE", title: "", description: "", price: "", unit: "per order", duration: "60", delivery: "", legit: false });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const topup = f.category === "TOPUP";
  const create = useAction(() => api.post("/marketplace/listings", { category: f.category, title: f.title.trim(), description: f.description.trim(), priceBdt: Number(f.price), priceUnit: f.unit.trim() || "per order", durationMinutes: topup ? undefined : Number(f.duration), deliveryNote: f.delivery.trim() || undefined, legitimateSourceConfirmed: topup ? f.legit : undefined }), { success: "Saved as a draft. Submit it for review when you're ready.", invalidate: [["market"]], onSuccess: onClose });
  function submit() {
    setErr(null);
    if (f.title.trim().length < 5) return setErr("The title needs at least 5 characters.");
    if (f.description.trim().length < 30) return setErr("Describe your offer in at least 30 characters.");
    if (!(Number(f.price) >= 1)) return setErr("Enter a price in BDT.");
    if (topup && !f.legit) return setErr("Confirm that your currency comes from official channels.");
    create.mutate(undefined);
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="New listing" description="Payment and delivery happen between you and the buyer; EsportsGrid doesn't handle money." wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><Select value={f.category} onChange={set("category")}><option value="SERVICE">Service (coaching, editing, design)</option><option value="CREW">Crew hire (caster, admin, referee)</option><option value="TOPUP">Top-up (verified sellers)</option></Select></Field>
          <Field label="Title"><Input value={f.title} onChange={set("title")} maxLength={120} /></Field>
        </div>
        <Field label="Description"><Textarea rows={5} value={f.description} onChange={set("description")} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Price (BDT)"><Input type="number" min={1} value={f.price} onChange={set("price")} /></Field>
          <Field label="Price unit"><Input value={f.unit} onChange={set("unit")} placeholder="per hour" /></Field>
          {!topup && <Field label="Booking length (min)"><Input type="number" min={15} max={1440} value={f.duration} onChange={set("duration")} /></Field>}
        </div>
        <Field label="Delivery note (optional)"><Input value={f.delivery} onChange={set("delivery")} maxLength={200} /></Field>
        {topup && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.legit} onChange={(e) => setF({ ...f, legit: e.target.checked })} /> I source in-game currency only through the publisher's official channels or authorised partners, and I never ask for account passwords.</label>}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={create.isPending} onClick={submit}>Save draft</Button></div>
      </div>
    </Modal>
  );
}
