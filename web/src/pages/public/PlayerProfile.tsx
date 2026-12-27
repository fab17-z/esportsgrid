import { useParams } from "react-router-dom";
import { IdentityView } from "@/components/identity/IdentityView";
import { ErrorState, Skeleton } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import type { Identity } from "@/lib/identity-types";

/** Serves both /players/:username and the QR verification route /id/:key. */
export default function PlayerProfile() {
  const { username, key } = useParams();
  const id = key ?? username ?? "";
  const q = useGet<Identity>(["identity", id], `/identity/${id}`);
  if (q.isLoading) return <div className="mx-auto max-w-4xl space-y-4 px-4 py-10"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  if (q.isError || !q.data) return <div className="mx-auto max-w-xl px-4 py-16"><ErrorState message="This player doesn't exist or their profile is private." /></div>;
  return <IdentityView p={q.data} />;
}
