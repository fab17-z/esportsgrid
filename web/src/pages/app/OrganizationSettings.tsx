import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge, Button, Card, ErrorState, Field, FormInput, Modal, PageHeader, Skeleton, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";
import { useAction, useGet } from "@/lib/hooks";
import { OrgTools } from "@/components/OrgTools";
import type { OrgListItem } from "@/lib/types";

const schema = z.object({
  name: z.string().trim().min(3, "At least 3 characters").max(80),
  description: z.string().trim().max(1000),
  website: z.string().trim().max(300).refine((v) => v === "" || /^https?:\/\/.+\..+/.test(v), "Use a full URL like https://example.com"),
  contactEmail: z.string().trim().max(255).refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email"),
});
type Values = z.infer<typeof schema>;
type OrgDetail = OrgListItem & { website: string | null; contactEmail: string | null; verificationNote: string | null };

export default function OrganizationSettings() {
  const { refresh } = useAuth();
  const list = useGet<OrgListItem[]>(["orgs", "mine"], "/organizations?mine=true");
  const mine = list.data?.[0];
  const detail = useGet<OrgDetail>(["org", mine?.id], `/organizations/${mine?.id}`, { enabled: !!mine });
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [note, setNote] = useState("");
  const [noteErr, setNoteErr] = useState<string | null>(null);

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", description: "", website: "", contactEmail: "" } });
  useEffect(() => {
    if (detail.data) form.reset({ name: detail.data.name, description: detail.data.description ?? "", website: detail.data.website ?? "", contactEmail: detail.data.contactEmail ?? "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data]);

  const clean = (v: Values) => ({ ...v, description: v.description || null, website: v.website || null, contactEmail: v.contactEmail || null });
  const create = useAction((v: Values) => api.post("/organizations", clean(v)), { success: "Organization created — you can now run tournaments", invalidate: [["orgs"]], onSuccess: () => refresh() });
  const update = useAction((v: Values) => api.patch(`/organizations/${mine!.id}`, clean(v)), { success: "Organization updated", invalidate: [["orgs"], ["org", mine?.id]] });
  const verify = useAction((n: string) => api.post(`/organizations/${mine!.id}/verification`, { note: n }), { success: "Verification requested", invalidate: [["orgs"], ["org", mine?.id]], onSuccess: () => setVerifyOpen(false) });

  if (list.isLoading || (mine && detail.isLoading)) return <Skeleton className="h-64 max-w-2xl" />;
  if (list.isError) return <ErrorState message="Couldn't load your organization." onRetry={() => list.refetch()} />;

  const status = detail.data?.verificationStatus ?? "UNVERIFIED";
  const submit = form.handleSubmit((v) => (mine ? update : create).mutate(v, { onError: (e) => applyApiErrors(e, form.setError) }));

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title={mine ? "My organization" : "Register an organization"}
        description={mine ? "Your public organization profile." : "Organizations host tournaments and own teams. Creating one lets you publish tournaments."}
        actions={mine && <Button asChild variant="secondary"><Link to={`/organizations/${mine.slug}`}>View public page</Link></Button>}
      />
      {mine && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-sm">
            <ShieldCheck className={status === "VERIFIED" ? "size-5 text-success" : "size-5 text-faint"} aria-hidden />
            <span>Verification:</span>
            <Badge tone={status === "VERIFIED" ? "green" : status === "PENDING" ? "amber" : status === "REJECTED" ? "red" : "neutral"}>{status.toLowerCase()}</Badge>
          </div>
          {(status === "UNVERIFIED" || status === "REJECTED") && <Button size="sm" onClick={() => setVerifyOpen(true)}>Request verification</Button>}
          {status === "REJECTED" && detail.data?.verificationNote && <p className="w-full text-sm text-muted">Reviewer note: {detail.data.verificationNote}</p>}
        </Card>
      )}
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <FormInput label="Organization name" error={form.formState.errors.name?.message} {...form.register("name")} />
          <Field label="Description" htmlFor="org-desc" error={form.formState.errors.description?.message}><Textarea id="org-desc" {...form.register("description")} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput label="Website" placeholder="https://" error={form.formState.errors.website?.message} {...form.register("website")} />
            <FormInput label="Contact email" type="email" error={form.formState.errors.contactEmail?.message} {...form.register("contactEmail")} />
          </div>
          <div className="flex justify-end"><Button type="submit" loading={create.isPending || update.isPending} disabled={!!mine && !form.formState.isDirty}>{mine ? "Save changes" : "Create organization"}</Button></div>
        </form>
      </Card>

      {mine && <OrgTools orgId={mine.id} />}

      <Modal open={verifyOpen} onOpenChange={setVerifyOpen} title="Request verification" description="Tell reviewers who you are: past events, community links, social pages. A platform administrator reviews every request.">
        <Field label="About your organization" htmlFor="v-note" error={noteErr ?? undefined}><Textarea id="v-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setVerifyOpen(false)}>Cancel</Button>
          <Button loading={verify.isPending} onClick={() => (note.trim().length < 10 ? setNoteErr("Describe your organization (at least 10 characters)") : (setNoteErr(null), verify.mutate(note.trim())))}>Submit request</Button>
        </div>
      </Modal>
    </div>
  );
}
