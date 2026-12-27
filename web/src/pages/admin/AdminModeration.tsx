import { useState } from "react";
import { Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Tabs, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";
import { MarketQueue } from "./MarketQueue";
import { DisputesQueue, ReportsQueue } from "./SafetyQueues";

type VReq = { id: string; kind: string; note: string | null; evidenceUrl: string | null; username: string; displayName: string; esportsId: string; createdAt: string };
type Ach = { id: string; kind: string; title: string; description: string | null; evidenceUrl: string | null; username: string; displayName: string; createdAt: string };

function ReviewRow({ title, meta, body, evidenceUrl, onReview, busy }: { title: string; meta: string; body?: string | null; evidenceUrl?: string | null; onReview: (approve: boolean, note: string) => void; busy: boolean }) {
  const [note, setNote] = useState("");
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-medium">{title}</h3><span className="text-xs text-faint">{meta}</span></div>
      {body && <p className="mt-2 text-sm text-muted">{body}</p>}
      {evidenceUrl && <a href={evidenceUrl} target="_blank" rel="noreferrer noopener" className="mt-2 inline-block break-all text-sm text-primary-hover hover:underline">{evidenceUrl}</a>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the player (optional)" maxLength={500} aria-label="Review note" />
        <div className="flex gap-2"><Button size="sm" loading={busy} onClick={() => onReview(true, note)}>Approve</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => onReview(false, note)}>Reject</Button></div>
      </div>
    </Card>
  );
}

function Queue<T extends { id: string }>({ url, queryKey, reviewPath, render, emptyTitle }: { url: string; queryKey: string[]; reviewPath: (id: string) => string; render: (r: T) => { title: string; meta: string; body?: string | null; evidenceUrl?: string | null }; emptyTitle: string }) {
  const q = useGet<T[]>(queryKey, url);
  const review = useAction((v: { id: string; approve: boolean; note: string }) => api.post(reviewPath(v.id), { approve: v.approve, note: v.note || undefined }), { success: "Decision saved", invalidate: [queryKey, ["moderation", "summary"]] });
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState message="Couldn't load the queue." onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title={emptyTitle} description="Nothing is waiting for review." />;
  return <div className="space-y-3">{q.data!.map((r) => <ReviewRow key={r.id} {...render(r)} busy={review.isPending} onReview={(approve, note) => review.mutate({ id: r.id, approve, note })} />)}</div>;
}

function RecordForm() {
  const [f, setF] = useState({ username: "", kind: "DISCIPLINARY", title: "", body: "", visibility: "PRIVATE" });
  const add = useAction(() => api.post("/moderation/trust-records", { ...f, username: f.username.trim().replace(/^@/, ""), body: f.body || undefined }), { success: "Record added; the player was notified", onSuccess: () => setF({ ...f, username: "", title: "", body: "" }) });
  return (
    <Card className="p-5">
      <h2 className="font-semibold">Add a disciplinary record</h2>
      <p className="mt-1 text-sm text-muted">Records are private by default. Make a record public only when it is a verified decision; public warnings lower the trust score.</p>
      <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (f.username && f.title.trim().length >= 3) add.mutate(undefined); }}>
        <Field label="Player username" htmlFor="r-u"><Input id="r-u" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label="Type" htmlFor="r-k"><Select id="r-k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="DISCIPLINARY">Disciplinary</option><option value="WARNING">Warning</option></Select></Field>
        <Field label="Title" htmlFor="r-t"><Input id="r-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} /></Field>
        <Field label="Visibility" htmlFor="r-v"><Select id="r-v" value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="PRIVATE">Private (player and staff)</option><option value="PUBLIC">Public</option></Select></Field>
        <div className="sm:col-span-2"><Field label="Details" htmlFor="r-b"><Textarea id="r-b" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Button type="submit" loading={add.isPending}>Add record</Button></div>
      </form>
    </Card>
  );
}

export const MODERATION_TABS: { id: string; label: string }[] = [];

export default function AdminModeration() {
  const summary = useGet<Record<string, number>>(["moderation", "summary"], "/moderation/summary", { refetchInterval: 30_000 });
  const [tab, setTab] = useState("verification");
  const n = (k: string) => (summary.data?.[k] ? ` (${summary.data[k]})` : "");
  const tabs = [
    { id: "verification", label: `Verification${n("verification")}` },
    { id: "achievements", label: `Achievements${n("achievements")}` },
    { id: "records", label: "Records" },
    { id: "reports", label: `Reports${n("reports")}` },
    { id: "disputes", label: `Disputes${n("disputes")}` },
    { id: "market", label: `Listings${n("listings")}` },
    ...MODERATION_TABS,
  ];
  return (
    <div>
      <PageHeader title="Moderation" description="Review queues for verification, achievements and trust records. Every decision is audit-logged and notifies the player." />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === "verification" && <Queue<VReq> url="/moderation/verification-requests" queryKey={["moderation", "verification"]} reviewPath={(id) => `/moderation/verification-requests/${id}/review`} emptyTitle="No pending verification requests" render={(r) => ({ title: `${r.displayName} (@${r.username}) · ${r.kind.toLowerCase()}`, meta: `${r.esportsId} · ${formatDateTime(r.createdAt)}`, body: r.note, evidenceUrl: r.evidenceUrl })} />}
        {tab === "achievements" && <Queue<Ach> url="/moderation/achievements" queryKey={["moderation", "achievements"]} reviewPath={(id) => `/moderation/achievements/${id}/review`} emptyTitle="No pending achievement claims" render={(r) => ({ title: `${r.title} · ${r.kind.toLowerCase()}`, meta: `${r.displayName} (@${r.username}) · ${formatDateTime(r.createdAt)}`, body: r.description, evidenceUrl: r.evidenceUrl })} />}
        {tab === "market" && <MarketQueue />}
        {tab === "reports" && <ReportsQueue />}
        {tab === "disputes" && <DisputesQueue />}
        {tab === "records" && <RecordForm />}
      </div>
    </div>
  );
}
