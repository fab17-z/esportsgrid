import { Award, BadgeCheck, MapPin, ShieldCheck, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { ConnectButton } from "@/components/network/Buttons";
import { StatusBadge } from "@/components/shared";
import { Avatar, Badge, Card, Stat } from "@/components/ui";
import { ReportButton } from "@/components/safety/ReportButton";
import type { Identity, TrustRecord } from "@/lib/identity-types";
import { formatDate } from "@/lib/utils";

const levelTone = (l: string) => (l === "Trusted" ? "green" : l === "Established" ? "blue" : "neutral");

export function TrustSummary({ trust }: { trust: NonNullable<Identity["trust"]> }) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-4xl font-semibold tabular-nums">{trust.score}<span className="text-lg text-faint"> / 100</span></p>
          <p className="mt-1 text-sm text-muted">Trust score</p>
        </div>
        <Badge tone={levelTone(trust.level)}>{trust.level}</Badge>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-elevated" role="progressbar" aria-valuenow={trust.score} aria-valuemin={0} aria-valuemax={100} aria-label="Trust score">
        <div className="h-full rounded-full bg-gradient-to-r from-primary to-secondary" style={{ width: `${trust.score}%` }} />
      </div>
      <ul className="mt-4 space-y-2.5 text-sm">
        {trust.breakdown.map((i) => (
          <li key={i.key}>
            <div className="flex justify-between"><span>{i.label}</span><span className="tabular-nums text-muted">{i.points}/{i.max}</span></div>
            <p className="text-xs text-faint">{i.detail}</p>
          </li>
        ))}
        {trust.penalty.points > 0 && <li className="text-danger"><div className="flex justify-between"><span>Public warnings</span><span className="tabular-nums">-{trust.penalty.points}</span></div><p className="text-xs">{trust.penalty.detail}</p></li>}
      </ul>
    </div>
  );
}

export function RecordList({ records, empty }: { records: TrustRecord[]; empty: string }) {
  if (records.length === 0) return <p className="text-sm text-faint">{empty}</p>;
  return (
    <ul className="space-y-3 text-sm">
      {records.map((r) => (
        <li key={r.id} className="rounded-lg border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={r.kind === "ENDORSEMENT" ? "green" : r.kind === "WARNING" ? "amber" : "red"}>{r.kind.toLowerCase()}</Badge>
            {r.visibility === "PRIVATE" && <Badge>private</Badge>}
            <span className="font-medium">{r.title}</span>
          </div>
          {r.body && <p className="mt-1.5 text-muted">{r.body}</p>}
          <p className="mt-1 text-xs text-faint">{r.organizationName ? `${r.organizationName} · ` : ""}{formatDate(r.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

/** Public player/identity view shared by /id/:key and /players/:username. */
export function IdentityView({ p }: { p: Identity }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Card className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <Avatar name={p.displayName} className="size-20 text-xl" />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-4xl font-extrabold">
            {p.displayName}
            {p.verificationStatus === "VERIFIED" && <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success"><BadgeCheck className="size-3.5" aria-hidden />Verified</span>}
          </h1>
          <p className="text-muted">@{p.username} · <span className="font-mono text-xs tracking-wider">{p.esportsId}</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            {p.preferredRole && <Badge tone="blue">{p.preferredRole}</Badge>}
            {(p.city || p.country) && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{[p.city, p.country].filter(Boolean).join(", ")}</span>}
            <span>Member since {formatDate(p.memberSince)}</span>
          </div>
          {p.bio && <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">{p.bio}</p>}
          {!p.isSelf && <div className="mt-3 flex flex-wrap items-center gap-2"><ConnectButton username={p.username} /><ReportButton target={{ username: p.username }} /></div>}
        </div>
      </Card>

      {p.riskWarnings && p.riskWarnings.length > 0 && (
        <div role="alert" className="mt-6 rounded-card border border-danger/40 bg-danger/10 p-4 text-sm">
          <p className="font-semibold text-danger">Moderator warning</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">{p.riskWarnings.map((w) => <li key={w.id}>{w.message}</li>)}</ul>
        </div>
      )}

      {p.stats && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Tournaments" value={p.stats.tournaments} />
          <Stat label="Matches" value={p.stats.matches} />
          <Stat label="Kills" value={p.stats.kills} />
          <Stat label="Booyahs" value={p.stats.booyahs} />
          <Stat label="Avg place" value={p.stats.matches ? p.stats.avgPlacement : "-"} />
        </div>
      )}
      {p.stats && <p className="mt-2 text-xs text-faint">Statistics come from organizer-verified results only. Squad and duo totals are credited to every rostered player.</p>}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {p.trust && (
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary-hover" aria-hidden />Trust Passport</h2>
            <TrustSummary trust={p.trust} />
            <h3 className="mb-2 mt-5 text-sm font-medium">Records</h3>
            <RecordList records={p.trust.records} empty="No public records." />
          </Card>
        )}
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Award className="size-4 text-primary-hover" aria-hidden />Verified achievements</h2>
            {p.achievements === null ? <p className="text-sm text-faint">This player keeps achievements private.</p> : p.achievements.length === 0 ? <p className="text-sm text-faint">No verified achievements yet.</p> : (
              <ul className="space-y-2 text-sm">{p.achievements.map((a) => <li key={a.id} className="flex items-start gap-2"><Trophy className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /><div><p className="font-medium">{a.title}</p><p className="text-xs text-faint">{a.kind.toLowerCase()} · {formatDate(a.createdAt)}</p></div></li>)}</ul>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Game accounts</h2>
            {p.gameAccounts.length === 0 ? <p className="text-sm text-faint">No linked accounts.</p> : (
              <ul className="space-y-2 text-sm">{p.gameAccounts.map((g) => <li key={g.id} className="flex justify-between gap-3"><span>{g.inGameName}</span><span className="font-mono text-xs text-muted">{g.uid}</span></li>)}</ul>
            )}
          </Card>
          {p.teams && (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Team history</h2>
              {p.teams.length === 0 ? <p className="text-sm text-faint">No teams yet.</p> : (
                <ul className="space-y-2 text-sm">{p.teams.map((t, i) => <li key={i} className="flex justify-between"><span>{t.name} <span className="text-faint">[{t.tag}]</span></span><span className="text-muted">{t.role.toLowerCase()}{t.leftAt ? " · left" : ""}</span></li>)}</ul>
              )}
            </Card>
          )}
        </div>
        {p.stats && (
          <Card className="p-5 md:col-span-2">
            <h2 className="mb-3 font-semibold">Tournament history</h2>
            {p.stats.history.length === 0 ? <p className="text-sm text-faint">No approved tournaments yet.</p> : (
              <ul className="divide-y divide-line text-sm">
                {p.stats.history.map((t) => (
                  <li key={t.slug} className="flex items-center justify-between gap-3 py-2.5">
                    <Link to={`/tournaments/${t.slug}`} className="font-medium hover:underline">{t.title}</Link>
                    <span className="flex items-center gap-3 text-muted">{t.rank ? <span>#{t.rank} · {t.totalPoints} pts</span> : null}<StatusBadge status={t.status} /></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
