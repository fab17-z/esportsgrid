import { CheckCircle2, Circle } from "lucide-react";
import { Badge, Card } from "@/components/ui";

const phases = [
  { n: 1, title: "Foundation", state: "live", items: ["Accounts, roles and backend authorization", "Player profiles and Free Fire UIDs", "Teams, invitations, organizations", "Tournaments, registration, matches, verified results, leaderboards", "Notifications, admin dashboard, audit logs"] },
  { n: 2, title: "Identity & trust", state: "live", items: ["Universal Esports ID and QR identity card", "Achievement vault", "Trust Passport and verification workflows"] },
  { n: 3, title: "Network & recruitment", state: "live", items: ["Recruitment listings and open tryouts", "Follows and connections", "Availability calendar"] },
  { n: 4, title: "Contracts & disputes", state: "live", items: ["Digital agreements with consent records", "Evidence-based disputes, appeals and moderation", "Scam and risk warnings"] },
  { n: 5, title: "Marketplaces", state: "live", items: ["Listings, orders, bookings and reviews", "Payments and delivery are recorded, not processed by EsportsGrid"] },
  { n: 6, title: "Advanced management", state: "live", items: ["Organization staff and analytics", "Career Academy", "Prize payment records"] },
  { n: 7, title: "Still to come", state: "planned", items: ["Bangla interface", "Player rankings and reliability scoring", "Two-step login and email verification", "Payment integration"] },
];

export default function Roadmap({ focus }: { focus?: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="text-5xl font-extrabold">{focus ? `${focus} are coming` : "Roadmap"}</h1>
      <p className="mt-3 text-muted">{focus ? `${focus} aren't available yet. ` : ""}We ship in phases and label what's real. Dates aren't promised; order is.</p>
      <ol className="mt-8 space-y-4">
        {phases.map((p) => (
          <li key={p.n}>
            <Card className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-semibold">{p.state === "live" ? <CheckCircle2 className="size-5 text-success" aria-hidden /> : <Circle className="size-5 text-faint" aria-hidden />}Phase {p.n} · {p.title}</h2>
                <Badge tone={p.state === "live" ? "green" : "neutral"}>{p.state === "live" ? "Available" : "Planned"}</Badge>
              </div>
              <ul className="mt-3 list-disc space-y-1 pl-9 text-sm text-muted">{p.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}
