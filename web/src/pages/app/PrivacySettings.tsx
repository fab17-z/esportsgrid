import { Card, PageHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction } from "@/lib/hooks";

type Key = "isPublic" | "lookingForTeam" | "showStats" | "showAchievements" | "showTeamHistory" | "showTrust";
const OPTIONS: { key: Key; label: string; hint: string }[] = [
  { key: "isPublic", label: "Public profile", hint: "When off, only you and moderators can open your profile or Esports ID page." },
  { key: "lookingForTeam", label: "Looking for a team", hint: "Show a badge in player discovery and appear in recruiter recommendations." },
  { key: "showStats", label: "Show statistics and tournament history", hint: "Verified match statistics on your public profile." },
  { key: "showAchievements", label: "Show verified achievements", hint: "Placements, awards and certificates." },
  { key: "showTeamHistory", label: "Show team history", hint: "Teams you play or played for." },
  { key: "showTrust", label: "Show Trust Passport", hint: "Trust score and public records. Private records are never shown to others." },
];

export default function PrivacySettings() {
  const { user, refresh } = useAuth();
  const toggle = useAction((v: { key: Key; value: boolean }) => api.patch("/users/me/profile", { [v.key]: v.value }), { success: "Privacy updated", onSuccess: () => void refresh() });
  const profile = user?.profile as unknown as Record<Key, boolean> | null | undefined;
  return (
    <div>
      <PageHeader title="Privacy settings" description="You decide what other people can see. Game UIDs are always masked to everyone except tournament organizers." />
      {!profile ? <Skeleton className="h-64" /> : (
        <Card className="divide-y divide-line">
          {OPTIONS.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-start justify-between gap-4 p-5">
              <span><span className="block font-medium">{o.label}</span><span className="block text-sm text-muted">{o.hint}</span></span>
              <input type="checkbox" role="switch" className="mt-1 size-5 shrink-0" checked={!!profile[o.key]} disabled={toggle.isPending} onChange={(e) => toggle.mutate({ key: o.key, value: e.target.checked })} />
            </label>
          ))}
        </Card>
      )}
    </div>
  );
}
