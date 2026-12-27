import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { TournamentCard } from "@/components/shared";
import { CardSkeletons, EmptyState, ErrorState, Input, PageHeader, Pagination, Select } from "@/components/ui";
import { qs, } from "@/lib/api";
import { usePaged } from "@/lib/hooks";
import type { TournamentListItem } from "@/lib/types";

const PAGE_SIZE = 9;

export default function Tournaments() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const format = params.get("format") ?? "";
  const status = params.get("status") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const [text, setText] = useState(q);

  // debounce the search box into the URL
  useEffect(() => {
    const id = setTimeout(() => {
      if (text !== q) update({ q: text, page: "" });
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };

  const query = usePaged<TournamentListItem>(["tournaments", { q, format, status, page }], `/tournaments${qs({ q, format, status, page, pageSize: PAGE_SIZE })}`);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader title="Tournaments" description="Free Fire tournaments across Bangladesh. Times are shown in Asia/Dhaka." />
      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input className="pl-9" placeholder="Search tournaments" aria-label="Search tournaments" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Select aria-label="Format" value={format} onChange={(e) => update({ format: e.target.value, page: "" })}>
          <option value="">All formats</option>
          <option value="SOLO">Solo</option>
          <option value="DUO">Duo</option>
          <option value="SQUAD">Squad</option>
        </Select>
        <Select aria-label="Status" value={status} onChange={(e) => update({ status: e.target.value, page: "" })}>
          <option value="">All statuses</option>
          <option value="REGISTRATION_OPEN">Registration open</option>
          <option value="REGISTRATION_CLOSED">Registration closed</option>
          <option value="LIVE">Live</option>
          <option value="COMPLETED">Completed</option>
        </Select>
      </div>

      {query.isLoading ? (
        <CardSkeletons count={6} />
      ) : query.isError ? (
        <ErrorState message="Couldn't load tournaments." onRetry={() => query.refetch()} />
      ) : query.data!.data.length === 0 ? (
        <EmptyState title="No tournaments match" description={q || format || status ? "Try clearing your filters." : "Nothing has been published yet."} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{query.data!.data.map((t) => <TournamentCard key={t.id} t={t} />)}</div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={query.data!.meta.total} onPage={(p) => update({ page: p > 1 ? String(p) : "" })} />
        </>
      )}
    </div>
  );
}
