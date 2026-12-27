import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, EmptyState, Field, Input, Modal, Select, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import type { GameAccount, TeamListItem, TeamMember, TournamentDetail } from "@/lib/types";

type Role = "starter" | "sub" | "out";
type Row = { role: Role; uid: string; name: string };
const SIZE = { SOLO: 1, DUO: 2, SQUAD: 4 } as const;
const UID_RE = /^\d{6,14}$/;

export function RegisterModal({ tournament: t, open, onOpenChange }: { tournament: TournamentDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user } = useAuth();
  const size = SIZE[t.format];
  const accounts = useGet<GameAccount[]>(["game-accounts"], "/users/me/game-accounts");
  const myTeams = useGet<TeamListItem[]>(["teams", "mine"], "/teams/mine", { enabled: t.format !== "SOLO" });
  const captainTeams = (myTeams.data ?? []).filter((x) => x.myRole === "CAPTAIN");
  const [teamId, setTeamId] = useState("");
  const team = useGet<{ members: TeamMember[] }>(["team", teamId], `/teams/${teamId}`, { enabled: !!teamId });
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const primary = accounts.data?.find((a) => a.isPrimary) ?? accounts.data?.[0];

  // initialise the roster whenever the selected team loads
  useEffect(() => {
    if (!team.data) return;
    const init: Record<string, Row> = {};
    team.data.members.forEach((m, i) => {
      const own = m.userId === user?.id;
      init[m.userId] = { role: i < size ? "starter" : "out", uid: own && primary ? primary.inGameUid : "", name: own && primary ? primary.inGameName : "" };
    });
    setRows(init);
  }, [team.data, size, user?.id, primary]);

  const submit = useAction(
    (body: unknown) => api.post(`/tournaments/${t.id}/registrations`, body),
    {
      success: "Registration submitted — waiting for organizer approval",
      invalidate: [["my-registrations"], ["tournament", t.id], ["tournament", t.slug]],
      onSuccess: () => onOpenChange(false),
    },
  );

  const members = useMemo(() => team.data?.members ?? [], [team.data]);

  function onSubmit() {
    setError(null);
    if (t.format === "SOLO") {
      if (!primary) return setError("Link your Free Fire UID in your profile first.");
      return submit.mutate({ members: [{ userId: user!.id, inGameUid: primary.inGameUid, inGameName: primary.inGameName, isSubstitute: false }] });
    }
    if (!teamId) return setError("Choose a team.");
    const chosen = members.filter((m) => rows[m.userId]?.role !== "out" && rows[m.userId]);
    const starters = chosen.filter((m) => rows[m.userId].role === "starter");
    const subs = chosen.filter((m) => rows[m.userId].role === "sub");
    if (starters.length !== size) return setError(`Pick exactly ${size} starting players (you have ${starters.length}).`);
    if (subs.length > 1) return setError("At most one substitute is allowed.");
    for (const m of chosen) {
      const r = rows[m.userId];
      if (!UID_RE.test(r.uid)) return setError(`${m.displayName}: UID must be 6–14 digits.`);
      if (!r.name.trim()) return setError(`${m.displayName}: enter the in-game name.`);
    }
    const uids = chosen.map((m) => rows[m.userId].uid);
    if (new Set(uids).size !== uids.length) return setError("Each player needs a different UID.");
    submit.mutate({ teamId, members: chosen.map((m) => ({ userId: m.userId, inGameUid: rows[m.userId].uid, inGameName: rows[m.userId].name.trim(), isSubstitute: rows[m.userId].role === "sub" })) });
  }

  const patch = (id: string, p: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));

  return (
    <Modal open={open} onOpenChange={onOpenChange} wide title={`Register for ${t.title}`} description={t.format === "SOLO" ? "You'll play as yourself." : `${size} starters${t.format === "SQUAD" ? " and one optional substitute" : ""}. Only the team captain can register a team.`}>
      {accounts.isLoading || (t.format !== "SOLO" && myTeams.isLoading) ? (
        <Skeleton className="h-32" />
      ) : t.format === "SOLO" ? (
        primary ? (
          <div className="rounded-lg border border-line bg-surface p-4 text-sm">
            <p className="text-muted">Registering with your primary game account</p>
            <p className="mt-1 font-medium">{primary.inGameName} <span className="font-mono text-xs text-muted">UID {primary.inGameUid}</span></p>
          </div>
        ) : (
          <EmptyState title="Link your Free Fire account" description="Organizers need your UID to verify entries." action={<Button asChild><Link to="/profile">Go to profile</Link></Button>} />
        )
      ) : captainTeams.length === 0 ? (
        <EmptyState title="You're not a team captain" description="Create a team (you become its captain), invite players, then come back." action={<Button asChild><Link to="/teams">Manage teams</Link></Button>} />
      ) : (
        <div className="space-y-4">
          <Field label="Team" htmlFor="reg-team">
            <Select id="reg-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Select a team…</option>
              {captainTeams.map((x) => <option key={x.id} value={x.id}>{x.name} [{x.tag}] · {x.memberCount} players</option>)}
            </Select>
          </Field>
          {teamId && (team.isLoading ? <Skeleton className="h-32" /> : (
            <div className="space-y-3">
              {members.map((m) => {
                const r = rows[m.userId];
                if (!r) return null;
                return (
                  <div key={m.userId} className="rounded-lg border border-line bg-surface p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">{m.displayName} <span className="text-xs text-muted">@{m.username}</span></p>
                      <Select aria-label={`Lineup role for ${m.displayName}`} className="h-8 w-36 py-0 text-xs" value={r.role} onChange={(e) => patch(m.userId, { role: e.target.value as Role })}>
                        <option value="starter">Starter</option>
                        {t.format === "SQUAD" && <option value="sub">Substitute</option>}
                        <option value="out">Not playing</option>
                      </Select>
                    </div>
                    {r.role !== "out" && (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <Input aria-label={`UID for ${m.displayName}`} inputMode="numeric" placeholder="Free Fire UID" value={r.uid} onChange={(e) => patch(m.userId, { uid: e.target.value.trim() })} />
                        <Input aria-label={`In-game name for ${m.displayName}`} placeholder="In-game name" value={r.name} onChange={(e) => patch(m.userId, { name: e.target.value })} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
        <Button loading={submit.isPending} onClick={onSubmit} disabled={t.format === "SOLO" ? !primary : captainTeams.length === 0}>Submit registration</Button>
      </div>
    </Modal>
  );
}
