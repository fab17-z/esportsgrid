import { useGet } from "@/lib/hooks";

/** Site-wide notice set by an administrator under Platform → Settings. */
export function Announcement() {
  const q = useGet<{ announcement: string | null }>(["settings", "public"], "/settings/public");
  if (!q.data?.announcement) return null;
  return <div role="status" className="border-b border-warning/30 bg-warning/10 px-4 py-2 text-center text-sm text-fg">{q.data.announcement}</div>;
}
