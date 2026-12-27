import { Clock, MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Card, CardSkeletons, EmptyState, ErrorState, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { qs } from "@/lib/api";
import { usePaged } from "@/lib/hooks";
import { POST_KIND, ROLES, type Post } from "@/lib/network-types";
import { formatDateTime, timeAgo } from "@/lib/utils";

const PAGE_SIZE = 10;
export const kindTone = (k: string) => (k === "SUBSTITUTE" ? "red" : k === "TRYOUT" ? "silver" : "blue") as "red" | "silver" | "blue";

export function PostCard({ p }: { p: Post }) {
  return (
    <Link to={`/recruitment/${p.id}`} className="block rounded-card">
      <Card className="p-5 transition-colors hover:border-line-strong">
        <div className="flex flex-wrap items-center gap-2"><Badge tone={kindTone(p.kind)}>{POST_KIND[p.kind]}</Badge>{p.roleWanted && <Badge>{p.roleWanted}</Badge>}{p.status === "CLOSED" && <Badge>Closed</Badge>}</div>
        <h2 className="mt-2 font-semibold">{p.title}</h2>
        <p className="text-sm text-muted">{p.organizationName ?? p.teamName}{p.organizationName && p.teamName ? ` · ${p.teamName}` : ""}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {p.eventAt && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{formatDateTime(p.eventAt)}</span>}
          {p.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{p.location}</span>}
          <span>{p.slots} slot{p.slots === 1 ? "" : "s"} · posted {timeAgo(p.createdAt)}</span>
        </div>
      </Card>
    </Link>
  );
}

export default function Recruitment() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const kind = params.get("kind") ?? "";
  const role = params.get("role") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const [text, setText] = useState(q);
  const set = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
    n.delete("page");
    setParams(n, { replace: true });
  };
  useEffect(() => {
    const id = setTimeout(() => text !== q && set({ q: text }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const query = usePaged<Post>(["recruitment", q, kind, role, page], `/recruitment${qs({ q, kind, role, page, pageSize: PAGE_SIZE })}`);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title="Recruitment" description="Open tryouts, team recruitment and emergency substitute calls from teams and organizations." />
      <div className="mb-6 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden /><Input className="pl-9" placeholder="Search posts, teams, organizations" aria-label="Search recruitment" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <Select aria-label="Type" value={kind} onChange={(e) => set({ kind: e.target.value })}><option value="">All types</option>{Object.entries(POST_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select aria-label="Role" value={role} onChange={(e) => set({ role: e.target.value })}><option value="">Any role</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select>
      </div>
      {query.isLoading ? <CardSkeletons count={4} /> : query.isError ? <ErrorState message="Couldn't load recruitment posts." onRetry={() => query.refetch()} /> : !query.data!.data.length ? (
        <EmptyState title="No open posts match" description="Check back soon, or publish your own from the Tryouts page." />
      ) : (
        <>
          <div className="space-y-3">{query.data!.data.map((p) => <PostCard key={p.id} p={p} />)}</div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data!.meta.total} onPage={(p) => { const n = new URLSearchParams(params); p > 1 ? n.set("page", String(p)) : n.delete("page"); setParams(n); }} />
        </>
      )}
    </div>
  );
}
