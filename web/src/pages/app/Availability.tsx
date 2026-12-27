import { CalendarDays, Swords, Trophy, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { CalendarEvent, Slot } from "@/lib/network-types";
import { dhakaInputToISO, nowDhakaInput } from "@/lib/utils";

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(iso));
const dayLabel = (key: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "short" }).format(new Date(`${key}T12:00:00+06:00`));
const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const ICON = { MATCH: Swords, TRYOUT: Users, TOURNAMENT: Trophy } as const;

export default function Availability() {
  const q = useGet<{ availability: Slot[]; events: CalendarEvent[] }>(["calendar"], "/calendar");
  const [f, setF] = useState({ status: "AVAILABLE", startsAt: nowDhakaInput(0.1), endsAt: nowDhakaInput(0.3), note: "" });
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Slot | null>(null);
  const add = useAction(() => api.post("/availability", { status: f.status, startsAt: dhakaInputToISO(f.startsAt), endsAt: dhakaInputToISO(f.endsAt), note: f.note || undefined }), { success: "Availability saved", invalidate: [["calendar"]], onSuccess: () => setF({ ...f, note: "" }) });
  const remove = useAction((id: string) => api.del(`/availability/${id}`), { success: "Slot removed", invalidate: [["calendar"]], onSuccess: () => setRemoving(null) });

  const days = useMemo(() => {
    const map = new Map<string, { slots: Slot[]; events: CalendarEvent[] }>();
    const bucket = (k: string) => map.get(k) ?? map.set(k, { slots: [], events: [] }).get(k)!;
    for (const s of q.data?.availability ?? []) bucket(dayKey(s.startsAt)).slots.push(s);
    for (const e of q.data?.events ?? []) bucket(dayKey(e.at)).events.push(e);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [q.data]);

  function submit() {
    setErr(null);
    if (!f.startsAt || !f.endsAt) return setErr("Pick a start and end time.");
    if (new Date(dhakaInputToISO(f.endsAt)) <= new Date(dhakaInputToISO(f.startsAt))) return setErr("The end must be after the start.");
    add.mutate(undefined);
  }
  return (
    <div>
      <PageHeader title="Availability calendar" description="Your availability, matches, tryouts and tournament starts in one timeline (Asia/Dhaka). Organizations posting substitute calls alert players who are available." />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit space-y-4 p-5">
          <h2 className="font-semibold">Add a time window</h2>
          <Field label="Status" htmlFor="av-s"><Select id="av-s" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="AVAILABLE">Available</option><option value="UNAVAILABLE">Unavailable</option></Select></Field>
          <Field label="From" htmlFor="av-f"><Input id="av-f" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label="Until" htmlFor="av-u"><Input id="av-u" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
          <Field label="Note (optional)" htmlFor="av-n"><Input id="av-n" value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="After 8 PM only" /></Field>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <Button className="w-full" loading={add.isPending} onClick={submit}>Save</Button>
        </Card>
        <div>
          {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState message="Couldn't load your calendar." onRetry={() => q.refetch()} /> : days.length === 0 ? (
            <EmptyState icon={<CalendarDays className="size-8" />} title="Nothing scheduled" description="Add availability windows and they'll appear here with your matches and tryouts." />
          ) : (
            <div className="space-y-5">{days.map(([key, d]) => (
              <section key={key}>
                <h2 className="mb-2 text-sm font-semibold text-muted">{dayLabel(key)}</h2>
                <div className="space-y-2">
                  {d.events.map((e) => { const I = ICON[e.type]; return (
                    <Link key={`${e.type}-${e.id}`} to={e.link} className="block rounded-card"><Card className="flex items-center gap-3 p-3 hover:border-line-strong"><I className="size-4 shrink-0 text-primary-hover" aria-hidden /><span className="w-12 text-sm tabular-nums text-muted">{time(e.at)}</span><div className="min-w-0"><p className="truncate text-sm font-medium">{e.title}</p>{e.detail && <p className="truncate text-xs text-muted">{e.detail}</p>}</div></Card></Link>
                  ); })}
                  {d.slots.map((s) => (
                    <Card key={s.id} className="flex items-center justify-between gap-3 p-3">
                      <div className="flex min-w-0 items-center gap-3"><Badge tone={s.status === "AVAILABLE" ? "green" : "red"}>{s.status === "AVAILABLE" ? "Available" : "Unavailable"}</Badge><span className="text-sm tabular-nums text-muted">{time(s.startsAt)} – {dayKey(s.endsAt) !== key ? `${dayKey(s.endsAt).slice(5)} ` : ""}{time(s.endsAt)}</span>{s.note && <span className="truncate text-xs text-faint">{s.note}</span>}</div>
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(s)}>Remove</Button>
                    </Card>
                  ))}
                </div>
              </section>
            ))}</div>
          )}
        </div>
      </div>
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Remove this time window?" description="Organizations will no longer see you as available for it." confirmLabel="Remove" danger loading={remove.isPending} onConfirm={() => removing && remove.mutate(removing.id)} />
    </div>
  );
}
