import { useState } from "react";
import { Flag } from "lucide-react";
import { Button, Field, Modal, Select, Textarea, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { Link } from "react-router-dom";
import { FilePicker } from "./Evidence";

type Target = { username?: string; organizationId?: string; tournamentId?: string };
const CATEGORIES = [["SCAM", "Scam or fraud"], ["FAKE_PRIZE", "Fake or unpaid prize"], ["IMPERSONATION", "Impersonation"], ["CHEATING", "Cheating"], ["HARASSMENT", "Harassment"], ["OTHER", "Something else"]];

export function ReportButton({ target, label = "Report" }: { target: Target; label?: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ category: "SCAM", description: "", url: "" });
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const send = useAction(() => api.post("/reports", { targetUsername: target.username, targetOrganizationId: target.organizationId, targetTournamentId: target.tournamentId, category: f.category, description: f.description.trim(), evidenceUrls: f.url.trim() ? [f.url.trim()] : [], uploadIds: files.map((x) => x.id) }), { success: "Report sent. A moderator will review it.", invalidate: [["reports"]], onSuccess: () => { setOpen(false); setF({ category: "SCAM", description: "", url: "" }); setFiles([]); } });
  if (!user) return <Button asChild variant="ghost" size="sm"><Link to="/login"><Flag className="size-4" aria-hidden /> {label}</Link></Button>;
  if (user.username === target.username) return null;
  function submit() {
    setErr(null);
    if (f.description.trim().length < 20) return setErr("Describe what happened in at least 20 characters.");
    if (!f.url.trim() && files.length === 0) return setErr("Add evidence: a link or a file.");
    send.mutate(undefined);
  }
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Flag className="size-4" aria-hidden /> {label}</Button>
      <Modal open={open} onOpenChange={setOpen} title="Report a problem" description="Reports need evidence and are reviewed by a human moderator. The person you report will not see who reported them. False reports can lead to action against your account.">
        <div className="space-y-4">
          <Field label="What is this about?"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="What happened?" hint="Facts only: what, when, and what you lost or saw."><Textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Evidence link"><Input placeholder="https://…" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <div className="flex flex-wrap items-center gap-2"><FilePicker label="Attach screenshot or PDF" onUploaded={(x) => setFiles((p) => [...p, x].slice(0, 5))} />{files.map((x) => <span key={x.id} className="text-xs text-muted">{x.name}</span>)}</div>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={send.isPending} onClick={submit}>Send report</Button></div>
        </div>
      </Modal>
    </>
  );
}
