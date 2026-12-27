import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Lock, ShieldCheck, Trophy, Users } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { KV, Prose, StatusBadge } from "@/components/shared";
import { RegisterModal } from "@/components/tournament/RegisterModal";
import { PrizesPanel } from "@/components/tournament/PrizesPanel";
import { ManagePanel } from "@/components/tournament/ManagePanel";
import { StandingsTable } from "@/components/tournament/StandingsTable";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Skeleton, Tabs, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import type { Match, Registration, StandingRow, TournamentDetail as TDetail } from "@/lib/types";
import { FORMAT_LABEL, formatBDT, formatDateTime } from "@/lib/utils";

type MyReg = { registrationId: string; status: Registration["status"]; decisionNote: string | null; displayName: string; tournament: { id: string } };

export default function TournamentDetail() {
  const { slug = "" } = useParams();
  const { user, can } = useAuth();
  const [tab, setTab] = useState("overview");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const t = useGet<TDetail>(["tournament", slug], `/tournaments/${slug}`);
  const id = t.data?.id;
  const regs = useGet<Registration[]>(["tournament", id, "registrations"], `/tournaments/${id}/registrations`, { enabled: !!id });
  const matches = useGet<Match[]>(["tournament", id, "matches"], `/tournaments/${id}/matches`, { enabled: !!id });
  const standings = useGet<{ verifiedMatches: number; standings: StandingRow[] }>(["tournament", id, "standings"], `/tournaments/${id}/standings`, { enabled: !!id });
  const mine = useQuery({
    queryKey: ["my-registrations"],
    queryFn: async () => (await api.get<MyReg[]>("/tournaments/me/registrations")).data,
    enabled: !!user,
  });
  const myReg = mine.data?.find((r) => r.tournament.id === id && (r.status === "PENDING" || r.status === "APPROVED"));

  const cancel = useAction(() => api.del(`/tournaments/${id}/registrations/${myReg!.registrationId}`), {
    success: "Registration cancelled",
    invalidate: [["my-registrations"], ["tournament", id]],
    onSuccess: () => setCancelOpen(false),
  });

  if (t.isLoading) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-10"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (t.isError || !t.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="This tournament doesn't exist or isn't public." onRetry={() => t.refetch()} /></div>;

  const d = t.data;
  const open = d.status === "REGISTRATION_OPEN" && new Date(d.registrationDeadline) > new Date();
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "participants", label: `Participants (${d.approved})` },
    { id: "matches", label: `Matches${matches.data ? ` (${matches.data.length})` : ""}` },
    { id: "standings", label: "Standings" },
    ...(d.status === "COMPLETED" ? [{ id: "prizes", label: "Prizes" }] : []),
    ...(d.canManage ? [{ id: "manage", label: "Manage" }] : []),
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={d.status} />
        <Badge tone="blue">{FORMAT_LABEL[d.format]}</Badge>
        <Badge>Free Fire</Badge>
      </div>
      <h1 className="mt-3 text-4xl font-extrabold sm:text-6xl">{d.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
        Organized by
        {d.organization ? (
          <Link to={`/organizations/${d.organization.slug}`} className="inline-flex items-center gap-1 text-fg hover:underline">
            {d.organization.name}
            {d.organization.verificationStatus === "VERIFIED" && <ShieldCheck className="size-4 text-success" aria-label="Verified organization" />}
          </Link>
        ) : (
          <Link to={`/players/${d.organizerUsername}`} className="text-fg hover:underline">{d.organizerName}</Link>
        )}
      </p>

      <Card className="mt-6 p-5 sm:p-6">
        <dl className="grid grid-cols-2 gap-5 md:grid-cols-5">
          <KV label="Prize pool"><span className="inline-flex items-center gap-1 font-semibold"><Trophy className="size-4 text-warning" aria-hidden />{d.prizePoolBdt ? formatBDT(d.prizePoolBdt) : "—"}</span></KV>
          <KV label="Entry fee"><span className="font-semibold">{d.entryFeeBdt ? formatBDT(d.entryFeeBdt) : "Free"}</span></KV>
          <KV label="Slots"><span className="inline-flex items-center gap-1 font-semibold"><Users className="size-4 text-muted" aria-hidden />{d.registered}/{d.maxParticipants}</span></KV>
          <KV label="Registration closes"><span className="inline-flex items-center gap-1"><CalendarClock className="size-4 text-muted" aria-hidden />{formatDateTime(d.registrationDeadline)}</span></KV>
          <KV label="Starts">{formatDateTime(d.startsAt)}</KV>
        </dl>

        <div className="mt-5 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          {myReg ? (
            <>
              <p className="text-sm">
                You're registered as <strong>{myReg.displayName}</strong> — <StatusBadge status={myReg.status} />
                {myReg.decisionNote && <span className="ml-2 text-muted">“{myReg.decisionNote}”</span>}
              </p>
              {open && <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>Cancel registration</Button>}
            </>
          ) : open ? (
            <>
              <p className="text-sm text-muted">{d.registered >= d.maxParticipants ? "All slots are taken." : "Registration is open. Organizers approve each entry."}</p>
              {!user ? (
                <Button asChild><Link to="/login" state={{ from: `/tournaments/${d.slug}` }}>Log in to register</Link></Button>
              ) : can("tournament:register") ? (
                <Button onClick={() => setRegisterOpen(true)} disabled={d.registered >= d.maxParticipants}>Register</Button>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">{d.status === "DRAFT" ? "This tournament is a draft and not visible to the public yet." : "Registration is not open for this tournament."}</p>
          )}
        </div>
      </Card>

      <div className="mt-8"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>

      <div className="mt-6">
        {tab === "overview" && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-6 p-5 md:col-span-2"><div><h2 className="mb-2 font-semibold">About</h2><Prose text={d.description} /></div></Card>
            <Card className="p-5"><h2 className="mb-2 font-semibold">Entry requirements</h2><Prose text={d.entryRequirements} empty="No special requirements." /></Card>
            <Card className="p-5"><h2 className="mb-2 font-semibold">Prizes</h2><Prose text={d.prizeDescription} empty="Prize breakdown not published." /></Card>
            <Card className="p-5 md:col-span-2"><h2 className="mb-2 font-semibold">Rules</h2><Prose text={d.rules} empty="The organizer hasn't published rules yet." /></Card>
            <Card className="p-5 md:col-span-2">
              <h2 className="mb-1 font-semibold">Scoring</h2>
              <p className="mb-3 text-sm text-muted">{d.scoring.killPoints} point{d.scoring.killPoints === 1 ? "" : "s"} per kill{d.scoring.booyahBonus ? `, +${d.scoring.booyahBonus} Booyah bonus` : ""}. Ties are broken by: {d.scoring.tieBreakers.length ? d.scoring.tieBreakers.map((x) => ({ booyahs: "Booyahs", kills: "kills", bestPlacement: "best placement", lastMatchPoints: "last match points" })[x]).join(" → ") : "shared rank"}.</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(d.scoring.placementPoints).sort((a, b) => +a[0] - +b[0]).map(([p, pts]) => (
                  <span key={p} className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs tabular-nums">#{p} <strong className="text-fg">{pts}</strong></span>
                ))}
              </div>
            </Card>
          </div>
        )}

        {tab === "participants" &&
          (regs.isLoading ? <Skeleton className="h-40" /> : !regs.data?.some((r) => r.status === "APPROVED") ? (
            <EmptyState title="No approved participants yet" description="Approved teams and players appear here." />
          ) : (
            <Table>
              <thead><tr><Th>#</Th><Th>{d.format === "SOLO" ? "Player" : "Team"}</Th><Th>Tag</Th></tr></thead>
              <tbody>
                {regs.data.filter((r) => r.status === "APPROVED").map((r, i) => (
                  <tr key={r.id}><Td className="w-12 tabular-nums text-muted">{r.slot ?? i + 1}</Td><Td className="font-medium">{r.displayName}</Td><Td className="text-muted">{r.teamTag ?? "—"}</Td></tr>
                ))}
              </tbody>
            </Table>
          ))}

        {tab === "matches" &&
          (matches.isLoading ? <Skeleton className="h-40" /> : !matches.data?.length ? (
            <EmptyState title="No matches scheduled" description="Match times and room details will show here." />
          ) : (
            <div className="space-y-3">
              {matches.data.map((m) => (
                <Card key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">Match #{m.matchNumber} <span className="text-muted">· {m.stage.toLowerCase()} · {m.mapName}</span></p>
                    <p className="mt-0.5 text-sm text-muted">{formatDateTime(m.scheduledAt)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {m.room ? (
                      <span className="rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-xs">Room {m.room.roomId ?? "TBA"}{m.room.roomPassword ? ` · ${m.room.roomPassword}` : ""}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-faint"><Lock className="size-3" aria-hidden />Room visible to approved players</span>
                    )}
                    <Badge tone={m.status === "COMPLETED" ? "green" : m.status === "LIVE" ? "red" : "neutral"}>{m.status.toLowerCase()}</Badge>
                    <Button asChild variant="secondary" size="sm"><Link to={`/matches/${m.id}`}>Details</Link></Button>
                  </div>
                </Card>
              ))}
            </div>
          ))}

        {tab === "standings" &&
          (standings.isLoading ? <Skeleton className="h-40" /> : (
            <StandingsTable rows={standings.data?.standings ?? []} verifiedMatches={standings.data?.verifiedMatches ?? 0} />
          ))}

        {tab === "prizes" && <PrizesPanel tournament={d} standings={standings.data?.standings ?? []} />}
        {tab === "manage" && d.canManage && <ManagePanel tournament={d} />}
      </div>

      {registerOpen && <RegisterModal tournament={d} open={registerOpen} onOpenChange={setRegisterOpen} />}
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel your registration?"
        description="Your slot will be released. You can register again while registration is open and slots remain."
        confirmLabel="Cancel registration"
        danger
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate(undefined as never)}
      />
    </div>
  );
}
