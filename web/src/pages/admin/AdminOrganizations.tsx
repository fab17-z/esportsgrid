import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";

type Org = { id: string; slug: string; name: string; description: string | null; website: string | null; verificationStatus: string; verificationNote: string | null; ownerUsername: string; createdAt: string };

export default function AdminOrganizations() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const q = useGet<Org[]>(["admin", "orgs", status], `/admin/organizations${qs({ status })}`);
  const [rejecting, setRejecting] = useState<Org | null>(null);
  const [note, setNote] = useState("");

  const decide = useAction((v: { id: string; approve: boolean; note?: string }) => api.post(`/admin/organizations/${v.id}/verify`, { approve: v.approve, note: v.note || undefined }), {
    success: "Decision recorded and the owner was notified",
    invalidate: [["admin"], ["orgs"]],
    onSuccess: () => { setRejecting(null); setNote(""); },
  });

  return (
    <div>
      <PageHeader title="Organization verification" description="Review who is behind each organization. Verified badges appear on public pages and tournaments."
        actions={<Select aria-label="Status filter" value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}><option value="">All</option><option value="PENDING">Pending</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option><option value="UNVERIFIED">Unverified</option></Select>} />
      {q.isLoading ? <Skeleton className="h-48" /> : q.isError ? <ErrorState message="Couldn't load organizations." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="Nothing to review" description="No organizations match this filter." /> : (
        <div className="space-y-3">
          {q.data!.map((o) => (
            <Card key={o.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold">{o.name} <Badge tone={statusTone(o.verificationStatus)} className="ml-1">{o.verificationStatus.toLowerCase()}</Badge></h2>
                  <p className="text-xs text-muted">Owner @{o.ownerUsername} · created {formatDate(o.createdAt)}{o.website ? ` · ${o.website}` : ""}</p>
                  {o.description && <p className="mt-2 text-sm text-muted">{o.description}</p>}
                  {o.verificationNote && <p className="mt-2 rounded-md border border-line bg-surface p-2 text-sm"><span className="text-xs text-faint">Applicant note: </span>{o.verificationNote}</p>}
                </div>
                <div className="flex gap-2">
                  {o.verificationStatus !== "VERIFIED" && <Button size="sm" loading={decide.isPending && decide.variables?.id === o.id && decide.variables.approve} onClick={() => decide.mutate({ id: o.id, approve: true })}>Verify</Button>}
                  {o.verificationStatus !== "REJECTED" && <Button size="sm" variant="danger" onClick={() => setRejecting(o)}>{o.verificationStatus === "VERIFIED" ? "Revoke" : "Reject"}</Button>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)} title={`Reject ${rejecting?.name}?`} description="The owner sees your note. Explain what's missing.">
        <Field label="Note" htmlFor="rej"><Textarea id="rej" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button><Button variant="danger" disabled={!note.trim()} loading={decide.isPending} onClick={() => rejecting && decide.mutate({ id: rejecting.id, approve: false, note: note.trim() })}>Reject</Button></div>
      </Modal>
    </div>
  );
}
