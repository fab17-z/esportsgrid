import { Users } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";
import type { Connection } from "@/lib/network-types";

export default function Network() {
  const conns = useGet<Connection[]>(["network", "connections"], "/network/connections");
  const following = useGet<{ id: string; name: string; slug: string; verificationStatus: string }[]>(["network", "following"], "/network/following");
  const respond = useAction((v: { id: string; accept: boolean }) => api.post(`/network/connections/${v.id}/respond`, { accept: v.accept }), { success: "Saved", invalidate: [["network"]] });
  const remove = useAction((id: string) => api.del(`/network/connections/${id}`), { success: "Removed", invalidate: [["network"]] });
  const incoming = conns.data?.filter((c) => c.direction === "INCOMING" && c.status === "PENDING") ?? [];
  const sent = conns.data?.filter((c) => c.direction === "OUTGOING" && c.status === "PENDING") ?? [];
  const accepted = conns.data?.filter((c) => c.status === "ACCEPTED") ?? [];
  const Row = ({ c, children }: { c: Connection; children: React.ReactNode }) => (
    <Card className="flex items-center justify-between gap-3 p-3"><Link to={`/players/${c.username}`} className="flex min-w-0 items-center gap-3"><Avatar name={c.displayName} /><div className="min-w-0"><p className="truncate font-medium">{c.displayName}</p><p className="truncate text-xs text-muted">@{c.username}</p></div></Link><div className="flex gap-2">{children}</div></Card>
  );
  return (
    <div>
      <PageHeader title="Network" description="Your connections and the organizations you follow." actions={<Button asChild variant="secondary"><Link to="/players">Discover players</Link></Button>} />
      {conns.isLoading ? <Skeleton className="h-40" /> : conns.isError ? <ErrorState message="Couldn't load your network." onRetry={() => conns.refetch()} /> : (
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-6">
            <section><h2 className="mb-2 font-semibold">Requests {incoming.length > 0 && <Badge tone="blue">{incoming.length}</Badge>}</h2>
              {incoming.length === 0 ? <p className="text-sm text-faint">No pending requests.</p> : <div className="space-y-2">{incoming.map((c) => <Row key={c.id} c={c}><Button size="sm" disabled={respond.isPending} onClick={() => respond.mutate({ id: c.id, accept: true })}>Accept</Button><Button size="sm" variant="ghost" disabled={respond.isPending} onClick={() => respond.mutate({ id: c.id, accept: false })}>Decline</Button></Row>)}</div>}
              {sent.length > 0 && <><h3 className="mb-2 mt-4 text-sm font-medium text-muted">Sent</h3><div className="space-y-2">{sent.map((c) => <Row key={c.id} c={c}><Button size="sm" variant="ghost" onClick={() => remove.mutate(c.id)}>Cancel</Button></Row>)}</div></>}
            </section>
            <section><h2 className="mb-2 font-semibold">Connections</h2>
              {accepted.length === 0 ? <EmptyState icon={<Users className="size-8" />} title="No connections yet" description="Connect with players you've met in tournaments." /> : <div className="space-y-2">{accepted.map((c) => <Row key={c.id} c={c}><Button size="sm" variant="ghost" onClick={() => remove.mutate(c.id)}>Remove</Button></Row>)}</div>}
            </section>
          </div>
          <section><h2 className="mb-2 font-semibold">Following</h2>
            {following.isLoading ? <Skeleton className="h-20" /> : !following.data?.length ? <EmptyState title="Not following any organization" action={<Button asChild><Link to="/organizations">Browse organizations</Link></Button>} /> : <div className="space-y-2">{following.data.map((o) => <Card key={o.id} className="flex items-center justify-between p-3"><Link to={`/organizations/${o.slug}`} className="font-medium hover:underline">{o.name}</Link>{o.verificationStatus === "VERIFIED" && <Badge tone="green">Verified</Badge>}</Card>)}</div>}
          </section>
        </div>
      )}
    </div>
  );
}
