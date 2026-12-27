import { CheckCircle2, Circle } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/shared";
import { Badge, Button, Card, EmptyState, Skeleton, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import type { GameAccount, TeamListItem } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

type Invite = { id: string; team: { id: string; name: string; tag: string }; invitedBy: string };
type MyReg = { registrationId: string; status: string; displayName: string; tournament: { id: string; slug: string; title: string; status: string; startsAt: string } };

export default function Dashboard() {
  const { user, can } = useAuth();
  const teams = useGet<TeamListItem[]>(["teams", "mine"], "/teams/mine");
  const regs = useGet<MyReg[]>(["my-registrations"], "/tournaments/me/registrations");
  const invites = useGet<Invite[]>(["invites"], "/teams/invites/mine");
  const accounts = useGet<GameAccount[]>(["game-accounts"], "/users/me/game-accounts");

  const respond = useAction((v: { id: string; accept: boolean }) => api.post(`/teams/invites/${v.id}/respond`, { accept: v.accept }), {
    success: "Done",
    invalidate: [["invites"], ["teams"], ["notifications"]],
  });

  const p = user?.profile;
  const checklist = [
    { done: !!accounts.data?.length, label: "Link your Free Fire UID", to: "/profile" },
    { done: !!p?.preferredRole, label: "Choose your preferred role", to: "/profile" },
    { done: !!p?.bio, label: "Write a short bio", to: "/profile" },
    { done: (teams.data?.length ?? 0) > 0, label: "Join or create a team", to: "/teams" },
  ];
  const upcoming = (regs.data ?? []).filter((r) => ["PENDING", "APPROVED"].includes(r.status) && !["COMPLETED", "CANCELLED"].includes(r.tournament.status));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-4xl font-extrabold">Welcome, {p?.displayName ?? user?.username}</h1>
        <p className="mt-1 text-sm text-muted">Here's what's happening with your teams and tournaments.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Teams" value={teams.data?.length ?? "–"} />
        <Stat label="Active entries" value={regs.isLoading ? "–" : upcoming.length} />
        <Stat label="Team invites" value={invites.data?.length ?? "–"} />
        <Stat label="Linked UIDs" value={accounts.data?.length ?? "–"} />
      </div>

      {!!invites.data?.length && (
        <section>
          <h2 className="mb-3 font-semibold">Team invitations</h2>
          <div className="space-y-2">
            {invites.data.map((i) => (
              <Card key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <p className="text-sm"><strong>{i.invitedBy}</strong> invited you to join <strong>{i.team.name}</strong> <span className="text-faint">[{i.team.tag}]</span></p>
                <div className="flex gap-2">
                  <Button size="sm" loading={respond.isPending && respond.variables?.id === i.id && respond.variables.accept} onClick={() => respond.mutate({ id: i.id, accept: true })}>Accept</Button>
                  <Button size="sm" variant="ghost" onClick={() => respond.mutate({ id: i.id, accept: false })}>Decline</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Your tournaments</h2><Link to="/my-tournaments" className="text-sm text-primary-hover hover:underline">All →</Link></div>
          {regs.isLoading ? <Skeleton className="h-32" /> : upcoming.length === 0 ? (
            <EmptyState title="No active registrations" description="Find an open tournament and register your squad." action={<Button asChild><Link to="/tournaments?status=REGISTRATION_OPEN">Find tournaments</Link></Button>} />
          ) : (
            <div className="space-y-2">
              {upcoming.slice(0, 5).map((r) => (
                <Card key={r.registrationId} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div><Link to={`/tournaments/${r.tournament.slug}`} className="font-medium hover:underline">{r.tournament.title}</Link><p className="text-xs text-muted">{r.displayName} · {formatDateTime(r.tournament.startsAt)}</p></div>
                  <div className="flex gap-2"><StatusBadge status={r.tournament.status} /><StatusBadge status={r.status} /></div>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-semibold">Get set up</h2>
          <Card className="p-4">
            <ul className="space-y-3">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-center gap-2.5 text-sm">
                  {c.done ? <CheckCircle2 className="size-4.5 text-success" aria-label="Done" /> : <Circle className="size-4.5 text-faint" aria-label="To do" />}
                  {c.done ? <span className="text-muted line-through">{c.label}</span> : <Link to={c.to} className="hover:underline">{c.label}</Link>}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
              {user?.roles.map((r) => <Badge key={r} tone="silver">{r.replace("_", " ").toLowerCase()}</Badge>)}
            </div>
          </Card>
          {!can("tournament:create") && <p className="mt-3 text-xs text-muted">Want to host tournaments? <Link to="/organization" className="text-primary-hover hover:underline">Register an organization</Link>.</p>}
        </section>
      </div>
    </div>
  );
}
