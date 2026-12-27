import { zodResolver } from "@hookform/resolvers/zod";
import { Users } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Badge, Button, Card, EmptyState, ErrorState, Field, FormInput, Modal, PageHeader, Skeleton, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";
import { useAction, useGet } from "@/lib/hooks";
import type { TeamListItem } from "@/lib/types";

const schema = z.object({
  name: z.string().trim().min(3, "At least 3 characters").max(60),
  tag: z.string().trim().regex(/^[A-Za-z0-9]{2,6}$/, "2–6 letters or numbers"),
  description: z.string().trim().max(500),
});
type Values = z.infer<typeof schema>;

export default function MyTeams() {
  const teams = useGet<TeamListItem[]>(["teams", "mine"], "/teams/mine");
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PageHeader title="My teams" description="Teams you captain or play for." actions={<Button onClick={() => setOpen(true)}>Create team</Button>} />
      {teams.isLoading ? <Skeleton className="h-40" /> : teams.isError ? <ErrorState message="Couldn't load your teams." onRetry={() => teams.refetch()} /> : !teams.data!.length ? (
        <EmptyState title="You're not on a team yet" description="Create a team and invite your squad, or accept an invitation from your dashboard." icon={<Users className="size-8" />} action={<Button onClick={() => setOpen(true)}>Create your first team</Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.data!.map((t) => (
            <Link key={t.id} to={`/teams/${t.id}`} className="rounded-card">
              <Card className="h-full p-5 transition-colors hover:border-line-strong">
                <div className="flex items-start justify-between"><h2 className="font-semibold">{t.name}</h2><Badge tone="silver">{t.tag}</Badge></div>
                <p className="mt-3 text-sm text-muted">{t.memberCount} player{t.memberCount === 1 ? "" : "s"}</p>
                <div className="mt-3 flex gap-2"><Badge tone={t.myRole === "CAPTAIN" ? "blue" : "neutral"}>{t.myRole?.toLowerCase()}</Badge>{t.isRecruiting && <Badge tone="green">Recruiting</Badge>}</div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <CreateTeamModal open={open} onOpenChange={setOpen} />
    </div>
  );
}

function CreateTeamModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "", tag: "", description: "" } });
  const create = useAction((v: Values) => api.post<{ id: string }>("/teams", { ...v, description: v.description || null }), {
    success: "Team created — you're the captain",
    invalidate: [["teams"]],
    onSuccess: async (r) => {
      await refresh();
      onOpenChange(false);
      form.reset();
      navigate(`/teams/${r.data.id}`);
    },
  });
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Create a team" description="You'll be the captain and can invite players by username.">
      <form onSubmit={form.handleSubmit((v) => create.mutate(v, { onError: (e) => applyApiErrors(e, form.setError) }))} className="space-y-4" noValidate>
        <FormInput label="Team name" error={form.formState.errors.name?.message} {...form.register("name")} />
        <FormInput label="Tag" hint="Short identifier shown in standings, e.g. RSH" error={form.formState.errors.tag?.message} {...form.register("tag")} />
        <Field label="Description (optional)" htmlFor="team-desc" error={form.formState.errors.description?.message}><Textarea id="team-desc" {...form.register("description")} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" loading={create.isPending}>Create team</Button></div>
      </form>
    </Modal>
  );
}
