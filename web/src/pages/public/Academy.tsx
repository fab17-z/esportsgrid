import { Link, useParams, useSearchParams } from "react-router-dom";
import { Badge, Card, CardSkeletons, EmptyState, ErrorState, PageHeader, Pagination, Skeleton } from "@/components/ui";
import { Prose } from "@/components/Prose";
import { useGet, usePaged } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";
import { qs } from "@/lib/api";

type Item = { id: string; slug: string; title: string; summary: string; category: string; publishedAt: string; author: string };

export default function Academy() {
  const [params, setParams] = useSearchParams();
  const category = params.get("category") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const q = usePaged<Item>(["academy", category, page], `/academy${qs({ category, page, pageSize: 9 })}`);
  const cats = (q.data?.meta as unknown as { categories?: string[] } | undefined)?.categories ?? [];
  const setCat = (c: string) => { const n = new URLSearchParams(); if (c) n.set("category", c); setParams(n); };
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title="Career Academy" description="Guides from coaches and organizers on competing, running events and building a career in esports." />
      {cats.length > 0 && <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Categories">{["", ...cats].map((c) => <button key={c} onClick={() => setCat(c)} aria-pressed={category === c} className={`rounded-full border px-3 py-1 text-sm ${category === c ? "border-primary bg-primary/10 text-fg" : "border-line text-muted hover:text-fg"}`}>{c || "All"}</button>)}</div>}
      {q.isLoading ? <CardSkeletons count={3} /> : q.isError ? <ErrorState message="Couldn't load articles." onRetry={() => q.refetch()} /> : !q.data!.data.length ? <EmptyState title="No articles yet" description="Coaches and moderators publish guides here. Check back soon." /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data!.data.map((a) => (
            <Link key={a.id} to={`/academy/${a.slug}`} className="block rounded-card"><Card className="h-full p-5 hover:border-line-strong"><Badge tone="silver">{a.category}</Badge><h2 className="mt-3 font-semibold">{a.title}</h2><p className="mt-1 line-clamp-3 text-sm text-muted">{a.summary}</p><p className="mt-4 text-xs text-faint">{a.author} · {formatDate(a.publishedAt)}</p></Card></Link>))}
          </div>
          <Pagination page={page} pageSize={9} total={q.data!.meta.total} onPage={(p) => { const n = new URLSearchParams(params); p > 1 ? n.set("page", String(p)) : n.delete("page"); setParams(n); }} />
        </>
      )}
    </div>
  );
}

export function AcademyArticle() {
  const { slug } = useParams();
  const q = useGet<Item & { body: string; status: string }>(["academy", slug], `/academy/${slug}`);
  if (q.isLoading) return <div className="mx-auto max-w-2xl space-y-4 px-4 py-10"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>;
  if (q.isError || !q.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="This article doesn't exist." /></div>;
  const a = q.data;
  return (
    <article className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Link to="/academy" className="text-sm text-primary-hover hover:underline">← Career Academy</Link>
      <div className="mt-4 flex items-center gap-2"><Badge tone="silver">{a.category}</Badge>{a.status !== "PUBLISHED" && <Badge tone="amber">draft</Badge>}</div>
      <h1 className="mt-3 text-5xl font-extrabold">{a.title}</h1>
      <p className="mt-2 text-sm text-faint">{a.author}{a.publishedAt ? ` · ${formatDate(a.publishedAt)}` : ""}</p>
      <p className="mt-4 text-lg text-muted">{a.summary}</p>
      <div className="mt-8"><Prose text={a.body} /></div>
    </article>
  );
}
