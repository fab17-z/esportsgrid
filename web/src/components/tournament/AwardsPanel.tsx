import { useState } from "react";
import { Button, Card, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { TournamentDetail } from "@/lib/types";

/** Organizer tools for issuing verified achievements to this tournament's participants. */
export function AwardsPanel({ tournament: t }: { tournament: TournamentDetail }) {
  const [f, setF] = useState({ username: "", kind: "AWARD", title: "" });
  const issue = useAction(() => api.post(`/tournaments/${t.id}/achievements`, { ...f, username: f.username.trim().replace(/^@/, "") }), { success: "Achievement issued", onSuccess: () => setF({ ...f, username: "", title: "" }) });
  const auto = useAction(() => api.post<{ issued: number }>(`/tournaments/${t.id}/achievements/auto-issue`), { success: (r) => ((r as { data: { issued: number } }).data.issued ? `Issued ${(r as { data: { issued: number } }).data.issued} placement achievements` : "Placements were already issued") });
  return (
    <section>
      <h2 className="mb-3 font-semibold">Achievements</h2>
      <Card className="space-y-4 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">Award verified 1st–3rd place achievements to every rostered player once the tournament is completed.</p>
          <Button size="sm" variant="secondary" disabled={t.status !== "COMPLETED"} loading={auto.isPending} onClick={() => auto.mutate(undefined)} title={t.status !== "COMPLETED" ? "Complete the tournament first" : undefined}>Issue top-3 placements</Button>
        </div>
        <form className="grid gap-3 sm:grid-cols-[1fr_9rem_1.4fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (f.username && f.title.trim().length >= 3) issue.mutate(undefined); }}>
          <Field label="Player username" htmlFor="aw-u"><Input id="aw-u" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="username" /></Field>
          <Field label="Type" htmlFor="aw-k"><Select id="aw-k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="AWARD">Award</option><option value="CERTIFICATE">Certificate</option><option value="RECOGNITION">Recognition</option></Select></Field>
          <Field label="Title" htmlFor="aw-t"><Input id="aw-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Most valuable player" maxLength={120} /></Field>
          <Button type="submit" loading={issue.isPending}>Issue</Button>
        </form>
      </Card>
    </section>
  );
}
