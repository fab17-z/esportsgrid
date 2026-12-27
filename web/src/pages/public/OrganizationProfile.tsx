import { Globe, Mail, ShieldCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { FollowButton } from "@/components/network/Buttons";
import { StatusBadge } from "@/components/shared";
import type { Post } from "@/lib/network-types";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import { formatBDT, formatDate } from "@/lib/utils";

type Org = {
  id: string; slug: string; name: string; description: string | null; website: string | null; contactEmail: string | null; verificationStatus: string; ownerUsername: string; isOwner: boolean;
  teams: { id: string; name: string; tag: string; isRecruiting: boolean }[];
  tournaments: { id: string; slug: string; title: string; status: string; startsAt: string; prizePoolBdt: number }[];
};

export default function OrganizationProfile() {
  const { slug = "" } = useParams();
  const q = useGet<Org>(["org", slug], `/organizations/${slug}`);
  if (q.isLoading) return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  if (q.isError || !q.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="Organization not found." /></div>;
  const o = q.data;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-4xl font-extrabold">{o.name}{o.verificationStatus === "VERIFIED" && <ShieldCheck className="size-5 text-success" aria-label="Verified" />}</h1>
            <p className="mt-1 text-sm text-muted">Owned by <Link to={`/players/${o.ownerUsername}`} className="hover:underline">@{o.ownerUsername}</Link></p>
          </div>
          <div className="flex items-center gap-2">
            {o.verificationStatus === "VERIFIED" ? <Badge tone="green">Verified</Badge> : o.verificationStatus === "PENDING" ? <Badge tone="amber">Verification pending</Badge> : <Badge>Unverified</Badge>}
            <FollowButton orgId={o.id} />
            {o.isOwner && <Button asChild size="sm" variant="secondary"><Link to="/organization">Manage</Link></Button>}
          </div>
        </div>
        {o.description && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">{o.description}</p>}
        <div className="mt-4 flex flex-wrap gap-4 text-sm text-muted">
          {o.website && <a className="inline-flex items-center gap-1.5 hover:text-fg" href={o.website} target="_blank" rel="noopener noreferrer nofollow"><Globe className="size-4" aria-hidden />{o.website.replace(/^https?:\/\//, "")}</a>}
          {o.contactEmail && <a className="inline-flex items-center gap-1.5 hover:text-fg" href={`mailto:${o.contactEmail}`}><Mail className="size-4" aria-hidden />{o.contactEmail}</a>}
        </div>
      </Card>

      <OpenPositions orgId={o.id} />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Teams</h2>
          {o.teams.length === 0 ? <p className="text-sm text-faint">No teams linked to this organization yet.</p> : (
            <ul className="space-y-2 text-sm">{o.teams.map((t) => <li key={t.id} className="flex items-center justify-between"><Link to={`/teams/${t.id}`} className="hover:underline">{t.name} <span className="text-faint">[{t.tag}]</span></Link>{t.isRecruiting && <Badge tone="green">Recruiting</Badge>}</li>)}</ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Tournaments</h2>
          {o.tournaments.length === 0 ? <p className="text-sm text-faint">No public tournaments yet.</p> : (
            <ul className="divide-y divide-line text-sm">
              {o.tournaments.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0"><Link to={`/tournaments/${t.slug}`} className="block truncate font-medium hover:underline">{t.title}</Link><span className="text-xs text-muted">{formatDate(t.startsAt)}{t.prizePoolBdt ? ` · ${formatBDT(t.prizePoolBdt)}` : ""}</span></div>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {o.teams.length === 0 && o.tournaments.length === 0 && <div className="mt-6"><EmptyState title="Just getting started" description="This organization hasn't published teams or tournaments yet." /></div>}
    </div>
  );
}


function OpenPositions({ orgId }: { orgId: string }) {
  const q = useGet<Post[]>(["recruitment", "org", orgId], `/recruitment?organizationId=${orgId}&pageSize=5`);
  // usePaged would also work; this endpoint returns the array in `data`.
  const posts = (q.data ?? []) as Post[];
  if (!posts.length) return null;
  return (
    <Card className="mt-6 p-5">
      <h2 className="mb-3 font-semibold">Open positions</h2>
      <ul className="divide-y divide-line text-sm">{posts.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 py-2"><Link to={`/recruitment/${p.id}`} className="font-medium hover:underline">{p.title}</Link>{p.roleWanted && <Badge tone="blue">{p.roleWanted}</Badge>}</li>)}</ul>
    </Card>
  );
}
