import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, Select, Skeleton, Table, Td, Textarea, Th, statusTone } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, usePaged } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";

type U = { id: string; username: string; email: string; status: string; displayName: string | null; createdAt: string; lastLoginAt: string | null; roles: string[] };
const ROLE_LABELS: Record<string, string> = { PLAYER: "Player", TEAM_CAPTAIN: "Team Captain", ORG_OWNER: "Organization Owner", ORGANIZER: "Tournament Organizer", COACH: "Coach / Service Provider", SELLER: "Marketplace Seller", MODERATOR: "Moderator", SUPER_ADMIN: "Super Administrator" };
const PAGE_SIZE = 20;

export default function AdminUsers() {
  const { user: me, can } = useAuth();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const id = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(id); }, [q]);

  const list = usePaged<U>(["admin", "users", debounced, status, page], `/admin/users${qs({ q: debounced, status, page, pageSize: PAGE_SIZE })}`);
  const [suspending, setSuspending] = useState<U | null>(null);
  const [reason, setReason] = useState("");
  const [roleTarget, setRoleTarget] = useState<U | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  const setStat = useAction((v: { id: string; status: "ACTIVE" | "SUSPENDED"; reason?: string }) => api.patch(`/admin/users/${v.id}`, { status: v.status, reason: v.reason }), {
    success: "Account updated",
    invalidate: [["admin"]],
    onSuccess: () => { setSuspending(null); setReason(""); },
  });
  const setRoles = useAction((v: { id: string; roles: string[] }) => api.put(`/admin/users/${v.id}/roles`, { roles: v.roles }), { success: "Roles updated", invalidate: [["admin"]], onSuccess: () => setRoleTarget(null) });

  return (
    <div>
      <PageHeader title="Users" description="Suspensions and role changes take effect immediately and are audit-logged." />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden /><Input className="pl-9" placeholder="Search username, name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></Select>
      </div>
      {list.isLoading ? <Skeleton className="h-64" /> : list.isError ? <ErrorState message="Couldn't load users." onRetry={() => list.refetch()} /> : !list.data!.data.length ? <EmptyState title="No users found" /> : (
        <>
          <Table>
            <thead><tr><Th>User</Th><Th>Roles</Th><Th>Status</Th><Th>Joined</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {list.data!.data.map((u) => (
                <tr key={u.id}>
                  <Td><p className="font-medium">{u.displayName ?? u.username}</p><p className="text-xs text-muted">@{u.username} · {u.email}</p></Td>
                  <Td><div className="flex max-w-xs flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone={r === "SUPER_ADMIN" ? "silver" : "neutral"}>{ROLE_LABELS[r] ?? r}</Badge>)}</div></Td>
                  <Td><Badge tone={statusTone(u.status)}>{u.status.toLowerCase()}</Badge></Td>
                  <Td className="text-muted">{formatDate(u.createdAt)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-2">
                      {can("admin:roles") && <Button size="sm" variant="secondary" onClick={() => { setRoleTarget(u); setPicked(u.roles.filter((r) => r !== "PLAYER")); }}>Roles</Button>}
                      {u.id !== me?.id && (u.status === "ACTIVE" ? <Button size="sm" variant="danger" onClick={() => setSuspending(u)}>Suspend</Button> : <Button size="sm" variant="secondary" loading={setStat.isPending && setStat.variables?.id === u.id} onClick={() => setStat.mutate({ id: u.id, status: "ACTIVE" })}>Reactivate</Button>)}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data!.meta.total} onPage={setPage} />
        </>
      )}

      <Modal open={!!suspending} onOpenChange={(o) => !o && setSuspending(null)} title={`Suspend @${suspending?.username}?`} description="They're signed out of protected actions immediately. A reason is required and recorded.">
        <Field label="Reason" htmlFor="sus-reason"><Textarea id="sus-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="min-h-20" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setSuspending(null)}>Cancel</Button>
          <Button variant="danger" disabled={reason.trim().length < 3} loading={setStat.isPending} onClick={() => suspending && setStat.mutate({ id: suspending.id, status: "SUSPENDED", reason: reason.trim() })}>Suspend account</Button>
        </div>
      </Modal>

      <Modal open={!!roleTarget} onOpenChange={(o) => !o && setRoleTarget(null)} title={`Roles for @${roleTarget?.username}`} description="Everyone keeps the Player role. Only super administrators can grant Super Administrator.">
        <div className="space-y-2">
          {Object.entries(ROLE_LABELS).filter(([k]) => k !== "PLAYER").map(([k, label]) => (
            <label key={k} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={picked.includes(k)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, k] : p.filter((x) => x !== k)))} />{label}
            </label>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRoleTarget(null)}>Cancel</Button>
          <Button loading={setRoles.isPending} onClick={() => roleTarget && setRoles.mutate({ id: roleTarget.id, roles: picked })}>Save roles</Button>
        </div>
      </Modal>
    </div>
  );
}
