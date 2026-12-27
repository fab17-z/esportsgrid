import { BadgeCheck, Copy, Download, ExternalLink, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/shared";
import { Button, Card, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { useGet } from "@/lib/hooks";
import type { Identity } from "@/lib/identity-types";

export default function IdentityCard() {
  const q = useGet<Identity>(["identity", "me"], "/identity/me");
  const [qr, setQr] = useState<string | null>(null);
  const url = q.data ? `${window.location.origin}/id/${q.data.esportsId}` : "";

  useEffect(() => {
    if (!url) return;
    QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M", color: { dark: "#0a0b0f", light: "#ffffff" } }).then(setQr).catch(() => setQr(null));
  }, [url]);

  if (q.isLoading) return <Skeleton className="h-96" />;
  if (q.isError || !q.data) return <ErrorState message="Couldn't load your identity card." onRetry={() => q.refetch()} />;
  const p = q.data;

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: `${p.displayName} on EsportsGrid`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      /* user cancelled */
    }
  }
  const copy = () => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy. Select the link and copy it manually."));

  return (
    <div>
      <PageHeader title="Identity card" description="Your Universal Esports ID. Anyone who scans the QR code sees your verified public profile." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="rounded-2xl bg-gradient-to-br from-primary/60 via-secondary/50 to-surface p-px">
          <div className="rounded-2xl bg-surface p-6">
            <div className="flex items-center justify-between"><Logo /><span className="text-xs uppercase tracking-[0.2em] text-faint">Esports ID</span></div>
            <div className="mt-6 flex items-center gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-xl font-semibold">{p.displayName}{p.verificationStatus === "VERIFIED" && <BadgeCheck className="size-5 shrink-0 text-primary-hover" aria-label="Verified" />}</p>
                <p className="truncate text-sm text-muted">@{p.username}{p.preferredRole ? ` · ${p.preferredRole}` : ""}</p>
              </div>
            </div>
            <div className="mx-auto mt-6 w-fit rounded-xl bg-white p-3">
              {qr ? <img src={qr} alt={`QR code linking to the public profile of ${p.displayName}`} className="size-56" /> : <Skeleton className="size-56" />}
            </div>
            <p className="mt-5 text-center font-mono text-lg tracking-[0.25em]">{p.esportsId}</p>
            <p className="mt-1 text-center text-xs text-faint">Scan to verify · {url.replace(/^https?:\/\//, "")}</p>
          </div>
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold">Share your identity</h2>
            <p className="mt-1 text-sm text-muted">The public page shows only what your privacy settings allow. Game UIDs are always masked to everyone else.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={share}><Share2 className="size-4" />Share</Button>
              <Button variant="secondary" onClick={copy}><Copy className="size-4" />Copy link</Button>
              {qr && <a href={qr} download={`esportsgrid-${p.esportsId}.png`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-elevated px-4 text-sm font-medium hover:border-faint"><Download className="size-4" />Download QR</a>}
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm text-muted hover:text-fg"><ExternalLink className="size-4" />Open public page</a>
            </div>
          </Card>
          <Card className="p-5 text-sm text-muted">
            <p><span className="font-medium text-fg">Verification:</span> {p.verificationStatus === "VERIFIED" ? "Your account is verified by the platform." : "Not verified yet. Request verification from your Trust Passport."}</p>
            <p className="mt-2">Your Esports ID never changes, even if you change your username.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
