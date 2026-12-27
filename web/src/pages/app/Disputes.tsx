import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, statusTone } from "@/components/ui";
import { FileLink, FilePicker } from "@/components/safety/Evidence";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";

type Item = { id: string; category: string; title: string; status: string; updatedAt: string; myRole: string };
type Detail = {
  id: string; category: string; title: string; description: string; status: string; resolution: string | null; resolvedAt: string | null; appealCount: number; myRole: string; reporter: string; against: string | null; againstOrganization: { name: string; slug: string } | null; assignedTo: string | null;
  canAppeal: boolean; canPost: boolean;
  messages: { id: string; kind: string; body: string; author: string; createdAt: string }[];
  evidence: { id: string; url: string | null; description: string | null; uploadId: string | null; fileName: string | null; by: string; createdAt: string }[];
};
const CATS: Record<string, string> = { PRIZE_PAYMENT: "Prize payment", RESULT_DISPUTE: "Result dispute", CONTRACT_BREACH: "Agreement breach", CHEATING: "Cheating", HARASSMENT: "Harassment", MARKETPLACE_ORDER: "Marketplace order", OTHER: "Other" };

export default function Disputes() {
  const [sp] = useSearchParams();
  const [open, setOpen] = useState(sp.get("new") === "1");
  const q = useGet<Item[]>(["disputes"], "/disputes");
  return (
    <div>
      <PageHeader title="Disputes" description="Raise a problem with a player or organization. A moderator reviews both sides, and you can appeal a decision once." actions={<Button onClick={() => setOpen(true)}>Open a dispute</Button>} />
      {q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState message="Couldn't load disputes." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No disputes" description="If something goes wrong with a prize, a result or an agreement, you can open a dispute here." /> : (
        <div className="space-y-3">{q.data!.map((d) => (
          <Link key={d.id} to={`/disputes/${d.id}`} className="block rounded-card"><Card className="p-4 hover:border-line-strong">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{d.title}</span><Badge tone={statusTone(d.status)}>{d.status.replace("_", " ").toLowerCase()}</Badge></div>
            <p className="text-sm text-muted">{CATS[d.category]} · you are the {d.myRole.toLowerCase()} · updated {formatDateTime(d.updatedAt)}</p>
          </Card></Link>
        ))}</div>
      )}
      {open && <NewDispute contractId={sp.get("contract") ?? undefined} orderId={sp.get("order") ?? undefined} onClose={() => setOpen(false)} />}
    </div>
  );
}

