import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import { dhakaInputToISO, formatDateTime, nowDhakaInput } from "@/lib/utils";
import { POST_KIND, ROLES, type MyApplication, type Post } from "@/lib/network-types";
import type { TeamListItem } from "@/lib/types";
import { kindTone } from "../public/Recruitment";

type OrgItem = { id: string; name: string };

export default function Tryouts() {
  const [tab, setTab] = useState("applications");
  const [open, setOpen] = useState(false);
  const apps = useGet<MyApplication[]>(["recruitment", "mine", "applications"], "/recruitment/mine/applications");
  const posts = useGet<Post[]>(["recruitment", "mine", "posts"], "/recruitment/mine/posts");
  return (
    <div>
      <PageHeader title="Tryouts & recruitment" description="Track your applications, and publish tryouts or substitute calls for your team or organization." actions={<><Button asChild variant="secondary"><Link to="/recruitment">Browse posts</Link></Button><Button onClick={() => setOpen(true)}>Publish a post</Button></>} />
      <Tabs tabs={[{ id: "applications", label: "My applications" }, { id: "posts", label: "My posts" }]} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === "applications" && (apps.isLoading ? <Skeleton className="h-32" /> : apps.isError ? <ErrorState message="Couldn't load applications." onRetry={() => apps.refetch()} /> : !apps.data!.length ? (
          <EmptyState title="No applications yet" description="Find open tryouts and recruitment posts, then apply with your verified profile." action={<Button asChild><Link to="/recruitment">Browse recruitment</Link></Button>} />
        ) : (
          <div className="space-y-3">{apps.data!.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/recruitment/${a.postId}`} className="font-medium hover:underline">{a.title}</Link><Badge tone={statusTone(a.status)}>{a.status.toLowerCase()}</Badge></div>
              <p className="text-sm text-muted">{a.publisher}{a.eventAt ? ` · ${formatDateTime(a.eventAt)}` : ""}{a.location ? ` · ${a.location}` : ""}</p>
              {a.decisionNote && <p className="mt-1 text-sm text-muted">Note: {a.decisionNote}</p>}
            </Card>
          ))}</div>
        ))}
        {tab === "posts" && (posts.isLoading ? <Skeleton className="h-32" /> : posts.isError ? <ErrorState message="Couldn't load your posts." onRetry={() => posts.refetch()} /> : !posts.data!.length ? (
          <EmptyState title="You haven't published anything" description="Team captains and organization managers can publish recruitment, tryouts and substitute calls." action={<Button onClick={() => setOpen(true)}>Publish a post</Button>} />
        ) : (
          <div className="space-y-3">{posts.data!.map((p) => (
            <Link key={p.id} to={`/recruitment/${p.id}`} className="block rounded-card"><Card className="p-4 hover:border-line-strong">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{p.title}</span><div className="flex gap-2"><Badge tone={kindTone(p.kind)}>{POST_KIND[p.kind]}</Badge><Badge tone={p.status === "OPEN" ? "green" : "neutral"}>{p.status.toLowerCase()}</Badge></div></div>
              <p className="text-sm text-muted">{p.applicants ?? 0} applicant{p.applicants === 1 ? "" : "s"}{p.eventAt ? ` · ${formatDateTime(p.eventAt)}` : ""}</p>
            </Card></Link>
          ))}</div>
        ))}
      </div>
      {open && <PublishModal onClose={() => setOpen(false)} />}
    </div>
  );
}

function PublishModal({ onClose }: { onClose: () => void }) {
  const teams = useGet<TeamListItem[]>(["teams", "mine"], "/teams/mine");
  const orgs = useGet<OrgItem[]>(["orgs", "mine"], "/organizations?mine=true");
  const captained = (teams.data ?? []).filter((t) => t.myRole === "CAPTAIN");
  const [f, setF] = useState({ kind: "RECRUITMENT", owner: "", title: "", description: "", roleWanted: "", requirements: "", minTournaments: "0", eventAt: nowDhakaInput(2), location: "", slots: "1" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const needsDate = f.kind !== "RECRUITMENT";
  const create = useAction(
    () => {
      const [type, id] = f.owner.split(":");
      return api.post("/recruitment", {
        kind: f.kind, title: f.title.trim(), description: f.description || undefined, roleWanted: f.roleWanted || undefined, requirements: f.requirements || undefined,
        minTournaments: Number(f.minTournaments) || 0, slots: Number(f.slots) || 1, location: f.location || undefined,
        eventAt: needsDate ? dhakaInputToISO(f.eventAt) : undefined, teamId: type === "team" ? id : undefined, organizationId: type === "org" ? id : undefined,
      });
    },
    { success: "Post published", invalidate: [["recruitment"]], onSuccess: onClose },
  );
  function submit() {
    setErr(null);
    if (!f.owner) return setErr("Choose a team or organization to publish for.");
    if (f.title.trim().length < 5) return setErr("The title needs at least 5 characters.");
    if (needsDate && !f.eventAt) return setErr("Pick a date and time.");
    create.mutate(undefined);
  }
  const noOwners = !teams.isLoading && !orgs.isLoading && captained.length === 0 && !orgs.data?.length;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Publish a post" description="Time is Asia/Dhaka. Followers of your organization are notified." wide>
      {noOwners ? <p className="text-sm text-muted">You need to captain a team or own an organization before you can publish. <Link to="/teams" className="text-primary-hover hover:underline">Create a team</Link>.</p> : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" htmlFor="pk"><Select id="pk" value={f.kind} onChange={set("kind")}>{Object.entries(POST_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Publish for" htmlFor="po"><Select id="po" value={f.owner} onChange={set("owner")}><option value="">Select…</option>{captained.map((t) => <option key={t.id} value={`team:${t.id}`}>Team: {t.name}</option>)}{(orgs.data ?? []).map((o) => <option key={o.id} value={`org:${o.id}`}>Organization: {o.name}</option>)}</Select></Field>
          </div>
          <Field label="Title" htmlFor="pt"><Input id="pt" value={f.title} onChange={set("title")} maxLength={120} placeholder="Rusher wanted for a Rajshahi squad" /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Role wanted" htmlFor="pr"><Select id="pr" value={f.roleWanted} onChange={set("roleWanted")}><option value="">Any</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="Slots" htmlFor="ps"><Input id="ps" type="number" min={1} max={20} value={f.slots} onChange={set("slots")} /></Field>
            <Field label="Min. verified tournaments" htmlFor="pm"><Input id="pm" type="number" min={0} max={100} value={f.minTournaments} onChange={set("minTournaments")} /></Field>
          </div>
          {needsDate && <div className="grid gap-4 sm:grid-cols-2"><Field label={f.kind === "TRYOUT" ? "Tryout time" : "Needed at"} htmlFor="pe"><Input id="pe" type="datetime-local" value={f.eventAt} onChange={set("eventAt")} /></Field><Field label="Location" htmlFor="pl"><Input id="pl" value={f.location} onChange={set("location")} placeholder="Online (Discord) or venue" maxLength={120} /></Field></div>}
          <Field label="Description" htmlFor="pd"><Textarea id="pd" value={f.description} onChange={set("description")} maxLength={2000} /></Field>
          <Field label="Requirements" htmlFor="pq"><Textarea id="pq" className="min-h-16" value={f.requirements} onChange={set("requirements")} maxLength={1000} /></Field>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={create.isPending} onClick={submit}>Publish</Button></div>
        </div>
      )}
    </Modal>
  );
}
