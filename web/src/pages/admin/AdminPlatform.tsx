import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, Stat, Tabs, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import { formatBDT, formatDateTime } from "@/lib/utils";

type Finance = { note: string; prizes: { status: string; n: number; total: number }[]; marketplace: { completed: number; volume: number }; completedTournaments: { pool: number; fees: number }; attention: { id: string; title: string; amountBdt: number; status: string }[] };
type Settings = { announcement: string | null; signupsEnabled: boolean; supportEmail: string | null };
type Msg = { id: string; name: string; email: string; subject: string; message: string; status: string; createdAt: string };

export default function AdminPlatform() {
  const { can } = useAuth();
  const tabs = [...(can("admin:finance") ? [{ id: "finance", label: "Finance records" }] : []), ...(can("admin:settings") ? [{ id: "settings", label: "Settings" }] : []), { id: "messages", label: "Contact messages" }];
  const [tab, setTab] = useState(tabs[0].id);
  return (
    <div>
      <PageHeader title="Platform" description="Records, site settings and incoming messages." />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-6">{tab === "finance" && <FinanceTab />}{tab === "settings" && <SettingsTab />}{tab === "messages" && <MessagesTab />}</div>
    </div>
  );
}

function FinanceTab() {
  const q = useGet<Finance>(["admin", "finance"], "/admin/finance/summary");
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.isError || !q.data) return <ErrorState message="Couldn't load finance records." onRetry={() => q.refetch()} />;
  const d = q.data;
  const by = (s: string) => d.prizes.find((p) => p.status === s);
  return (
    <div className="space-y-6">
      <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">{d.note}</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Prizes planned" value={formatBDT(by("PLANNED")?.total ?? 0)} hint={`${by("PLANNED")?.n ?? 0} entries`} />
        <Stat label="Marked paid" value={formatBDT(by("MARKED_PAID")?.total ?? 0)} hint={`${by("MARKED_PAID")?.n ?? 0} awaiting confirmation`} />
        <Stat label="Receipt confirmed" value={formatBDT(by("CONFIRMED")?.total ?? 0)} hint={`${by("CONFIRMED")?.n ?? 0} entries`} />
        <Stat label="Disputed" value={formatBDT(by("DISPUTED")?.total ?? 0)} hint={`${by("DISPUTED")?.n ?? 0} entries`} />
        <Stat label="Completed tournaments' pools" value={formatBDT(d.completedTournaments.pool)} />
        <Stat label="Marketplace completed" value={d.marketplace.completed} hint={`${formatBDT(d.marketplace.volume)} reported`} />
      </div>
      <h2 className="font-semibold">Needs attention</h2>
      {d.attention.length === 0 ? <p className="text-sm text-faint">Nothing disputed or overdue.</p> : <div className="space-y-2">{d.attention.map((a) => <Card key={a.id} className="flex items-center justify-between p-3 text-sm"><span>{a.title}</span><span className="flex items-center gap-2">{formatBDT(a.amountBdt)}<Badge tone={statusTone(a.status)}>{a.status.toLowerCase()}</Badge></span></Card>)}</div>}
    </div>
  );
}

function SettingsTab() {
  const q = useGet<Settings>(["admin", "settings"], "/admin/settings");
  const [f, setF] = useState<Settings | null>(null);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const save = useAction((v: Settings) => api.put("/admin/settings", v), { success: "Settings saved", invalidate: [["admin", "settings"], ["settings"]] });
  if (q.isLoading || !f) return <Skeleton className="h-40" />;
  if (q.isError) return <ErrorState message="Couldn't load settings." onRetry={() => q.refetch()} />;
  return (
    <Card className="max-w-xl space-y-4 p-5">
      <Field label="Site announcement" hint="Shown as a banner on every page. Leave empty for none."><Input value={f.announcement ?? ""} maxLength={240} onChange={(e) => setF({ ...f, announcement: e.target.value })} /></Field>
      <Field label="Support email"><Input type="email" value={f.supportEmail ?? ""} onChange={(e) => setF({ ...f, supportEmail: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.signupsEnabled} onChange={(e) => setF({ ...f, signupsEnabled: e.target.checked })} /> Allow new sign-ups</label>
      <Button loading={save.isPending} onClick={() => save.mutate({ announcement: f.announcement?.trim() || null, supportEmail: f.supportEmail?.trim() || null, signupsEnabled: f.signupsEnabled })}>Save settings</Button>
    </Card>
  );
}

function MessagesTab() {
  const q = useGet<Msg[]>(["admin", "messages"], "/admin/contact-messages");
  const set = useAction((v: { id: string; status: string }) => api.patch(`/admin/contact-messages/${v.id}`, { status: v.status }), { invalidate: [["admin", "messages"]] });
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (q.isError) return <ErrorState message="Couldn't load messages." onRetry={() => q.refetch()} />;
  if (!q.data!.length) return <EmptyState title="No messages" description="Messages sent from the contact page appear here." />;
  return (
    <div className="space-y-3">{q.data!.map((m) => (
      <Card key={m.id} className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{m.subject}</p><Badge tone={statusTone(m.status)}>{m.status.toLowerCase()}</Badge></div>
        <p className="text-xs text-faint">{m.name} · <a className="text-primary-hover hover:underline" href={`mailto:${m.email}`}>{m.email}</a> · {formatDateTime(m.createdAt)}</p>
        <p className="whitespace-pre-wrap text-sm text-muted">{m.message}</p>
        <div className="flex gap-2">{m.status !== "READ" && m.status !== "RESOLVED" && <Button size="sm" variant="secondary" onClick={() => set.mutate({ id: m.id, status: "READ" })}>Mark read</Button>}{m.status !== "RESOLVED" && <Button size="sm" onClick={() => set.mutate({ id: m.id, status: "RESOLVED" })}>Resolve</Button>}</div>
      </Card>))}
    </div>
  );
}
