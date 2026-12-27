import { ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";
import { EmptyState, ErrorState, PageHeader, Pagination, Select, Skeleton, Table, Td, Th } from "@/components/ui";
import { qs } from "@/lib/api";
import { usePaged } from "@/lib/hooks";
import { cn, formatDateTime } from "@/lib/utils";

type Log = { id: string; action: string; entityType: string; entityId: string | null; before: unknown; after: unknown; createdAt: string; actor: string | null };
const PAGE_SIZE = 25;

export default function AdminAuditLogs() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const q = usePaged<Log>(["admin", "audit", entityType, page], `/admin/audit-logs${qs({ entityType, page, pageSize: PAGE_SIZE })}`);

  return (
    <div>
      <PageHeader title="Audit logs" description="Append-only record of sensitive actions: results, verification, roles, suspensions."
        actions={<Select aria-label="Entity type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}><option value="">All entities</option><option value="match">Matches / results</option><option value="tournament">Tournaments</option><option value="registration">Registrations</option><option value="organization">Organizations</option><option value="user">Users</option><option value="team">Teams</option></Select>} />
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState message="Couldn't load the audit log." onRetry={() => q.refetch()} /> : !q.data!.data.length ? <EmptyState title="No entries" /> : (
        <>
          <Table>
            <thead><tr><Th className="w-8" /><Th>When</Th><Th>Actor</Th><Th>Action</Th><Th>Entity</Th></tr></thead>
            <tbody>
              {q.data!.data.map((l) => (
                <Fragment key={l.id}>
                  <tr className="cursor-pointer hover:bg-elevated/50" onClick={() => setOpen(open === l.id ? null : l.id)}>
                    <Td><button aria-expanded={open === l.id} aria-label="Toggle details" className="text-muted"><ChevronRight className={cn("size-4 transition-transform", open === l.id && "rotate-90")} /></button></Td>
                    <Td className="whitespace-nowrap text-muted">{formatDateTime(l.createdAt)}</Td>
                    <Td>{l.actor ? `@${l.actor}` : <span className="text-faint">system</span>}</Td>
                    <Td className="font-mono text-xs">{l.action}</Td>
                    <Td className="text-muted">{l.entityType}{l.entityId ? <span className="ml-1 font-mono text-xs text-faint">{l.entityId.slice(0, 8)}</span> : null}</Td>
                  </tr>
                  {open === l.id && (
                    <tr>
                      <td colSpan={5} className="border-b border-line/60 bg-surface px-6 py-4">
                        <div className="grid gap-4 md:grid-cols-2">
                          {(["before", "after"] as const).map((k) => (
                            <div key={k}><p className="mb-1 text-xs uppercase tracking-wide text-faint">{k}</p><pre className="max-h-56 overflow-auto rounded-md border border-line bg-bg p-3 text-xs">{l[k] == null ? "—" : JSON.stringify(l[k], null, 2)}</pre></div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} pageSize={PAGE_SIZE} total={q.data!.meta.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
