import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useGet } from "@/lib/hooks";

type Row = { id: string; slug: string; title: string; summary: string; category: string; body: string; status: string };

export default function AcademyManage() {
  const q = useGet<Row[]>(["academy", "manage"], "/academy/manage/list");
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const toggle = useAction((v: { id: string; a: "publish" | "unpublish" }) => api.post(`/academy/${v.id}/${v.a}`), { success: "Updated", invalidate: [["academy"]] });
  return (
    <div>
      <PageHeader title="Academy articles" description="Write guides in plain text. Use '## Heading' for sections, '- ' for lists and **bold** for emphasis." actions={<Button onClick={() => setEdit("new")}>New article</Button>} />
      {q.isLoading ? <Skeleton className="h-32" /> : q.isError ? <ErrorState message="Couldn't load articles." onRetry={() => q.refetch()} /> : !q.data!.length ? <EmptyState title="No articles yet" action={<Button onClick={() => setEdit("new")}>Write the first one</Button>} /> : (
        <div className="space-y-3">{q.data!.map((a) => (
          <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><Link to={`/academy/${a.slug}`} className="font-medium hover:underline">{a.title}</Link><p className="text-sm text-muted">{a.category}</p></div>
            <div className="flex items-center gap-2"><Badge tone={statusTone(a.status)}>{a.status.toLowerCase()}</Badge><Button size="sm" variant="secondary" onClick={() => setEdit(a)}>Edit</Button><Button size="sm" onClick={() => toggle.mutate({ id: a.id, a: a.status === "PUBLISHED" ? "unpublish" : "publish" })}>{a.status === "PUBLISHED" ? "Unpublish" : "Publish"}</Button></div>
          </Card>))}
        </div>
      )}
      {edit && <Editor row={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Editor({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const [f, setF] = useState({ title: row?.title ?? "", summary: row?.summary ?? "", category: row?.category ?? "", body: row?.body ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = useAction(() => (row ? api.patch(`/academy/${row.id}`, f) : api.post("/academy", f)), { success: "Saved", invalidate: [["academy"]], onSuccess: onClose });
  function submit() {
    setErr(null);
    if (f.title.trim().length < 5) return setErr("The title needs at least 5 characters.");
    if (f.summary.trim().length < 10) return setErr("Add a one-sentence summary (10+ characters).");
    if (!f.category.trim()) return setErr("Add a category, e.g. Strategy or Careers.");
    if (f.body.trim().length < 100) return setErr("The article needs at least 100 characters.");
    save.mutate(undefined);
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={row ? "Edit article" : "New article"} description="Saved as a draft until you publish it." wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Title"><Input value={f.title} onChange={set("title")} maxLength={140} /></Field><Field label="Category"><Input value={f.category} onChange={set("category")} maxLength={40} /></Field></div>
        <Field label="Summary"><Input value={f.summary} onChange={set("summary")} maxLength={300} /></Field>
        <Field label="Article"><Textarea rows={12} value={f.body} onChange={set("body")} /></Field>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={submit}>Save</Button></div>
      </div>
    </Modal>
  );
}
