import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { FileLink } from "@/components/safety/Evidence";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/utils";

type Report = { id: string; category: string; description: string; status: string; decision: string | null; moderatorNote: string | null; createdAt: string; reporter: string; target: string; targetType: string; evidence: { id: string; url: string | null; uploadId: string | null; fileName: string | null }[] };
type DQ = { id: string; title: string; category: string; status: string; reporter: string; mine: boolean; assignedToId: string | null; appealCount: number; createdAt: string };

export function ReportsQueue() {
  const { can } = useAuth();
  const q = useGet<Report[]>(["moderation", "reports"], "/moderation/reports");
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState message="Couldn't load reports." onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No open reports" description="Nothing is waiting for review." />;
  return <div className="space-y-3">{q.data!.map((r) => <ReportCard key={r.id} r={r} canRestrict={can("admin:users")} />)}</div>;
}

function ReportCard({ r, canRestrict }: { r: Report; canRestrict: boolean }) {
  const [decision, setDecision] = useState("DISMISS");
  const [note, setNote] = useState("");
  const [warn, setWarn] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const decide = useAction(() => api.post(`/moderation/reports/${r.id}/decide`, { decision, note: note.trim(), warningMessage: decision === "WARN" ? warn.trim() : undefined }), { success: "Decision saved", invalidate: [["moderation"]] });
  function submit() {
    setErr(null);
    if (note.trim().length < 10) return setErr("Record your reasoning (10+ characters).");
    if (decision === "WARN" && warn.trim().length < 10) return setErr("Write the public warning (10+ characters).");
    decide.mutate(undefined);
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{r.category.replace("_", " ").toLowerCase()} · {r.target}</h3><div className="flex gap-2"><Badge tone={statusTone(r.status)}>{r.status.replace("_", " ").toLowerCase()}</Badge><span className="text-xs text-faint">by @{r.reporter} · {formatDateTime(r.createdAt)}</span></div></div>
      <p className="whitespace-pre-wrap text-sm text-muted">{r.description}</p>
      <ul className="space-y-1 text-sm">{r.evidence.map((e) => <li key={e.id}>{e.url ? <a className="break-all text-primary-hover hover:underline" href={e.url} target="_blank" rel="noopener noreferrer nofollow">{e.url}</a> : e.uploadId && <FileLink id={e.uploadId} name={e.fileName} />}</li>)}</ul>
      {r.moderatorNote && <p className="text-xs text-faint">Previous note: {r.moderatorNote}</p>}
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <Field label="Decision"><Select value={decision} onChange={(e) => setDecision(e.target.value)}><option value="DISMISS">Dismiss: no action</option><option value="WARN">Issue public warning</option><option value="RECOMMEND_RESTRICTION">Recommend restriction</option>{canRestrict && <option value="RESTRICT">Restrict account</option>}</Select></Field>
        <Field label="Reasoning (internal)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {decision === "WARN" && <Field label="Public warning text" hint="Shown on the profile. Keep it factual."><Input value={warn} maxLength={300} onChange={(e) => setWarn(e.target.value)} /></Field>}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <Button loading={decide.isPending} onClick={submit}>Save decision</Button>
    </Card>
  );
}

export function DisputesQueue() {
  const q = useGet<DQ[]>(["moderation", "disputes"], "/moderation/disputes");
  const take = useAction((id: string) => api.post(`/moderation/disputes/${id}/assign`), { success: "Assigned to you", invalidate: [["moderation"]] });
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState message="Couldn't load disputes." onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No open disputes" description="Nothing is waiting for review." />;
  return (
    <div className="space-y-3">{q.data!.map((d) => (
      <Card key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><p className="font-medium">{d.title}</p><p className="text-sm text-muted">{d.category.replace("_", " ").toLowerCase()} · @{d.reporter} · {formatDateTime(d.createdAt)}{d.appealCount ? " · appeal" : ""}</p></div>
        <div className="flex items-center gap-2"><Badge tone={statusTone(d.status)}>{d.status.replace("_", " ").toLowerCase()}</Badge>
          {d.mine ? <Button size="sm" asChild><Link to={`/admin/disputes/${d.id}`}>Open</Link></Button> : d.assignedToId ? <span className="text-xs text-faint">assigned</span> : <Button size="sm" loading={take.isPending} onClick={() => take.mutate(d.id)}>Take</Button>}</div>
      </Card>))}
    </div>
  );
}
