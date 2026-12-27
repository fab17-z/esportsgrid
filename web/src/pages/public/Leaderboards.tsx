import { Link } from "react-router-dom";
import { Card, EmptyState, ErrorState, PageHeader, Skeleton, Table, Td, Th } from "@/components/ui";
import { useGet } from "@/lib/hooks";

type Row = { rank: number; teamId: string; name: string; tag: string; tournaments: number; matches: number; totalPoints: number; totalKills: number; booyahs: number };

export default function Leaderboards() {
  const q = useGet<Row[]>(["leaderboard", "teams"], "/leaderboards/teams");
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title="Team leaderboard" description="Cross-tournament ranking built only from organizer-verified results." />
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState message="Couldn't load the leaderboard." onRetry={() => q.refetch()} /> : q.data!.length === 0 ? (
        <EmptyState title="No ranked teams yet" description="Teams appear once an organizer verifies a match they played in." />
      ) : (
        <Table>
          <thead><tr><Th>Rank</Th><Th>Team</Th><Th className="text-right">Tournaments</Th><Th className="text-right">Matches</Th><Th className="text-right">Booyahs</Th><Th className="text-right">Kills</Th><Th className="text-right">Points</Th></tr></thead>
          <tbody>
            {q.data!.map((r) => (
              <tr key={r.teamId}>
                <Td className="w-16 font-semibold tabular-nums">{r.rank}</Td>
                <Td><Link to={`/teams/${r.teamId}`} className="font-medium hover:underline">{r.name}</Link> <span className="text-xs text-faint">[{r.tag}]</span></Td>
                <Td className="text-right tabular-nums text-muted">{r.tournaments}</Td>
                <Td className="text-right tabular-nums text-muted">{r.matches}</Td>
                <Td className="text-right tabular-nums">{r.booyahs}</Td>
                <Td className="text-right tabular-nums">{r.totalKills}</Td>
                <Td className="text-right font-semibold tabular-nums">{r.totalPoints}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Card className="mt-6 p-5">
        <h2 className="font-semibold">Ranking methodology</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          A team's score is the sum of points from every <strong className="text-fg">verified</strong> match result across all published tournaments (drafts and cancelled tournaments are excluded).
          Each tournament sets its own scoring rules, so points reflect each organizer's published rules. Ties are broken by Booyahs, then by kills. Top 50 teams are shown. Player rankings and reliability scoring arrive in a later phase.
        </p>
      </Card>
    </div>
  );
}
