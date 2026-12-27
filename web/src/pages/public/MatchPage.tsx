import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Badge, Button, Card, EmptyState, ErrorState, Input, Skeleton, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { Match, MatchResultRow, Registration } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

type MatchDetail = Match & { tournament: { id: string; slug: string; title: string; status: string }; results: MatchResultRow[]; canManage: boolean };

export default function MatchPage() {
  const { id = "" } = useParams();
  const m = useGet<MatchDetail>(["match", id], `/matches/${id}`);
  const d = m.data;
  const regs = useGet<Registration[]>(["tournament", d?.tournament.id, "registrations"], `/tournaments/${d?.tournament.id}/registrations`, { enabled: !!d?.canManage });

  if (m.isLoading) return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-48" /></div>;
  if (m.isError || !d) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="Match not found." onRetry={() => m.refetch()} /></div>;

  const hasSubmitted = d.results.some((r) => r.status === "SUBMITTED");

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link to={`/tournaments/${d.tournament.slug}`} className="text-sm text-primary-hover hover:underline">← {d.tournament.title}</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-5xl font-extrabold">Match #{d.matchNumber}</h1>
        <Badge tone={d.status === "COMPLETED" ? "green" : d.status === "LIVE" ? "red" : "neutral"}>{d.status.toLowerCase()}</Badge>
        <Badge>{d.stage.toLowerCase()}</Badge>
      </div>
      <p className="mt-1 text-muted">{d.mapName} · {formatDateTime(d.scheduledAt)}</p>

      <Card className="mt-6 p-5">
        <h2 className="font-semibold">Room</h2>
        {d.room ? (
          <div className="mt-2 flex flex-wrap gap-6 font-mono text-sm">
            <p><span className="text-xs text-faint">ID </span>{d.room.roomId ?? "To be announced"}</p>
            <p><span className="text-xs text-faint">Password </span>{d.room.roomPassword ?? "To be announced"}</p>
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-2 text-sm text-muted"><Lock className="size-4" aria-hidden />Room details are shared only with approved participants and the organizer.</p>
        )}
        {d.notes && <p className="mt-3 text-sm text-muted">{d.notes}</p>}
      </Card>

      <h2 className="mb-3 mt-8 font-semibold">Results</h2>
      {d.results.length === 0 ? (
        <EmptyState title="No verified results yet" description="Results are published after the organizer verifies them." />
      ) : (
        <Table>
          <thead><tr><Th>#</Th><Th>Team / player</Th><Th className="text-right">Kills</Th><Th className="text-right">Placement pts</Th><Th className="text-right">Kill pts</Th><Th className="text-right">Total</Th>{d.canManage && <Th>Status</Th>}</tr></thead>
          <tbody>
            {d.results.map((r) => (
              <tr key={r.registrationId}>
                <Td className="font-semibold tabular-nums">{r.placement}{r.isBooyah && <span title="Booyah"> 🏆</span>}</Td>
                <Td className="font-medium">{r.displayName}</Td>
                <Td className="text-right tabular-nums">{r.kills}</Td>
                <Td className="text-right tabular-nums text-muted">{r.placementPoints + r.bonusPoints}</Td>
                <Td className="text-right tabular-nums text-muted">{r.killPoints}</Td>
                <Td className="text-right font-semibold tabular-nums">{r.totalPoints}</Td>
                {d.canManage && <Td><Badge tone={r.status === "VERIFIED" ? "green" : "amber"}>{r.status.toLowerCase()}</Badge></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {d.canManage && <ResultsEditor match={d} regs={(regs.data ?? []).filter((r) => r.status === "APPROVED")} hasSubmitted={hasSubmitted} />}
    </div>
  );
}

function ResultsEditor({ match: d, regs, hasSubmitted }: { match: MatchDetail; regs: Registration[]; hasSubmitted: boolean }) {
  const [vals, setVals] = useState<Record<string, { placement: string; kills: string }>>({});
  const live = d.tournament.status === "LIVE";

  useEffect(() => {
    const init: Record<string, { placement: string; kills: string }> = {};
    for (const r of regs) {
      const ex = d.results.find((x) => x.registrationId === r.id);
      init[r.id] = { placement: ex ? String(ex.placement) : "", kills: ex ? String(ex.kills) : "0" };
    }
    setVals(init);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regs.length, d.results.length, d.results.map((r) => `${r.registrationId}:${r.placement}:${r.kills}`).join(",")]);

  const inval = [["match", d.id], ["tournament", d.tournament.id], ["tournament", d.tournament.slug]];
  const save = useAction((results: unknown) => api.put(`/matches/${d.id}/results`, { results }), { success: "Results saved — verify them to publish", invalidate: inval });
  const verify = useAction(() => api.post(`/matches/${d.id}/results/verify`), { success: "Results verified and standings updated", invalidate: [...inval, ["tournaments"]] });

  function onSave() {
    const filled = regs.filter((r) => vals[r.id]?.placement !== "");
    if (filled.length === 0) return toast.error("Enter at least one placement.");
    const results = filled.map((r) => ({ registrationId: r.id, placement: Number(vals[r.id].placement), kills: Number(vals[r.id].kills || 0) }));
    const places = results.map((r) => r.placement);
    if (results.some((r) => !Number.isInteger(r.placement) || r.placement < 1 || !Number.isInteger(r.kills) || r.kills < 0)) return toast.error("Placements must be 1 or higher and kills 0 or higher.");
    if (new Set(places).size !== places.length) return toast.error("Two teams can't share the same placement.");
    save.mutate(results);
  }

  return (
    <section className="mt-10">
      <h2 className="mb-1 font-semibold">Enter results</h2>
      <p className="mb-4 text-sm text-muted">Only you can see unverified results. Points use the tournament's scoring rules. Editing a verified result sends it back for re-verification and is recorded in the audit log.</p>
      {!live ? (
        <EmptyState title="Tournament isn't live" description="Move the tournament to Live in the Manage tab before entering results." />
      ) : regs.length === 0 ? (
        <Skeleton className="h-24" />
      ) : (
        <>
          <Table>
            <thead><tr><Th>Team / player</Th><Th>Placement</Th><Th>Kills</Th></tr></thead>
            <tbody>
              {regs.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">{r.displayName}</Td>
                  <Td><Input aria-label={`Placement for ${r.displayName}`} className="h-9 w-24" type="number" min={1} value={vals[r.id]?.placement ?? ""} onChange={(e) => setVals((v) => ({ ...v, [r.id]: { ...v[r.id], placement: e.target.value } }))} /></Td>
                  <Td><Input aria-label={`Kills for ${r.displayName}`} className="h-9 w-24" type="number" min={0} value={vals[r.id]?.kills ?? "0"} onChange={(e) => setVals((v) => ({ ...v, [r.id]: { ...v[r.id], kills: e.target.value } }))} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" loading={save.isPending} onClick={onSave}>Save results</Button>
            <Button loading={verify.isPending} disabled={!hasSubmitted} onClick={() => verify.mutate(undefined as never)}>Verify & publish</Button>
          </div>
        </>
      )}
    </section>
  );
}
