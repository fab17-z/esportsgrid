import { zodResolver } from "@hookform/resolvers/zod";
import { Award } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, FormInput, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from "@/components/ui";
import { api } from "@/lib/api";
import { applyApiErrors } from "@/lib/forms";
import { useAction, useGet } from "@/lib/hooks";
import type { MyAchievement } from "@/lib/identity-types";
import { formatDate } from "@/lib/utils";

const schema = z.object({
  kind: z.enum(["CERTIFICATE", "AWARD", "RECOGNITION"]),
  title: z.string().trim().min(3, "At least 3 characters").max(120),
  description: z.string().trim().max(1000),
  evidenceUrl: z.string().trim().url("Enter a full link starting with https://").or(z.literal("")),
});
type Values = z.infer<typeof schema>;

export default function Achievements() {
  const q = useGet<MyAchievement[]>(["achievements", "mine"], "/achievements/me");
  const [open, setOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState<MyAchievement | null>(null);
  const remove = useAction((id: string) => api.del(`/achievements/${id}`), { success: "Claim withdrawn", invalidate: [["achievements"]], onSuccess: () => setWithdrawing(null) });
  return (
    <div>
      <PageHeader title="Achievement vault" description="Tournament placements and organizer awards are verified automatically. Other claims are reviewed by moderators." actions={<Button onClick={() => setOpen(true)}>Claim an achievement</Button>} />
      {q.isLoading ? <Skeleton className="h-40" /> : q.isError ? <ErrorState message="Couldn't load your achievements." onRetry={() => q.refetch()} /> : !q.data!.length ? (
        <EmptyState icon={<Award className="size-8" />} title="No achievements yet" description="Compete in tournaments to earn verified placements, or claim a certificate or award with a link to proof." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {q.data!.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex items-start justify-between gap-3"><h2 className="font-semibold">{a.title}</h2><Badge tone={statusTone(a.status)}>{a.status === "APPROVED" ? "Verified" : a.status.toLowerCase()}</Badge></div>
              <p className="mt-1 text-xs text-faint">{a.kind.toLowerCase()} · {formatDate(a.createdAt)}{a.tournamentSlug && <> · <Link className="hover:underline" to={`/tournaments/${a.tournamentSlug}`}>{a.tournamentTitle}</Link></>}</p>
              {a.description && <p className="mt-2 text-sm text-muted">{a.description}</p>}
              {a.reviewNote && <p className="mt-2 text-sm text-muted">Reviewer note: {a.reviewNote}</p>}
              {a.status === "PENDING" && <Button className="mt-3" size="sm" variant="ghost" onClick={() => setWithdrawing(a)}>Withdraw</Button>}
            </Card>
          ))}
        </div>
      )}
      <ClaimModal open={open} onOpenChange={setOpen} />
      <ConfirmDialog open={!!withdrawing} onOpenChange={(o) => !o && setWithdrawing(null)} title="Withdraw this claim?" description="It will be removed from the review queue." confirmLabel="Withdraw" danger loading={remove.isPending} onConfirm={() => withdrawing && remove.mutate(withdrawing.id)} />
    </div>
  );
}

function ClaimModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { kind: "CERTIFICATE", title: "", description: "", evidenceUrl: "" } });
  const claim = useAction((v: Values) => api.post("/achievements", { ...v, description: v.description || undefined, evidenceUrl: v.evidenceUrl || undefined }), {
    success: "Submitted for review",
    invalidate: [["achievements"]],
    onSuccess: () => { onOpenChange(false); form.reset(); },
  });
  const e = form.formState.errors;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Claim an achievement" description="A moderator will check your evidence before it appears on your public profile.">
      <form className="space-y-4" onSubmit={form.handleSubmit((v) => claim.mutateAsync(v).catch((err) => { applyApiErrors(err, form.setError); }))} noValidate>
        <Field label="Type" htmlFor="kind"><Select id="kind" {...form.register("kind")}><option value="CERTIFICATE">Certificate</option><option value="AWARD">Award</option><option value="RECOGNITION">Recognition</option></Select></Field>
        <FormInput label="Title" error={e.title?.message} {...form.register("title")} />
        <Field label="Details (optional)" htmlFor="desc" error={e.description?.message}><Textarea id="desc" {...form.register("description")} /></Field>
        <FormInput label="Link to proof (optional)" hint="Screenshot, certificate or announcement post" error={e.evidenceUrl?.message} {...form.register("evidenceUrl")} />
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" loading={claim.isPending}>Submit claim</Button></div>
      </form>
    </Modal>
  );
}
