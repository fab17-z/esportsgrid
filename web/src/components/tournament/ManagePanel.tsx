import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared";
import { AwardsPanel } from "@/components/tournament/AwardsPanel";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { Match, Registration, TournamentDetail } from "@/lib/types";
import { dhakaInputToISO, formatDateTime, nowDhakaInput } from "@/lib/utils";

const NEXT: Record<string, { to: string; label: string; danger?: boolean; hint?: string }[]> = {
  DRAFT: [{ to: "REGISTRATION_OPEN", label: "Publish & open registration" }, { to: "CANCELLED", label: "Cancel", danger: true }],
  REGISTRATION_OPEN: [{ to: "REGISTRATION_CLOSED", label: "Close registration" }, { to: "LIVE", label: "Go live", hint: "Needs at least two approved entries" }, { to: "CANCELLED", label: "Cancel", danger: true }],
  REGISTRATION_CLOSED: [{ to: "REGISTRATION_OPEN", label: "Reopen registration" }, { to: "LIVE", label: "Go live", hint: "Needs at least two approved entries" }, { to: "CANCELLED", label: "Cancel", danger: true }],
  LIVE: [{ to: "COMPLETED", label: "Mark completed" }, { to: "CANCELLED", label: "Cancel", danger: true }],
};

export function ManagePanel({ tournament: t }: { tournament: TournamentDetail }) {
  const regs = useGet<Registration[]>(["tournament", t.id, "registrations"], `/tournaments/${t.id}/registrations`);
  const matches = useGet<Match[]>(["tournament", t.id, "matches"], `/tournaments/${t.id}/matches`);
  const [confirm, setConfirm] = useState<{ to: string; label: string } | null>(null);
  const [matchOpen, setMatchOpen] = useState(false);
  const [rejecting, setRejecting] = useState<Registration | null>(null);
  const [note, setNote] = useState("");
  const inval = [["tournament", t.id], ["tournament", t.slug], ["tournaments"]];

  const setStatus = useAction((status: string) => api.post(`/tournaments/${t.id}/status`, { status }), {
    success: "Status updated",
    invalidate: inval,
    onSuccess: () => setConfirm(null),
  });
  const decide = useAction((v: { rid: string; status: "APPROVED" | "REJECTED"; note?: string }) => api.patch(`/tournaments/${t.id}/registrations/${v.rid}`, { status: v.status, note: v.note || undefined }), {
    success: (_r) => "Decision saved and the roster was notified",
    invalidate: inval,
    onSuccess: () => {
      setRejecting(null);
      setNote("");
    },
  });

  const pending = regs.data?.filter((r) => r.status === "PENDING") ?? [];
  const approved = regs.data?.filter((r) => r.status === "APPROVED") ?? [];
  const others = regs.data?.filter((r) => r.status === "REJECTED" || r.status === "CANCELLED") ?? [];

  const Row = ({ r }: { r: Registration }) => (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{r.displayName} {r.teamTag && <span className="text-xs text-faint">[{r.teamTag}]</span>}</p>
          <ul className="mt-2 space-y-0.5 text-xs text-muted">
            {r.members?.map((m) => (
              <li key={m.userId}>{m.inGameName} · <span className="font-mono">UID {m.inGameUid}</span> · @{m.username}{m.isSubstitute ? " · sub" : ""}{m.isCaptain ? " · captain" : ""}</li>
            ))}
          </ul>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={r.status} />
          {r.status === "PENDING" && <Button size="sm" loading={decide.isPending && decide.variables?.rid === r.id} onClick={() => decide.mutate({ rid: r.id, status: "APPROVED" })}>Approve</Button>}
          {(r.status === "PENDING" || r.status === "APPROVED") && <Button size="sm" variant="danger" onClick={() => setRejecting(r)}>Reject</Button>}
        </div>
      </div>
    </Card>
  );

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-semibold">Lifecycle</h2>
        <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Current status: <StatusBadge status={t.status} /></p>
          <div className="flex flex-wrap gap-2">
            {(NEXT[t.status] ?? []).map((a) => (
              <Button key={a.to} size="sm" variant={a.danger ? "danger" : "secondary"} title={a.hint} onClick={() => setConfirm(a)}>{a.label}</Button>
            ))}
            {!NEXT[t.status] && <span className="text-sm text-faint">This tournament is finished.</span>}
          </div>
        </Card>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Registrations <span className="text-sm font-normal text-muted">({pending.length} pending · {approved.length} approved)</span></h2>
        {regs.isLoading ? <Skeleton className="h-24" /> : !regs.data?.length ? (
          <EmptyState title="No registrations yet" description="Share the tournament link — entries will show up here for review." />
        ) : (
          <div className="space-y-3">
            {[...pending, ...approved, ...others].map((r) => <Row key={r.id} r={r} />)}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Matches</h2>
          {!["COMPLETED", "CANCELLED"].includes(t.status) && <Button size="sm" onClick={() => setMatchOpen(true)}>Schedule match</Button>}
        </div>
        {matches.isLoading ? <Skeleton className="h-20" /> : !matches.data?.length ? (
          <EmptyState title="No matches yet" description="Schedule the first match, add room details, then go live to enter results." />
        ) : (
          <div className="space-y-2">
            {matches.data.map((m) => (
              <Card key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">Match #{m.matchNumber} <span className="text-muted">· {m.stage.toLowerCase()} · {m.mapName}</span></p>
                  <p className="text-sm text-muted">{formatDateTime(m.scheduledAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={m.status === "COMPLETED" ? "green" : "neutral"}>{m.status.toLowerCase()}</Badge>
                  <Button asChild size="sm" variant="secondary"><Link to={`/matches/${m.id}`}>Results & room</Link></Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.label ?? ""}
        description={confirm?.to === "CANCELLED" ? "Cancelling notifies all participants and can't be undone." : confirm?.to === "LIVE" ? "Going live lets you enter and verify results. Approved participants are notified." : "Participants will be notified where relevant."}
        confirmLabel="Confirm"
        danger={confirm?.to === "CANCELLED"}
        loading={setStatus.isPending}
        onConfirm={() => confirm && setStatus.mutate(confirm.to)}
      />

      <Modal open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)} title={`Reject ${rejecting?.displayName ?? ""}?`} description="The roster is notified. Add a short reason so they can fix and re-register.">
        <Field label="Reason (optional)" htmlFor="rej-note"><Textarea id="rej-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button>
          <Button variant="danger" loading={decide.isPending} onClick={() => rejecting && decide.mutate({ rid: rejecting.id, status: "REJECTED", note })}>Reject</Button>
        </div>
      </Modal>

      {matchOpen && <ScheduleMatchModal tournament={t} onClose={() => setMatchOpen(false)} />}
      <AwardsPanel tournament={t} />
    </div>
  );
}

function ScheduleMatchModal({ tournament: t, onClose }: { tournament: TournamentDetail; onClose: () => void }) {
  const [f, setF] = useState({ stage: "GROUP", mapName: "Bermuda", scheduledAt: nowDhakaInput(1), roomId: "", roomPassword: "", notes: "" });
  const [err, setErr] = useState<string | null>(null);
  const create = useAction((body: unknown) => api.post(`/tournaments/${t.id}/matches`, body), {
    success: "Match scheduled and participants notified",
    invalidate: [["tournament", t.id]],
    onSuccess: onClose,
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  function submit() {
    setErr(null);
    if (!f.scheduledAt) return setErr("Pick a date and time.");
    if (f.mapName.trim().length < 2) return setErr("Enter the map name.");
    create.mutate(
      { stage: f.stage, mapName: f.mapName.trim(), scheduledAt: dhakaInputToISO(f.scheduledAt), roomId: f.roomId || null, roomPassword: f.roomPassword || null, notes: f.notes || null },
      { onError: (e) => e instanceof ApiError && toast.dismiss() },
    );
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Schedule a match" description="Time is Asia/Dhaka. Room details are only shown to approved players and you.">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Stage" htmlFor="m-stage"><Select id="m-stage" value={f.stage} onChange={set("stage")}><option value="GROUP">Group</option><option value="QUALIFIER">Qualifier</option><option value="FINAL">Final</option></Select></Field>
          <Field label="Map" htmlFor="m-map"><Input id="m-map" value={f.mapName} onChange={set("mapName")} /></Field>
        </div>
        <Field label="Start time" htmlFor="m-time"><Input id="m-time" type="datetime-local" value={f.scheduledAt} onChange={set("scheduledAt")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Room ID" htmlFor="m-room" hint="Optional now; add later"><Input id="m-room" value={f.roomId} onChange={set("roomId")} maxLength={40} /></Field>
          <Field label="Room password" htmlFor="m-pass"><Input id="m-pass" value={f.roomPassword} onChange={set("roomPassword")} maxLength={40} /></Field>
        </div>
        <Field label="Notes" htmlFor="m-notes"><Textarea id="m-notes" value={f.notes} onChange={set("notes")} maxLength={500} className="min-h-16" /></Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={create.isPending} onClick={submit}>Schedule</Button>
        </div>
      </div>
    </Modal>
  );
}
