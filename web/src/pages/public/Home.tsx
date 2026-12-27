import { ArrowRight, BadgeCheck, Briefcase, Handshake, Network, ShoppingBag, Trophy, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { SectionHeading, StatusBadge, TournamentCard } from "@/components/shared";
import { Button, CardSkeletons, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useGet, usePaged } from "@/lib/hooks";
import type { TournamentListItem } from "@/lib/types";
import { FORMAT_LABEL, formatBDT, formatDateTime } from "@/lib/utils";

type Ranked = { rank: number; teamId: string; name: string; tag: string; booyahs: number; totalKills: number; totalPoints: number };

const systems: { icon: LucideIcon; title: string; body: string; to: string }[] = [
  { icon: Trophy, title: "Tournaments", body: "Rooms, results and verified standings with configurable Free Fire scoring.", to: "/tournaments" },
  { icon: BadgeCheck, title: "Identity & trust", body: "Esports ID, QR identity card, achievement vault and Trust Passport.", to: "/players" },
  { icon: Network, title: "Recruitment", body: "Player discovery, tryouts, listings and availability.", to: "/recruitment" },
  { icon: Briefcase, title: "Organizations", body: "Staff, teams, analytics and verification for your org.", to: "/organizations" },
  { icon: Handshake, title: "Agreements & disputes", body: "Digital agreements, evidence-based disputes and scam warnings.", to: "/about" },
  { icon: ShoppingBag, title: "Marketplace", body: "Top-ups, coaching, sponsorships and event crew listings.", to: "/market" },
];

const steps = [
  ["Create your identity", "Sign up, set your role and link your Free Fire UID."],
  ["Form a squad", "Create a team, invite players, keep your roster in one place."],
  ["Register", "Pick a tournament, submit your lineup and UIDs, wait for approval."],
  ["Play and get ranked", "Join rooms, organizers verify results, standings update."],
];

/** The hero's "match centre": the first tournament the API returns, never placeholder data. */
function Featured({ t }: { t: TournamentListItem }) {
  return (
    <Link to={`/tournaments/${t.slug}`} className="cut group block bg-primary p-px">
      <div className="cut bg-card p-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Featured event</p>
          <StatusBadge status={t.status} />
        </div>
        <h2 className="mt-5 text-4xl font-extrabold">{t.title}</h2>
        <p className="mt-2 text-sm text-muted">{t.organizationName ?? t.organizerName} · {FORMAT_LABEL[t.format]}</p>
        <p className="mt-6 text-xs uppercase tracking-wider text-faint">Prize pool</p>
        <p className="font-display text-6xl font-extrabold tabular-nums text-primary-hover">{t.prizePoolBdt ? formatBDT(t.prizePoolBdt) : "—"}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
          <div><dt className="text-xs text-faint">Slots filled</dt><dd className="font-semibold tabular-nums">{t.registered}/{t.maxParticipants}</dd></div>
          <div><dt className="text-xs text-faint">Starts</dt><dd className="font-semibold">{formatDateTime(t.startsAt)}</dd></div>
        </dl>
        <p className="mt-5 flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wider group-hover:text-primary-hover">View event <ArrowRight className="size-4" aria-hidden /></p>
      </div>
    </Link>
  );
}

export default function Home() {
  const { user } = useAuth();
  const live = usePaged<TournamentListItem>(["tournaments", "home"], "/tournaments?pageSize=3");
  const board = useGet<Ranked[]>(["leaderboard", "teams"], "/leaderboards/teams");
  const featured = live.data?.data[0];
  const top = board.data?.slice(0, 5) ?? [];

  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div className="stripes pointer-events-none absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[38%] bg-gradient-to-b from-primary/25 to-primary/5 [clip-path:polygon(35%_0,100%_0,100%_100%,0_100%)] lg:block" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.35fr_1fr] lg:py-24">
          <div>
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.25em] text-muted"><span className="h-0.5 w-10 bg-primary" aria-hidden />Free Fire · Bangladesh</p>
            <h1 className="mt-5 text-6xl font-extrabold italic leading-[0.92] sm:text-8xl">
              Compete.<br />Connect.<br /><span className="text-primary">Build your legacy.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Verified player identities, team rosters and tournaments with transparent, auditable results.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg"><Link to={user ? "/dashboard" : "/register"}>{user ? "Open dashboard" : "Join the grid"} <ArrowRight className="size-4" /></Link></Button>
              <Button asChild variant="secondary" size="lg"><Link to="/tournaments">Browse tournaments</Link></Button>
            </div>
          </div>
          {live.isLoading ? <Skeleton className="h-96" /> : featured ? <Featured t={featured} /> : null}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading eyebrow="Match centre" title="Upcoming and live" action={<Link to="/tournaments" className="text-sm text-primary-hover hover:underline">All tournaments →</Link>} />
        <div className="mt-8">
          {live.isLoading ? (
            <CardSkeletons count={3} />
          ) : live.isError ? (
            <ErrorState message="Couldn't load tournaments." onRetry={() => live.refetch()} />
          ) : live.data!.data.length === 0 ? (
            <EmptyState title="No tournaments yet" description="Organizers can publish the first one in a couple of minutes." action={<Button asChild><Link to={user ? "/organizer" : "/register"}>{user ? "Run a tournament" : "Get started"}</Link></Button>} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{live.data!.data.map((t) => <TournamentCard key={t.id} t={t} />)}</div>
          )}
        </div>
      </section>

      {top.length > 0 && (
        <section className="border-y border-line bg-surface py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <SectionHeading eyebrow="Verified results only" title="Team standings" action={<Link to="/leaderboards" className="text-sm text-primary-hover hover:underline">Full leaderboard →</Link>} />
            <ol className="mt-4">
              {top.map((r) => (
                <li key={r.teamId} className="flex items-center gap-4 border-b border-line py-4 sm:gap-8">
                  <span className={`w-12 font-display text-5xl font-extrabold italic ${r.rank === 1 ? "text-primary" : "text-line-strong"}`}>{r.rank}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-2xl font-bold uppercase">{r.name}</span>
                    <span className="text-xs text-faint">[{r.tag}]</span>
                  </span>
                  <span className="hidden text-right text-sm text-muted sm:block">{r.booyahs} {r.booyahs === 1 ? "Booyah" : "Booyahs"} · {r.totalKills} {r.totalKills === 1 ? "kill" : "kills"}</span>
                  <span className="w-20 text-right"><span className="block font-display text-3xl font-bold tabular-nums">{r.totalPoints}</span><span className="text-[11px] uppercase tracking-wider text-faint">points</span></span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading eyebrow="The road in" title="From sign-up to standings" />
        <ol className="mt-8 grid gap-px bg-line md:grid-cols-4">
          {steps.map(([t, b], i) => (
            <li key={t} className="bg-bg py-6 md:px-5">
              <span className="font-display text-6xl font-extrabold italic text-primary">0{i + 1}</span>
              <h3 className="mt-3 font-display text-2xl font-bold uppercase">{t}</h3>
              <p className="mt-1 text-sm text-muted">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <SectionHeading eyebrow="One platform" title="Everything behind the roster" />
        <div className="mt-8 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {systems.map((s) => (
            <Link key={s.title} to={s.to} className="group bg-card p-6 transition-colors hover:bg-elevated">
              <s.icon className="size-7 text-primary-hover" aria-hidden />
              <h3 className="mt-4 font-display text-2xl font-bold uppercase group-hover:text-primary-hover">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="px-4 pb-20 sm:px-6">
        <div className="cut mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 bg-primary p-8 sm:p-12 md:flex-row md:items-center">
          <div>
            <h2 className="text-4xl font-extrabold italic sm:text-5xl">Running a tournament?</h2>
            <p className="mt-2 max-w-xl text-white">Register your organization, publish with your own scoring rules and keep every result verifiable.</p>
          </div>
          <Link to={user ? "/organization" : "/register"} className="cut shrink-0 bg-white px-7 py-3 font-display text-lg font-bold uppercase tracking-wider text-black hover:bg-silver">{user ? "Set up your organization" : "Start organizing"}</Link>
        </div>
      </section>
    </>
  );
}
