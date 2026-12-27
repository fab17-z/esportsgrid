import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, FormInput, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";
import { useAction, useGet } from "@/lib/hooks";
import type { GameAccount } from "@/lib/types";

const ROLES = ["Rusher", "Sniper", "Support", "Supporter", "Flanker", "In-game leader", "Scout"];

const profileSchema = z.object({
  displayName: z.string().trim().min(2, "At least 2 characters").max(80),
  bio: z.string().trim().max(500, "Max 500 characters"),
  city: z.string().trim().max(80),
  preferredRole: z.string().max(40),
  language: z.enum(["en", "bn"]),
  isPublic: z.boolean(),
});
type PValues = z.infer<typeof profileSchema>;

const accountSchema = z.object({
  inGameUid: z.string().trim().regex(/^\d{6,14}$/, "UID must be 6–14 digits"),
  inGameName: z.string().trim().min(1, "Enter your in-game name").max(60),
});
type AValues = z.infer<typeof accountSchema>;

export default function MyProfile() {
  const { user, refresh } = useAuth();
  const p = user!.profile!;
  const form = useForm<PValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: p.displayName, bio: p.bio ?? "", city: p.city ?? "", preferredRole: p.preferredRole ?? "", language: (p.language as "en" | "bn") ?? "en", isPublic: p.isPublic },
  });
  const [saving, setSaving] = useState(false);

  const onSave = form.handleSubmit(async (v) => {
    setSaving(true);
    try {
      await api.patch("/users/me/profile", { ...v, bio: v.bio || null, city: v.city || null, preferredRole: v.preferredRole || null });
      await refresh();
      form.reset(v);
      toast.success("Profile saved");
    } catch (e) {
      toast.error(applyApiErrors(e, form.setError));
    } finally {
      setSaving(false);
    }
  });

  const accounts = useGet<GameAccount[]>(["game-accounts"], "/users/me/game-accounts");
  const aForm = useForm<AValues>({ resolver: zodResolver(accountSchema), defaultValues: { inGameUid: "", inGameName: "" } });
  const add = useAction((v: AValues) => api.post("/users/me/game-accounts", v), { success: "Game account linked", invalidate: [["game-accounts"]], onSuccess: () => aForm.reset() });
  const [removing, setRemoving] = useState<GameAccount | null>(null);
  const remove = useAction((id: string) => api.del(`/users/me/game-accounts/${id}`), { success: "Account removed", invalidate: [["game-accounts"]], onSuccess: () => setRemoving(null) });

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title="My profile" description="Your public esports identity. UIDs and your email are never shown publicly." />

      <Card className="p-6">
        <form onSubmit={onSave} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput label="Display name" error={form.formState.errors.displayName?.message} {...form.register("displayName")} />
            <Field label="Username" hint="Usernames can't be changed yet."><input className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-muted" value={`@${user!.username}`} readOnly aria-readonly /></Field>
          </div>
          <Field label="Bio" error={form.formState.errors.bio?.message} htmlFor="bio"><Textarea id="bio" invalid={!!form.formState.errors.bio} {...form.register("bio")} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput label="City" placeholder="Rajshahi" error={form.formState.errors.city?.message} {...form.register("city")} />
            <Field label="Preferred role" htmlFor="role"><Select id="role" {...form.register("preferredRole")}><option value="">Not set</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="Language" htmlFor="lang" hint="Bangla interface is coming; your choice is saved."><Select id="lang" {...form.register("language")}><option value="en">English</option><option value="bn">বাংলা</option></Select></Field>
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" {...form.register("isPublic")} />
            <span><span className="font-medium">Public profile</span><br /><span className="text-muted">Let guests find you in Player Discovery and view your profile. Turn off to be visible only to yourself.</span></span>
          </label>
          <div className="flex items-center justify-between">
            <Badge tone={p.verificationStatus === "VERIFIED" ? "green" : "neutral"}>Identity: {p.verificationStatus.toLowerCase()}</Badge>
            <Button type="submit" loading={saving} disabled={!form.formState.isDirty}>Save changes</Button>
          </div>
        </form>
      </Card>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Free Fire accounts</h2>
        <p className="mb-4 text-sm text-muted">Tournament organizers use your UID to verify entries. Each UID can be linked to one EsportsGrid account.</p>
        {accounts.isLoading ? <Skeleton className="h-20" /> : !accounts.data?.length ? (
          <EmptyState title="No game account linked" description="Add your Free Fire UID below." />
        ) : (
          <div className="space-y-2">
            {accounts.data.map((a) => (
              <Card key={a.id} className="flex items-center justify-between p-4">
                <div><p className="font-medium">{a.inGameName} {a.isPrimary && <Badge tone="blue" className="ml-1">Primary</Badge>}</p><p className="font-mono text-xs text-muted">UID {a.inGameUid}</p></div>
                <Button variant="ghost" size="sm" aria-label={`Remove ${a.inGameName}`} onClick={() => setRemoving(a)}><Trash2 className="size-4" /></Button>
              </Card>
            ))}
          </div>
        )}
        <Card className="mt-4 p-5">
          <form onSubmit={aForm.handleSubmit((v) => add.mutate(v, { onError: (e) => applyApiErrors(e, aForm.setError) }))} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" noValidate>
            <FormInput label="Free Fire UID" inputMode="numeric" error={aForm.formState.errors.inGameUid?.message} {...aForm.register("inGameUid")} />
            <FormInput label="In-game name" error={aForm.formState.errors.inGameName?.message} {...aForm.register("inGameName")} />
            <Button type="submit" loading={add.isPending} className="sm:mb-0.5">Link account</Button>
          </form>
        </Card>
      </section>

      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Remove this game account?" description="Existing tournament registrations keep their submitted UID. You can link it again later." confirmLabel="Remove" danger loading={remove.isPending} onConfirm={() => removing && remove.mutate(removing.id)} />
    </div>
  );
}
