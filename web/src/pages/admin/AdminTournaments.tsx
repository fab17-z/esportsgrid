import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/shared";
import { EmptyState, ErrorState, PageHeader, Skeleton, Table, Td, Th } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import { FORMAT_LABEL, formatBDT, formatDate } from "@/lib/utils";

type T = { id: string; slug: string; title: string; status: string; format: "SOLO" | "DUO" | "SQUAD"; prizePoolBdt: number; startsAt: string; organizer: string; registrations: number };

export default function AdminTournaments() {
  const q = useGet<T[]>(["admin", "tournaments"], "/admin/tournaments");
  return (
    <div>
      <PageHeader title="Tournaments" description="All tournaments, including drafts. Admins can open any tournament and manage it from its Manage tab." />
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState message="Couldn't load tournaments." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No tournaments yet" /> : (
        <Table>
          <thead><tr><Th>Tournament</Th><Th>Organizer</Th><Th>Format</Th><Th>Status</Th><Th className="text-right">Entries</Th><Th className="text-right">Prize</Th><Th>Starts</Th></tr></thead>
          <tbody>
            {q.data!.map((t) => (
              <tr key={t.id}>
                <Td><Link to={`/tournaments/${t.slug}`} className="font-medium hover:underline">{t.title}</Link></Td>
                <Td className="text-muted">{t.organizer}</Td>
                <Td className="text-muted">{FORMAT_LABEL[t.format]}</Td>
                <Td><StatusBadge status={t.status} /></Td>
                <Td className="text-right tabular-nums">{t.registrations}</Td>
                <Td className="text-right tabular-nums">{t.prizePoolBdt ? formatBDT(t.prizePoolBdt) : "—"}</Td>
                <Td className="text-muted">{formatDate(t.startsAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
