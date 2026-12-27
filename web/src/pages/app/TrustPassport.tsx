import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { RecordList, TrustSummary } from "@/components/identity/IdentityView";
import { Badge, Button, Card, ErrorState, Field, FormInput, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { applyApiErrors } from "@/lib/forms";
import { useAction, useGet } from "@/lib/hooks";
import type { Identity, VerificationRequest } from "@/lib/identity-types";
import { formatDate } from "@/lib/utils";

const KIND_LABEL = { PLAYER: "Player identity", SELLER: "Marketplace seller", COACH: "Coach / service provider" } as const;
const schema = z.object({
  kind: z.enum(["PLAYER", "SELLER", "COACH"]),
  note: z.string().trim().min(10, "Tell us a little more (10+ characters)").max(1000),
  evidenceUrl: z.string().trim().url("Enter a full link starting with https://").or(z.literal("")),
});
type Values = z.infer<typeof schema>;

export default function TrustPassport() {
  const me = useGet<Identity>(["identity", "me"], "/identity/me");
  const reqs = useGet<VerificationRequest[]>(["verification", "mine"], "/verification-requests/mine");
  const [open, setOpen] = useState(false);
  if (me.isLoading) return <Skeleton className="h-96" />;
  if (me.isError || !me.data) return <ErrorState message="Couldn't load your Trust Passport." onRetry={() => me.refetch()} />;
  const t = me.data.trust!;
  return (
    <div>
      <PageHeader title="Trust Passport" description="A transparent record of your reliability. Every point below is explained, and only verified data counts." actions={<Button onClick={() => setOpen(true)}><ShieldCheck className="size-4" />Request verification</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5"><TrustSummary trust={t} /></Card>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Your records</h2>
            <RecordList records={t.records} empty="No endorsements or disciplinary records." />
            <p className="mt-3 text-xs text-faint">Private records are visible only to you and platform moderators and do not change your public score. Public warnings reduce it.</p>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Verification requests</h2>
            {reqs.isLoading ? <Skeleton className="h-16" /> : !reqs.data?.length ? <p className="text-sm text-faint">No requests yet.</p> : (
              <ul className="space-y-3 text-sm">{reqs.data.map((r) => (
                <li key={r.id}><div className="flex items-center justify-between gap-2"><span className="font-medium">{KIND_LABEL[r.kind]}</span><Badge tone={statusTone(r.status)}>{r.status.toLowerCase()}</Badge></div><p className="text-xs text-faint">{formatDate(r.createdAt)}{r.reviewNote ? ` · ${r.reviewNote}` : ""}</p></li>
              ))}</ul>
            )}
          </Card>
        </div>
      </div>
      <RequestModal open={open} onOpenChange={setOpen} />
    </div>
  );
}

function RequestModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { kind: "PLAYER", note: "", evidenceUrl: "" } });
  const send = useAction((v: Values) => api.post("/verification-requests", { ...v, evidenceUrl: v.evidenceUrl || undefined }), {
    success: "Request sent. A moderator will review it.",
    invalidate: [["verification"]],
    onSuccess: () => { onOpenChange(false); form.reset(); },
  });
  const e = form.formState.errors;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Request verification" description="Player verification confirms you are a real person. Seller and coach verification unlock those marketplace roles.">
      <form className="space-y-4" onSubmit={form.handleSubmit((v) => send.mutateAsync(v).catch((err) => { applyApiErrors(err, form.setError); }))} noValidate>
        <Field label="What do you want verified?" htmlFor="vk"><Select id="vk" {...form.register("kind")}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="About you" htmlFor="vn" error={e.note?.message} hint="Who you are, and how moderators can confirm it."><Textarea id="vn" {...form.register("note")} /></Field>
        <FormInput label="Link to supporting proof (optional)" error={e.evidenceUrl?.message} {...form.register("evidenceUrl")} />
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" loading={send.isPending}>Send request</Button></div>
      </form>
    </Modal>
  );
}
