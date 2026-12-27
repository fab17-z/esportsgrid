import { Clock, MapPin } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Modal, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import { POST_KIND, type Applicant, type Post, type Recommendation } from "@/lib/network-types";
import { formatDateTime } from "@/lib/utils";
import { kindTone } from "./Recruitment";

export default function RecruitmentDetail() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const q = useGet<Post>(["recruitment", "post", id, user?.id], `/recruitment/${id}`);
  const [applying, setApplying] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const withdraw = useAction(() => api.post(`/recruitment/${id}/withdraw`), { success: "Application withdrawn", invalidate: [["recruitment"]], onSuccess: () => setWithdrawing(false) });
  if (q.isLoading) return <div className="mx-auto max-w-3xl space-y-4 px-4 py-10"><Skeleton className="h-40" /><Skeleton className="h-32" /></div>;
  if (q.isError || !q.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="This post doesn't exist." /></div>;
  const p = q.data;
  const app = p.myApplication && p.myApplication.status !== "WITHDRAWN" ? p.myApplication : null;
  const expired = !!p.eventAt && new Date(p.eventAt) <= new Date();
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-2"><Badge tone={kindTone(p.kind)}>{POST_KIND[p.kind]}</Badge>{p.roleWanted && <Badge>{p.roleWanted}</Badge>}<Badge tone={p.status === "OPEN" && !expired ? "green" : "neutral"}>{p.status === "OPEN" && !expired ? "Open" : "Closed"}</Badge></div>
        <h1 className="mt-3 text-4xl font-extrabold">{p.title}</h1>
        <p className="mt-1 text-sm text-muted">
          {p.organizationSlug ? <Link className="hover:underline" to={`/organizations/${p.organizationSlug}`}>{p.organizationName}</Link> : null}
          {p.organizationName && p.teamName ? " · " : ""}{p.teamId ? <Link className="hover:underline" to={`/teams/${p.teamId}`}>{p.teamName}</Link> : null}
        </p>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {p.eventAt && <span className="inline-flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{formatDateTime(p.eventAt)}</span>}
          {p.location && <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{p.location}</span>}
          <span>{p.slots} slot{p.slots === 1 ? "" : "s"}</span>
        </div>
        {p.description && <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-muted">{p.description}</p>}
        {(p.requirements || p.minTournaments > 0) && (
          <div className="mt-5"><h2 className="text-sm font-semibold">Requirements</h2><p className="mt-1 whitespace-pre-line text-sm text-muted">{p.requirements}{p.minTournaments > 0 ? `\nAt least ${p.minTournaments} verified tournament${p.minTournaments === 1 ? "" : "s"}.` : ""}</p></div>
        )}
        <div className="mt-6">
          {!user ? <Button asChild><Link to="/login" state={{ from: `/recruitment/${p.id}` }}>Log in to apply</Link></Button>
            : p.canManage ? <p className="text-sm text-muted">You manage this post.</p>
            : app ? <div className="flex items-center gap-3"><Badge tone={statusTone(app.status)}>Your application: {app.status.toLowerCase()}</Badge>{["APPLIED", "SHORTLISTED"].includes(app.status) && <Button size="sm" variant="ghost" onClick={() => setWithdrawing(true)}>Withdraw</Button>}</div>
            : p.status === "OPEN" && !expired ? <Button onClick={() => setApplying(true)}>Apply</Button> : <p className="text-sm text-muted">Applications are closed.</p>}
        </div>
      </Card>
      {p.canManage && <ManagePost post={p} />}
      <ApplyModal open={applying} onOpenChange={setApplying} postId={p.id} />
      <ConfirmDialog open={withdrawing} onOpenChange={setWithdrawing} title="Withdraw your application?" description="You can apply again later while the post is open." confirmLabel="Withdraw" danger loading={withdraw.isPending} onConfirm={() => withdraw.mutate(undefined)} />
    </div>
  );
}

function ApplyModal({ open, onOpenChange, postId }: { open: boolean; onOpenChange: (o: boolean) => void; postId: string }) {
  const [message, setMessage] = useState("");
  const apply = useAction(() => api.post(`/recruitment/${postId}/apply`, { message: message || undefined }), { success: "Application sent", invalidate: [["recruitment"]], onSuccess: () => { onOpenChange(false); setMessage(""); } });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Apply" description="Your public profile, verified stats and Trust Passport are visible to the team.">
      <div className="space-y-4">
        <Field label="Message (optional)" htmlFor="ap-msg"><Textarea id="ap-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} placeholder="Your role, experience and availability" /></Field>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button loading={apply.isPending} onClick={() => apply.mutate(undefined)}>Send application</Button></div>
      </div>
    </Modal>
  );
}

