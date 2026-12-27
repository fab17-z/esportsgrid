import { useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Skeleton, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { StandingRow, TournamentDetail } from "@/lib/types";
import { formatBDT } from "@/lib/utils";

type Row = { id: string; rank: number; amountBdt: number; status: string; paymentNote: string | null; name: string; mine: boolean };
type Data = { prizePoolBdt: number; canManage: boolean; rows: Row[] };
const LABEL: Record<string, string> = { PLANNED: "planned", MARKED_PAID: "marked paid", CONFIRMED: "receipt confirmed", DISPUTED: "disputed" };

export function PrizesPanel({ tournament: t, standings }: { tournament: TournamentDetail; standings: StandingRow[] }) {
  const q = useGet<Data>(["prizes", t.id], `/tournaments/${t.id}/prizes`);
  const [edit, setEdit] = useState(false);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const inv = [["prizes", t.id]];
  const plan = useAction(() => api.put(`/tournaments/${t.id}/prizes`, { items: Object.entries(amounts).filter(([, v]) => Number(v) > 0).map(([registrationId, v]) => ({ registrationId, amountBdt: Number(v) })) }), { success: "Prize plan saved", invalidate: inv, onSuccess: () => setEdit(false) });
  const act = useAction((v: { id: string; a: string; note?: string }) => api.post(`/prizes/${v.id}/${v.a}`, v.note ? { note: v.note } : {}), { success: "Updated", invalidate: inv });
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError || !q.data) return <ErrorState message="Couldn't load prizes." onRetry={() => q.refetch()} />;
  const d = q.data;
  const canPlan = d.canManage && t.status === "COMPLETED";
  const total = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">EsportsGrid does not send or hold prize money. This is a public record of what the organizer says each team is owed and paid, and teams confirm receipt. If something is wrong, the team can open a dispute.</p>
      <p className="text-sm text-muted">Prize pool: <b className="text-fg">{formatBDT(d.prizePoolBdt)}</b></p>
      {d.rows.length === 0 ? <EmptyState title="No prizes recorded" description={t.status === "COMPLETED" ? "The organizer hasn't recorded prize payouts yet." : "Prizes can be recorded once the tournament is completed."} /> : (
        <div className="space-y-3">{d.rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">#{r.rank} {r.name}</span><div className="flex items-center gap-2"><b>{formatBDT(r.amountBdt)}</b><Badge tone={statusTone(r.status)}>{LABEL[r.status]}</Badge></div></div>
            {r.paymentNote && <p className="mt-1 text-sm text-muted">Payment note: {r.paymentNote}</p>}
            {d.canManage && r.status === "PLANNED" && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row"><Input placeholder="How was it paid? (method and reference)" value={notes[r.id] ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} aria-label="Payment note" /><Button size="sm" loading={act.isPending} disabled={(notes[r.id] ?? "").trim().length < 3} onClick={() => act.mutate({ id: r.id, a: "mark-paid", note: notes[r.id].trim() })}>Mark as paid</Button></div>
            )}
            {r.mine && r.status === "MARKED_PAID" && <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => act.mutate({ id: r.id, a: "confirm" })}>I received it</Button><Button size="sm" variant="danger" onClick={() => act.mutate({ id: r.id, a: "dispute" })}>I didn't receive it</Button></div>}
          </Card>))}
        </div>
      )}
      {canPlan && !edit && <Button variant="secondary" onClick={() => { setAmounts(Object.fromEntries(d.rows.map((r) => [standings.find((s) => s.rank === r.rank)?.registrationId ?? "", String(r.amountBdt)]))); setEdit(true); }}>{d.rows.length ? "Edit unpaid prizes" : "Record prizes"}</Button>}
      {canPlan && edit && (
        <Card className="space-y-3 p-5">
          <h3 className="font-semibold">Prize amounts (BDT)</h3>
          {standings.slice(0, 10).map((s) => <div key={s.registrationId} className="flex items-center gap-3"><span className="w-10 text-sm text-muted">#{s.rank}</span><span className="min-w-0 flex-1 truncate text-sm">{s.displayName}</span><Input className="w-32" type="number" min={0} value={amounts[s.registrationId] ?? ""} onChange={(e) => setAmounts({ ...amounts, [s.registrationId]: e.target.value })} aria-label={`Prize for ${s.displayName}`} /></div>)}
          <p className={`text-sm ${total > d.prizePoolBdt ? "text-danger" : "text-muted"}`}>Total {formatBDT(total)} of {formatBDT(d.prizePoolBdt)}</p>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="flex gap-2"><Button loading={plan.isPending} onClick={() => { setErr(null); if (total > d.prizePoolBdt) return setErr("The total is more than the prize pool."); if (total === 0) return setErr("Enter at least one amount."); plan.mutate(undefined); }}>Save</Button><Button variant="secondary" onClick={() => setEdit(false)}>Cancel</Button></div>
        </Card>
      )}
    </div>
  );
}
