import { BadgeCheck, MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Avatar, Badge, Card, CardSkeletons, EmptyState, ErrorState, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { qs } from "@/lib/api";
import { usePaged } from "@/lib/hooks";
import { ROLES } from "@/lib/network-types";

type Player = { username: string; displayName: string; city: string | null; country: string | null; preferredRole: string | null; verificationStatus: string; lookingForTeam: boolean; esportsId: string };
const PAGE_SIZE = 12;

export default function Players() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const city = params.get("city") ?? "";
  const role = params.get("role") ?? "";
  const verified = params.get("verified") === "true";
  const lft = params.get("lookingForTeam") === "true";
  const page = Number(params.get("page") ?? 1) || 1;
  const [text, setText] = useState(q);
  const [cityText, setCityText] = useState(city);

  const set = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
    n.delete("page");
    setParams(n, { replace: true });
  };
  useEffect(() => {
    const id = setTimeout(() => (text !== q || cityText !== city) && set({ q: text, city: cityText }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, cityText]);

  const query = usePaged<Player>(["players", q, city, role, verified, lft, page], `/players${qs({ q, city, role, verified, lookingForTeam: lft, page, pageSize: PAGE_SIZE })}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader title="Players" description="Discover public player profiles. Players control their own visibility in privacy settings." />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto_auto] lg:items-center">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input className="pl-9" placeholder="Search by name or username" aria-label="Search players" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Select aria-label="Role" value={role} onChange={(e) => set({ role: e.target.value })}><option value="">Any role</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select>
        <Input placeholder="City" aria-label="City" value={cityText} onChange={(e) => setCityText(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={verified} onChange={(e) => set({ verified: e.target.checked ? "true" : null })} />Verified</label>
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={lft} onChange={(e) => set({ lookingForTeam: e.target.checked ? "true" : null })} />Looking for team</label>
      </div>
      {query.isLoading ? <CardSkeletons count={6} /> : query.isError ? <ErrorState message="Couldn't load players." onRetry={() => query.refetch()} /> : query.data!.data.length === 0 ? (
        <EmptyState title="No players found" description="Try different filters." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {query.data!.data.map((p) => (
              <Link key={p.username} to={`/players/${p.username}`} className="rounded-card">
                <Card className="flex items-center gap-4 p-4 transition-colors hover:border-line-strong">
                  <Avatar name={p.displayName} className="size-12 text-sm" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate font-medium">{p.displayName}{p.verificationStatus === "VERIFIED" && <BadgeCheck className="size-4 text-primary-hover" aria-label="Verified" />}</p>
                    <p className="truncate text-sm text-muted">@{p.username}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {p.preferredRole && <Badge tone="blue">{p.preferredRole}</Badge>}
                      {p.lookingForTeam && <Badge tone="green">Looking for team</Badge>}
                      {p.city && <span className="inline-flex items-center gap-1"><MapPin className="size-3" aria-hidden />{p.city}</span>}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data!.meta.total} onPage={(p) => { const n = new URLSearchParams(params); p > 1 ? n.set("page", String(p)) : n.delete("page"); setParams(n); }} />
        </>
      )}
    </div>
  );
}