function ManagePost({ post }: { post: Post }) {
  const apps = useGet<Applicant[]>(["recruitment", "applicants", post.id], `/recruitment/${post.id}/applications`);
  const recs = useGet<Recommendation[]>(["recruitment", "recs", post.id], `/recruitment/${post.id}/recommendations`);
  const decide = useAction((v: { id: string; status: string }) => api.patch(`/recruitment/applications/${v.id}`, { status: v.status }), { success: "Decision sent to the applicant", invalidate: [["recruitment"]] });
  const close = useAction((status: string) => api.patch(`/recruitment/${post.id}`, { status }), { success: "Post updated", invalidate: [["recruitment"]] });
  return (
    <div className="mt-6 space-y-6">
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Applicants</h2>
          <Button size="sm" variant="secondary" loading={close.isPending} onClick={() => close.mutate(post.status === "OPEN" ? "CLOSED" : "OPEN")}>{post.status === "OPEN" ? "Close post" : "Reopen post"}</Button></div>
        {apps.isLoading ? <Skeleton className="h-24" /> : !apps.data?.length ? <EmptyState title="No applicants yet" /> : (
          <div className="space-y-3">{apps.data.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><Link to={`/players/${a.username}`} className="font-medium hover:underline">{a.displayName}</Link> <span className="text-sm text-muted">@{a.username}</span> {a.verified && <Badge tone="green">Verified</Badge>} {a.preferredRole && <Badge tone="blue">{a.preferredRole}</Badge>}</div>
                <Badge tone={statusTone(a.status)}>{a.status.toLowerCase()}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">{a.stats.tournaments} tournaments · {a.stats.matches} matches · {a.stats.kills} kills · {a.stats.booyahs} booyahs (verified)</p>
              {a.message && <p className="mt-2 text-sm text-muted">{a.message}</p>}
              <div className="mt-3 flex gap-2">
                {a.status === "APPLIED" && <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, status: "SHORTLISTED" })}>Shortlist</Button>}
                {a.status !== "SELECTED" && <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, status: "SELECTED" })}>{post.teamId ? "Select & invite" : "Select"}</Button>}
                {a.status !== "REJECTED" && a.status !== "SELECTED" && <Button size="sm" variant="danger" disabled={decide.isPending} onClick={() => decide.mutate({ id: a.id, status: "REJECTED" })}>Reject</Button>}
              </div>
            </Card>
          ))}</div>
        )}
      </section>
      <section>
        <h2 className="mb-1 font-semibold">Recommended players</h2>
        <p className="mb-3 text-sm text-muted">Ranked from verified data among public profiles marked “looking for team”. Every point is explained.</p>
        {recs.isLoading ? <Skeleton className="h-24" /> : !recs.data?.length ? <p className="text-sm text-faint">No matching players are looking for a team right now.</p> : (
          <div className="space-y-3">{recs.data.map((r) => (
            <Card key={r.userId} className="p-4">
              <div className="flex items-center justify-between gap-2"><Link to={`/players/${r.username}`} className="font-medium hover:underline">{r.displayName} <span className="text-sm font-normal text-muted">@{r.username}</span></Link><Badge tone="blue">{r.score}/100</Badge></div>
              <p className="mt-1 text-xs text-muted">{r.reasons.length ? r.reasons.join(" · ") : "No verified data yet"}</p>
            </Card>
          ))}</div>
        )}
      </section>
    </div>
  );
}
