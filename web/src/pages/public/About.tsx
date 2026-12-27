import { Link } from "react-router-dom";
import { Button, Card } from "@/components/ui";

export default function About() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="text-4xl font-extrabold sm:text-6xl">Built for competitive Free Fire — starting in Bangladesh</h1>
      <p className="mt-5 leading-relaxed text-muted">
        Grassroots esports runs on spreadsheets, chat groups and trust. EsportsGrid replaces that with one platform: player identities, teams, tournaments and results that anyone can verify.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          ["Transparent", "Scoring rules are published per tournament. Every result change is audit-logged."],
          ["Private by default", "Room credentials and UIDs are only shown to the people who need them."],
          ["Local first", "Built for Bangladesh: BDT prizes and Asia/Dhaka times from day one."],
        ].map(([t, b]) => <Card key={t} className="p-5"><h2 className="font-semibold">{t}</h2><p className="mt-1.5 text-sm text-muted">{b}</p></Card>)}
      </div>
      <p className="mt-8 text-sm leading-relaxed text-muted">
        EsportsGrid is not affiliated with Garena. Free Fire is a trademark of its respective owner. Prize payments are arranged by tournament organizers; EsportsGrid doesn't process payments in this release.
      </p>
      <div className="mt-8 flex gap-3"><Button asChild><Link to="/register">Join EsportsGrid</Link></Button><Button asChild variant="secondary"><Link to="/roadmap">See the roadmap</Link></Button></div>
    </div>
  );
}
