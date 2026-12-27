import { Search, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Card, CardSkeletons, EmptyState, ErrorState, Input, PageHeader, Pagination, Tabs } from "@/components/ui";
import { qs } from "@/lib/api";
import { usePaged, useGet } from "@/lib/hooks";
import { CATEGORY_LABEL, type Listing } from "@/lib/market-types";
import { formatBDT } from "@/lib/utils";

const PAGE_SIZE = 12;
export const Rating = ({ value, count }: { value: number | null; count: number }) => value === null ? <span className="text-xs text-faint">No reviews yet</span> : <span className="inline-flex items-center gap-1 text-xs text-muted"><Star className="size-3.5 fill-warning text-warning" aria-hidden />{value} ({count})</span>;
export const SafetyNote = () => { const m = useGet<{ disclaimer: string }>(["market", "meta"], "/marketplace/meta"); return m.data ? <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-muted">{m.data.disclaimer}</p> : null; };

export default function Market() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const [text, setText] = useState(q);
  const set = (patch: Record<string, string | null>) => { const n = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k); n.delete("page"); setParams(n, { replace: true }); };
  useEffect(() => { const id = setTimeout(() => text !== q && set({ q: text }), 300); return () => clearTimeout(id); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [text]);
  const query = usePaged<Listing>(["market", q, category, page], `/marketplace/listings${qs({ q, category, page, pageSize: PAGE_SIZE })}`);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title="Marketplace" description="Coaching and creative services, crew hire for events, and verified top-up sellers. Every listing is reviewed before it goes live." actions={<Link to="/market/selling" className="text-sm text-primary-hover hover:underline">Sell on EsportsGrid →</Link>} />
      <SafetyNote />
      <div className="my-6 space-y-4">
        <Tabs tabs={[{ id: "", label: "All" }, { id: "SERVICE", label: "Services" }, { id: "CREW", label: "Crew hire" }, { id: "TOPUP", label: "Top-ups" }]} value={category} onChange={(c) => set({ category: c })} />
        <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden /><Input className="pl-9" placeholder="Search listings" aria-label="Search listings" value={text} onChange={(e) => setText(e.target.value)} /></div>
      </div>
      {query.isLoading ? <CardSkeletons count={6} /> : query.isError ? <ErrorState message="Couldn't load listings." onRetry={() => query.refetch()} /> : !query.data!.data.length ? <EmptyState title="No listings yet" description="Be the first to offer a service. Listings appear here once a moderator approves them." /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{query.data!.data.map((l) => (
            <Link key={l.id} to={`/market/${l.id}`} className="block rounded-card"><Card className="h-full p-5 transition-colors hover:border-line-strong">
              <div className="flex items-center justify-between"><Badge tone={l.category === "TOPUP" ? "amber" : l.category === "CREW" ? "silver" : "blue"}>{CATEGORY_LABEL[l.category]}</Badge><Rating value={l.rating} count={l.ratingCount} /></div>
              <h2 className="mt-3 font-semibold">{l.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{l.description}</p>
              <div className="mt-4 flex items-end justify-between"><span className="text-lg font-semibold">{formatBDT(l.priceBdt)} <span className="text-xs font-normal text-muted">{l.priceUnit}</span></span><span className="text-xs text-muted">@{l.sellerUsername}{l.sellerVerified ? " ✓" : ""}</span></div>
            </Card></Link>))}
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data!.meta.total} onPage={(p) => { const n = new URLSearchParams(params); p > 1 ? n.set("page", String(p)) : n.delete("page"); setParams(n); }} />
        </>
      )}
    </div>
  );
}