function NewDispute({ contractId, orderId, onClose }: { contractId?: string; orderId?: string; onClose: () => void }) {
  const [f, setF] = useState({ category: orderId ? "MARKETPLACE_ORDER" : "PRIZE_PAYMENT", title: "", description: "", against: "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const create = useAction(() => api.post("/disputes", { category: f.category, title: f.title.trim(), description: f.description.trim(), againstUsername: orderId ? undefined : f.against.trim().replace(/^@/, "").toLowerCase(), contractId, orderId }), { success: "Dispute opened", invalidate: [["disputes"]], onSuccess: onClose });
  function submit() {
    setErr(null);
    if (f.title.trim().length < 5) return setErr("Add a short title (5+ characters).");
    if (f.description.trim().length < 20) return setErr("Describe what happened in at least 20 characters.");
    if (!orderId && !f.against.trim()) return setErr("Enter the username of the person this is about.");
    create.mutate(undefined);
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Open a dispute" description="The other party is notified and can respond. Only the parties and an assigned moderator can see it.">
      <div className="space-y-4">
        <Field label="Category"><Select value={f.category} onChange={set("category")}>{Object.entries(CATS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        {!orderId && <Field label="Against (username)"><Input placeholder="@username" value={f.against} onChange={set("against")} /></Field>}
        <Field label="Title"><Input value={f.title} onChange={set("title")} /></Field>
        <Field label="What happened?"><Textarea rows={5} value={f.description} onChange={set("description")} /></Field>
        {contractId && <p className="text-xs text-muted">Linked to an agreement you are a party to.</p>}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={create.isPending} onClick={submit}>Open dispute</Button></div>
      </div>
    </Modal>
  );
}

export function DisputeDetail({ staff = false }: { staff?: boolean }) {
  const { id } = useParams();
  const q = useGet<Detail>(["disputes", id], `/disputes/${id}`);
  const [msg, setMsg] = useState("");
  const [ev, setEv] = useState("");
  const [appeal, setAppeal] = useState("");
  const [showAppeal, setShowAppeal] = useState(false);
  const inv = [["disputes"], ["moderation"]];
  const post = useAction(() => api.post(`/disputes/${id}/messages`, { body: msg.trim() }), { invalidate: inv, onSuccess: () => setMsg("") });
  const addEv = useAction((v: { url?: string; uploadId?: string; description?: string }) => api.post(`/disputes/${id}/evidence`, v), { success: "Evidence added", invalidate: inv, onSuccess: () => setEv("") });
  const doAppeal = useAction(() => api.post(`/disputes/${id}/appeal`, { message: appeal.trim() }), { success: "Appeal submitted", invalidate: inv, onSuccess: () => setShowAppeal(false) });
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError || !q.data) return <ErrorState message="This dispute doesn't exist or you don't have access." />;
  const d = q.data;
  const isStaff = d.myRole === "STAFF";
  return (
    <div className="max-w-3xl">
      <PageHeader title={d.title} description={`${CATS[d.category]} · @${d.reporter} vs ${d.against ? "@" + d.against : d.againstOrganization?.name}`} actions={<Badge tone={statusTone(d.status)}>{d.status.replace("_", " ").toLowerCase()}</Badge>} />
      <Card className="whitespace-pre-wrap p-5 text-sm">{d.description}</Card>
      {d.resolution && <Card className="mt-4 border-primary/30 p-5"><h2 className="font-semibold">Decision</h2><p className="mt-1 whitespace-pre-wrap text-sm text-muted">{d.resolution}</p></Card>}
      {d.canAppeal && !showAppeal && <Button className="mt-4" variant="secondary" onClick={() => setShowAppeal(true)}>Appeal this decision</Button>}
      {showAppeal && <Card className="mt-4 space-y-3 p-5"><Field label="Why should this be reviewed again?" hint="A different moderator will review it. You can appeal once, within 14 days."><Textarea rows={4} value={appeal} onChange={(e) => setAppeal(e.target.value)} /></Field><Button loading={doAppeal.isPending} disabled={appeal.trim().length < 20} onClick={() => doAppeal.mutate(undefined)}>Submit appeal</Button></Card>}

      <h2 className="mt-8 font-semibold">Evidence</h2>
      <ul className="mt-2 space-y-2 text-sm">{d.evidence.length === 0 && <li className="text-faint">No evidence yet.</li>}{d.evidence.map((e) => (
        <li key={e.id} className="rounded-lg border border-line px-3 py-2">
          {e.url && <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary-hover hover:underline">{e.url}</a>}
          {e.uploadId && <FileLink id={e.uploadId} name={e.fileName} />}
          {e.description && <p className="text-muted">{e.description}</p>}
          <p className="text-xs text-faint">@{e.by} · {formatDateTime(e.createdAt)}</p>
        </li>))}
      </ul>
      {d.canPost && !isStaff && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-[14rem] flex-1"><Input placeholder="Evidence link (https://…)" value={ev} onChange={(e) => setEv(e.target.value)} aria-label="Evidence link" /></div>
          <Button variant="secondary" disabled={!/^https?:\/\//.test(ev)} loading={addEv.isPending} onClick={() => addEv.mutate({ url: ev })}>Add link</Button>
          <FilePicker onUploaded={(f) => addEv.mutate({ uploadId: f.id })} />
        </div>
      )}

      <h2 className="mt-8 font-semibold">Conversation</h2>
      <div className="mt-2 space-y-2">{d.messages.length === 0 && <p className="text-sm text-faint">No messages yet.</p>}{d.messages.map((m) => (
        <div key={m.id} className={`rounded-lg border px-3 py-2 text-sm ${m.kind === "DECISION" ? "border-primary/40" : m.kind === "INTERNAL_NOTE" ? "border-warning/40 bg-warning/5" : "border-line"}`}>
          <p className="text-xs text-faint">@{m.author} · {m.kind === "INTERNAL_NOTE" ? "internal note (staff only)" : m.kind.toLowerCase()} · {formatDateTime(m.createdAt)}</p>
          <p className="whitespace-pre-wrap">{m.body}</p>
        </div>))}
      </div>
      {d.canPost && (staff ? isStaff : !isStaff) && (
        <div className="mt-3 space-y-2"><Textarea rows={3} placeholder="Write a message…" value={msg} onChange={(e) => setMsg(e.target.value)} aria-label="Message" /><Button loading={post.isPending} disabled={!msg.trim()} onClick={() => post.mutate(undefined)}>Send message</Button></div>
      )}
    </div>
  );
}
