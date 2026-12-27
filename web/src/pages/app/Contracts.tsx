import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";

type Item = { id: string; kind: string; title: string; status: string; expiresAt: string | null; createdAt: string; isCreator: boolean; myStatus: string; myRole: string; needsMyResponse: boolean };
type Meta = { consentText: string; disclaimer: string };
type Template = { id: string; builtin: boolean; kind: string; title: string; body: string };
type Detail = {
  id: string; kind: string; title: string; body: string; status: string; expiresAt: string | null; contentHash: string | null; sentAt: string | null; activatedAt: string | null; endedAt: string | null; isCreator: boolean; disclaimer: string; access: string;
  parties: { username: string; displayName: string; role: string; status: string; respondedAt: string | null; legalReviewObtained: boolean; isMe: boolean; isCreator: boolean }[];
  history: { action: string; note: string | null; createdAt: string; actor: string | null }[];
};
const KINDS = ["TEAM", "PLAYER", "ORGANIZATION", "SPONSORSHIP", "COACHING", "CUSTOM"];

export function Disclaimer({ text }: { text?: string }) {
  return <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">{text ?? "EsportsGrid agreements are electronic records of what parties agreed to. They are not legal advice and are not automatically legally binding. Get legal advice for anything important."}</p>;
}

export default function Contracts() {
  const q = useGet<Item[]>(["contracts"], "/contracts");
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="Agreements" description="Draft, send and accept electronic agreements with a tamper-evident record of who agreed to what." actions={<Button onClick={() => setOpen(true)}>New agreement</Button>} />
      <Disclaimer />
      <div className="mt-6">
        {q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState message="Couldn't load agreements." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No agreements yet" description="Create a team, player, coaching or sponsorship agreement from a template." action={<Button onClick={() => setOpen(true)}>New agreement</Button>} /> : (
          <div className="space-y-3">{q.data!.map((c) => (
            <Link key={c.id} to={`/contracts/${c.id}`} className="block rounded-card"><Card className="p-4 hover:border-line-strong">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{c.title}</span><div className="flex gap-2">{c.needsMyResponse && <Badge tone="amber">Needs your response</Badge>}<Badge tone={statusTone(c.status)}>{c.status.toLowerCase()}</Badge></div></div>
              <p className="text-sm text-muted">{c.kind.toLowerCase()} · you are: {c.myRole}{c.isCreator ? " (author)" : ""} · created {formatDateTime(c.createdAt)}</p>
            </Card></Link>
          ))}</div>
        )}
      </div>
      {open && <CreateModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function CreateModal({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const tpl = useGet<Template[]>(["contracts", "templates"], "/contracts/templates");
  const [f, setF] = useState({ kind: "PLAYER", title: "", body: "", creatorRole: "Issuer", partyName: "", partyRole: "Counterparty", expires: "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const create = useAction(
    () => api.post<{ id: string }>("/contracts", { kind: f.kind, title: f.title.trim(), body: f.body.trim(), creatorRole: f.creatorRole, expiresAt: f.expires ? new Date(f.expires).toISOString() : undefined, parties: f.partyName.split(",").map((s) => s.trim().replace(/^@/, "")).filter(Boolean).map((username) => ({ username, role: f.partyRole })) }),
    { success: "Draft saved", invalidate: [["contracts"]], onSuccess: (r) => { onClose(); nav(`/contracts/${(r as unknown as { data: { id: string } }).data.id}`); } },
  );
  function submit() {
    setErr(null);
    if (f.title.trim().length < 3) return setErr("Add a title.");
    if (f.body.trim().length < 20) return setErr("The agreement text needs at least 20 characters.");
    if (!f.partyName.trim()) return setErr("Add the username of the other party.");
    create.mutate(undefined);
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="New agreement" description="Saved as a draft first. Nothing is sent until you confirm." wide>
      <div className="space-y-4">
        <Field label="Start from a template">
          <Select defaultValue="" onChange={(e) => { const t = tpl.data?.find((x) => x.id === e.target.value); if (t) setF({ ...f, kind: t.kind, title: t.title, body: t.body }); }}>
            <option value="">Blank</option>{tpl.data?.map((t) => <option key={t.id} value={t.id}>{t.title}{t.builtin ? "" : " (mine)"}</option>)}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type"><Select value={f.kind} onChange={set("kind")}>{KINDS.map((k) => <option key={k} value={k}>{k.toLowerCase()}</option>)}</Select></Field>
          <Field label="Title"><Input value={f.title} onChange={set("title")} /></Field>
        </div>
        <Field label="Agreement text"><Textarea rows={8} value={f.body} onChange={set("body")} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Other party username(s)" hint="Comma separated"><Input value={f.partyName} onChange={set("partyName")} placeholder="@username" /></Field>
          <Field label="Their role"><Input value={f.partyRole} onChange={set("partyRole")} /></Field>
          <Field label="Your role"><Input value={f.creatorRole} onChange={set("creatorRole")} /></Field>
        </div>
        <Field label="Expires (optional)"><Input type="date" value={f.expires} onChange={set("expires")} /></Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={create.isPending} onClick={submit}>Save draft</Button></div>
      </div>
    </Modal>
  );
}

export function ContractDetail() {
  const { id } = useParams();
  const q = useGet<Detail>(["contracts", id], `/contracts/${id}`);
  const meta = useGet<Meta>(["contracts", "meta"], "/contracts/meta");
  const [consent, setConsent] = useState(false);
  const [legal, setLegal] = useState(false);
  const [confirm, setConfirm] = useState<null | "decline" | "cancel">(null);
  const inv = [["contracts"]];
  const send = useAction(() => api.post(`/contracts/${id}/send`, { consent: true, legalReviewObtained: legal }), { success: "Agreement sent", invalidate: inv });
  const accept = useAction(() => api.post(`/contracts/${id}/respond`, { accept: true, consent: true, legalReviewObtained: legal }), { success: "You accepted this agreement", invalidate: inv });
  const decline = useAction(() => api.post(`/contracts/${id}/respond`, { accept: false }), { success: "You declined", invalidate: inv, onSuccess: () => setConfirm(null) });
  const cancel = useAction(() => api.post(`/contracts/${id}/cancel`, {}), { success: "Agreement ended", invalidate: inv, onSuccess: () => setConfirm(null) });
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError || !q.data) return <ErrorState message="This agreement doesn't exist or you aren't a party to it." />;
  const c = q.data;
  const me = c.parties.find((p) => p.isMe);
  const canSend = c.status === "DRAFT" && c.isCreator;
  const canRespond = c.status === "SENT" && me?.status === "PENDING";
  const canEnd = (c.status === "DRAFT" || c.status === "SENT") && c.isCreator ? true : c.status === "ACTIVE" && !!me;
  return (
    <div className="max-w-3xl">
      <PageHeader title={c.title} description={`${c.kind.toLowerCase()} agreement`} actions={<Badge tone={statusTone(c.status)}>{c.status.toLowerCase()}</Badge>} />
      <Disclaimer text={c.disclaimer} />
      <Card className="mt-6 whitespace-pre-wrap p-5 text-sm leading-relaxed">{c.body}</Card>
      <h2 className="mt-8 font-semibold">Parties</h2>
      <ul className="mt-2 space-y-2">{c.parties.map((p) => (
        <li key={p.username} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
          <span><Link to={`/players/${p.username}`} className="font-medium hover:underline">{p.displayName}</Link> <span className="text-muted">@{p.username} · {p.role}{p.isCreator ? " · author" : ""}</span></span>
          <span className="flex items-center gap-2">{p.legalReviewObtained && <Badge tone="blue">legal review confirmed</Badge>}<Badge tone={statusTone(p.status)}>{p.status.toLowerCase()}</Badge></span>
        </li>))}
      </ul>
      {c.contentHash && <p className="mt-3 break-all text-xs text-faint">Content fingerprint (SHA-256): {c.contentHash}</p>}
      {(canSend || canRespond) && (
        <Card className="mt-6 space-y-3 p-5">
          <p className="text-sm text-muted">{meta.data?.consentText}</p>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I have read and understood this notice.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={legal} onChange={(e) => setLegal(e.target.checked)} /> I have obtained legal advice on this agreement (optional).</label>
          <div className="flex flex-wrap gap-2">
            {canSend && <Button disabled={!consent} loading={send.isPending} onClick={() => send.mutate(undefined)}>Send to parties</Button>}
            {canRespond && <><Button disabled={!consent} loading={accept.isPending} onClick={() => accept.mutate(undefined)}>Accept</Button><Button variant="danger" onClick={() => setConfirm("decline")}>Decline</Button></>}
          </div>
        </Card>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {canSend && <Button variant="secondary" asChild><Link to={`/contracts/${c.id}`} onClick={(e) => { e.preventDefault(); const t = window.prompt("New title", c.title); if (t && t.trim().length >= 3) api.patch(`/contracts/${c.id}`, { title: t.trim() }).then(() => q.refetch()); }}>Edit title</Link></Button>}
        {canEnd && <Button variant="danger" onClick={() => setConfirm("cancel")}>{c.status === "ACTIVE" ? "End agreement" : "Cancel"}</Button>}
        {c.status !== "DRAFT" && <Button variant="secondary" asChild><Link to={`/disputes?new=1&contract=${c.id}`}>Open a dispute</Link></Button>}
      </div>
      <h2 className="mt-8 font-semibold">History</h2>
      <ol className="mt-2 space-y-1 text-sm text-muted">{c.history.map((h, i) => <li key={i}>{formatDateTime(h.createdAt)} · {h.action}{h.actor ? ` by @${h.actor}` : ""}{h.note ? ` — ${h.note}` : ""}</li>)}</ol>
      <ConfirmDialog open={confirm === "decline"} onOpenChange={(o) => !o && setConfirm(null)} title="Decline this agreement?" description="This ends the agreement for everyone." confirmLabel="Decline" danger loading={decline.isPending} onConfirm={() => decline.mutate(undefined)} />
      <ConfirmDialog open={confirm === "cancel"} onOpenChange={(o) => !o && setConfirm(null)} title="End this agreement?" description="All parties will be notified. This cannot be undone." confirmLabel="End agreement" danger loading={cancel.isPending} onConfirm={() => cancel.mutate(undefined)} />
    </div>
  );
}
