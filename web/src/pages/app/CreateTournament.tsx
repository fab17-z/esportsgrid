import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { OrgListItem, ScoringConfig } from "@/lib/types";
import { dhakaInputToISO, nowDhakaInput } from "@/lib/utils";

const DEFAULT_PLACEMENT = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];
const TIEBREAKERS = [
  { id: "booyahs", label: "Most Booyahs" },
  { id: "kills", label: "Most kills" },
  { id: "bestPlacement", label: "Best placement" },
  { id: "lastMatchPoints", label: "Last match points" },
] as const;

export default function CreateTournament() {
  const navigate = useNavigate();
  const orgs = useGet<OrgListItem[]>(["orgs", "mine"], "/organizations?mine=true");
  const [f, setF] = useState({ title: "", description: "", format: "SQUAD", maxParticipants: "12", entryFeeBdt: "0", prizePoolBdt: "0", prizeDescription: "", entryRequirements: "", rules: "", organizationId: "", registrationDeadline: nowDhakaInput(2), startsAt: nowDhakaInput(3) });
  const [placement, setPlacement] = useState<string[]>(DEFAULT_PLACEMENT.map(String));
  const [kill, setKill] = useState("1");
  const [booyah, setBooyah] = useState("0");
  const [ties, setTies] = useState<string[]>(["booyahs", "kills", "bestPlacement", "lastMatchPoints"]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const create = useAction((body: unknown) => api.post<{ slug: string }>("/tournaments", body), {
    success: "Tournament created as a draft",
    invalidate: [["tournaments"]],
    onSuccess: (r) => navigate(`/tournaments/${r.data.slug}`),
  });

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (f.title.trim().length < 5) err.title = "At least 5 characters";
    const max = Number(f.maxParticipants);
    if (!Number.isInteger(max) || max < 2 || max > 500) err.maxParticipants = "Between 2 and 500";
    if (!f.registrationDeadline) err.registrationDeadline = "Required";
    if (!f.startsAt) err.startsAt = "Required";
    if (f.registrationDeadline && f.startsAt && f.registrationDeadline > f.startsAt) err.registrationDeadline = "Registration must close before the start";
    if (placement.some((p) => p === "" || !Number.isInteger(+p) || +p < 0)) err.scoring = "Placement points must be whole numbers, 0 or more";
    if (!Number.isInteger(+kill) || +kill < 0) err.scoring = "Kill points must be a whole number, 0 or more";
    if (!Number.isInteger(+booyah) || +booyah < 0) err.scoring = "Booyah bonus must be a whole number, 0 or more";
    setErrors(err);
    if (Object.keys(err).length) return toast.error("Please fix the highlighted fields.");

    const scoring: ScoringConfig = {
      placementPoints: Object.fromEntries(placement.map((p, i) => [String(i + 1), Number(p)])),
      killPoints: Number(kill),
      booyahBonus: Number(booyah),
      tieBreakers: ties as ScoringConfig["tieBreakers"],
    };
    create.mutate(
      {
        title: f.title.trim(), description: f.description || null, format: f.format, maxParticipants: max,
        entryFeeBdt: Number(f.entryFeeBdt) || 0, prizePoolBdt: Number(f.prizePoolBdt) || 0,
        prizeDescription: f.prizeDescription || null, entryRequirements: f.entryRequirements || null, rules: f.rules || null,
        organizationId: f.organizationId || null,
        registrationDeadline: dhakaInputToISO(f.registrationDeadline), startsAt: dhakaInputToISO(f.startsAt),
        scoring,
      },
      {
        onError: (e) => {
          if (e instanceof ApiError && e.details) setErrors(Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k, v[0]])));
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="max-w-3xl space-y-6" noValidate>
      <PageHeader title="New tournament" description="It's saved as a draft — nothing is public until you open registration." />

      <Card className="space-y-4 p-6">
        <h2 className="font-semibold">Basics</h2>
        <Field label="Title" error={errors.title} htmlFor="t-title"><Input id="t-title" invalid={!!errors.title} value={f.title} onChange={set("title")} maxLength={120} placeholder="Rajshahi Open — Season 1" /></Field>
        <Field label="Description" htmlFor="t-desc"><Textarea id="t-desc" value={f.description} onChange={set("description")} maxLength={3000} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Format" htmlFor="t-format"><Select id="t-format" value={f.format} onChange={set("format")}><option value="SOLO">Solo</option><option value="DUO">Duo (2 players)</option><option value="SQUAD">Squad (4 players)</option></Select></Field>
          <Field label="Slots" error={errors.maxParticipants} htmlFor="t-max" hint="Teams or players"><Input id="t-max" type="number" min={2} max={500} invalid={!!errors.maxParticipants} value={f.maxParticipants} onChange={set("maxParticipants")} /></Field>
          <Field label="Organization" htmlFor="t-org" hint="Optional"><Select id="t-org" value={f.organizationId} onChange={set("organizationId")}><option value="">Independent</option>{orgs.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Registration closes (Dhaka time)" error={errors.registrationDeadline} htmlFor="t-dl"><Input id="t-dl" type="datetime-local" invalid={!!errors.registrationDeadline} value={f.registrationDeadline} onChange={set("registrationDeadline")} /></Field>
          <Field label="Tournament starts (Dhaka time)" error={errors.startsAt} htmlFor="t-start"><Input id="t-start" type="datetime-local" invalid={!!errors.startsAt} value={f.startsAt} onChange={set("startsAt")} /></Field>
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="font-semibold">Money & rules</h2>
        <p className="-mt-2 text-sm text-muted">Amounts are in BDT. EsportsGrid doesn't collect or pay out money in this release — you handle entry fees and prizes directly.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prize pool (৳)" htmlFor="t-prize"><Input id="t-prize" type="number" min={0} value={f.prizePoolBdt} onChange={set("prizePoolBdt")} /></Field>
          <Field label="Entry fee (৳)" htmlFor="t-fee"><Input id="t-fee" type="number" min={0} value={f.entryFeeBdt} onChange={set("entryFeeBdt")} /></Field>
        </div>
        <Field label="Prize breakdown" htmlFor="t-pd"><Textarea id="t-pd" className="min-h-16" value={f.prizeDescription} onChange={set("prizeDescription")} placeholder="1st ৳5,000 · 2nd ৳3,000 · 3rd ৳2,000" /></Field>
        <Field label="Entry requirements" htmlFor="t-req"><Textarea id="t-req" className="min-h-16" value={f.entryRequirements} onChange={set("entryRequirements")} placeholder="Minimum account level, device rules…" /></Field>
        <Field label="Rules" htmlFor="t-rules"><Textarea id="t-rules" value={f.rules} onChange={set("rules")} maxLength={6000} /></Field>
      </Card>

      <Card className="space-y-4 p-6">
        <div><h2 className="font-semibold">Scoring</h2><p className="text-sm text-muted">Configured per tournament and locked once results are verified.</p></div>
        <div>
          <p className="mb-2 text-sm font-medium">Placement points</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {placement.map((p, i) => (
              <label key={i} className="text-xs text-muted">#{i + 1}<Input aria-label={`Points for place ${i + 1}`} className="mt-1 h-9" type="number" min={0} value={p} onChange={(e) => setPlacement((a) => a.map((x, j) => (j === i ? e.target.value : x)))} /></label>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setPlacement((a) => [...a, "0"])} disabled={placement.length >= 50}>Add place</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPlacement((a) => a.slice(0, -1))} disabled={placement.length <= 1}>Remove last</Button>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Points per kill" htmlFor="t-kill"><Input id="t-kill" type="number" min={0} value={kill} onChange={(e) => setKill(e.target.value)} /></Field>
          <Field label="Booyah bonus" htmlFor="t-booyah" hint="Extra points for 1st place"><Input id="t-booyah" type="number" min={0} value={booyah} onChange={(e) => setBooyah(e.target.value)} /></Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Tie-breakers (applied in this order)</legend>
          <div className="flex flex-wrap gap-2">
            {TIEBREAKERS.map((t) => {
              const idx = ties.indexOf(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={idx >= 0} onClick={() => setTies((a) => (a.includes(t.id) ? a.filter((x) => x !== t.id) : [...a, t.id]))}
                  className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${idx >= 0 ? "border-primary/40 bg-primary/10 text-fg" : "border-line-strong text-muted hover:text-fg"}`}>
                  {idx >= 0 ? `${idx + 1}. ` : ""}{t.label}
                </button>
              );
            })}
          </div>
        </fieldset>
        {errors.scoring && <p role="alert" className="text-sm text-danger">{errors.scoring}</p>}
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => navigate("/organizer")}>Cancel</Button>
        <Button type="submit" loading={create.isPending}>Create draft</Button>
      </div>
    </form>
  );
}
