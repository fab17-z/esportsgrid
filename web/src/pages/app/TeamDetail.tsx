import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorState, Field, Input, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import type { TeamMember } from "@/lib/types";

type Team = {
  id: string; name: string; tag: string; description: string | null; isRecruiting: boolean; captainId: string; isCaptain: boolean; rosterLimit: number;
  members: TeamMember[]; pendingInvites: { id: string; username: string; displayName: string }[];
};

export default function TeamDetail() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const q = useGet<Team>(["team", id], `/teams/${id}`);
  const [username, setUsername] = useState("");
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [disband, setDisband] = useState(false);

  const inval = [["team", id], ["teams"]];
  const invite = useAction((u: string) => api.post(`/teams/${id}/invites`, { username: u }), { success: "Invitation sent", invalidate: inval, onSuccess: () => setUsername("") });
  const cancelInvite = useAction((iid: string) => api.del(`/teams/${id}/invites/${iid}`), { success: "Invitation cancelled", invalidate: inval });
  const removeMember = useAction((uid: string) => api.del(`/teams/${id}/members/${uid}`), {
    success: (_r) => "Done",
    invalidate: inval,
    onSuccess: () => {
      setRemoving(null);
      if (removing?.userId === user?.id) navigate("/teams");
    },
  });
  const recruiting = useAction((v: boolean) => api.patch(`/teams/${id}`, { isRecruiting: v }), { success: "Team updated", invalidate: inval });
  const del = useAction(() => api.del(`/teams/${id}`), { success: "Team disbanded", invalidate: [["teams"]], onSuccess: () => navigate("/teams") });

  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>;
  if (q.isError || !q.data) return <ErrorState message="Team not found." />;
  const t = q.data;
  const isMember = t.members.some((m) => m.userId === user?.id);

  return (
    <div className="max-w-3xl">
      <Link to="/teams" className="text-sm text-primary-hover hover:underline">← My teams</Link>
      <div className="mt-3">
        <PageHeader
          title={`${t.name} [${t.tag}]`}
          description={t.description ?? "No description."}
          actions={
            t.isCaptain ? <Button variant="secondary" onClick={() => recruiting.mutate(!t.isRecruiting)}>{t.isRecruiting ? "Stop recruiting" : "Mark as recruiting"}</Button>
            : isMember ? <Button variant="danger" onClick={() => setRemoving(t.members.find((m) => m.userId === user?.id)!)}>Leave team</Button> : undefined
          }
        />
      </div>

      <Card className="divide-y divide-line">
        <div className="flex items-center justify-between p-4"><h2 className="font-semibold">Roster</h2><span className="text-sm text-muted">{t.members.length}/{t.rosterLimit}</span></div>
        {t.members.map((m) => (
          <div key={m.userId} className="flex items-center gap-3 p-4">
            <Avatar name={m.displayName} />
            <div className="min-w-0 flex-1"><Link to={`/players/${m.username}`} className="font-medium hover:underline">{m.displayName}</Link><p className="text-xs text-muted">@{m.username}{m.preferredRole ? ` · ${m.preferredRole}` : ""}</p></div>
            <Badge tone={m.role === "CAPTAIN" ? "blue" : "neutral"}>{m.role.toLowerCase()}</Badge>
            {t.isCaptain && m.userId !== user?.id && <Button size="sm" variant="ghost" onClick={() => setRemoving(m)}>Remove</Button>}
          </div>
        ))}
      </Card>

      {t.isCaptain && (
        <>
          <Card className="mt-6 p-5">
            <h2 className="font-semibold">Invite a player</h2>
            <p className="mb-3 mt-1 text-sm text-muted">Enter their EsportsGrid username. They'll get a notification and can accept from their dashboard.</p>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const u = username.trim().replace(/^@/, ""); if (u.length < 3) return toast.error("Enter a valid username."); invite.mutate(u); }}>
              <div className="flex-1"><Field label="Username" htmlFor="inv-user"><Input id="inv-user" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} /></Field></div>
              <Button type="submit" className="mt-[26px]" loading={invite.isPending}>Send invite</Button>
            </form>
          </Card>
          {t.pendingInvites.length > 0 && (
            <Card className="mt-4 divide-y divide-line">
              <h2 className="p-4 font-semibold">Pending invitations</h2>
              {t.pendingInvites.map((i) => (
                <div key={i.id} className="flex items-center justify-between p-4 text-sm"><span>{i.displayName} <span className="text-muted">@{i.username}</span></span><Button size="sm" variant="ghost" onClick={() => cancelInvite.mutate(i.id)}>Cancel</Button></div>
              ))}
            </Card>
          )}
          <div className="mt-8 border-t border-line pt-6"><Button variant="danger" onClick={() => setDisband(true)}>Disband team</Button></div>
        </>
      )}

      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={removing?.userId === user?.id ? "Leave this team?" : `Remove ${removing?.displayName}?`} description="Registrations the team already submitted are kept; ask the organizer if the roster needs to change." confirmLabel={removing?.userId === user?.id ? "Leave" : "Remove"} danger loading={removeMember.isPending} onConfirm={() => removing && removeMember.mutate(removing.userId)} />
      <ConfirmDialog open={disband} onOpenChange={setDisband} title="Disband this team?" description="The team disappears from rankings and search. This can't be undone." confirmLabel="Disband" danger loading={del.isPending} onConfirm={() => del.mutate(undefined as never)} />
    </div>
  );
}
