import { UserPlus, UserCheck, Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useGet } from "@/lib/hooks";
import type { Connection } from "@/lib/network-types";

export function FollowButton({ orgId }: { orgId: string }) {
  const { user } = useAuth();
  const s = useGet<{ followers: number; following: boolean }>(["network", "org", orgId, user?.id], `/network/org/${orgId}`);
  const toggle = useAction((follow: boolean) => (follow ? api.post(`/network/follow/${orgId}`) : api.del(`/network/follow/${orgId}`)), { invalidate: [["network"]] });
  const followers = s.data?.followers ?? 0;
  if (!user) return <Button asChild size="sm" variant="secondary"><Link to="/login"><Heart className="size-4" />Follow · {followers}</Link></Button>;
  const following = !!s.data?.following;
  return (
    <Button size="sm" variant={following ? "secondary" : "primary"} loading={toggle.isPending} aria-pressed={following} onClick={() => toggle.mutate(!following)}>
      <Heart className={following ? "size-4 fill-current" : "size-4"} />{following ? "Following" : "Follow"} · {followers}
    </Button>
  );
}

export function ConnectButton({ username }: { username: string }) {
  const { user } = useAuth();
  const list = useGet<Connection[]>(["network", "connections"], "/network/connections", { enabled: !!user });
  const connect = useAction(() => api.post("/network/connections", { username }), { success: "Connection request sent", invalidate: [["network"]] });
  if (!user || user.username === username) return null;
  const existing = list.data?.find((c) => c.username === username);
  if (existing?.status === "ACCEPTED") return <span className="inline-flex items-center gap-1.5 text-sm text-success"><UserCheck className="size-4" />Connected</span>;
  if (existing) return <span className="text-sm text-muted">{existing.direction === "OUTGOING" ? "Request sent" : <Link className="text-primary-hover hover:underline" to="/network">Respond to request</Link>}</span>;
  return <Button size="sm" variant="secondary" loading={connect.isPending} onClick={() => connect.mutate(undefined)}><UserPlus className="size-4" />Connect</Button>;
}
