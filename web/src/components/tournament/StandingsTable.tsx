import { EmptyState, Table, Td, Th } from "@/components/ui";
import type { StandingRow } from "@/lib/types";

export function StandingsTable({ rows, verifiedMatches }: { rows: StandingRow[]; verifiedMatches: number }) {
  if (rows.length === 0) return <EmptyState title="No standings yet" description="Standings appear once teams are approved and results are verified." />;
  return (
    <div>
      <p className="mb-3 text-sm text-muted">Based on {verifiedMatches} verified match{verifiedMatches === 1 ? "" : "es"}. Only organizer-verified results count.</p>
      <Table>
        <thead>
          <tr><Th>Rank</Th><Th>Team / player</Th><Th className="text-right">Matches</Th><Th className="text-right">Booyahs</Th><Th className="text-right">Kills</Th><Th className="text-right">Points</Th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.registrationId}>
              <Td className="w-16 font-semibold tabular-nums">{r.rank}</Td>
              <Td className="font-medium">{r.displayName}{r.teamTag && <span className="ml-2 text-xs text-faint">[{r.teamTag}]</span>}</Td>
              <Td className="text-right tabular-nums text-muted">{r.matchesPlayed}</Td>
              <Td className="text-right tabular-nums">{r.booyahs}</Td>
              <Td className="text-right tabular-nums">{r.totalKills}</Td>
              <Td className="text-right font-semibold tabular-nums">{r.totalPoints}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
