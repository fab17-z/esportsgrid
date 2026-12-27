import { motion } from "framer-motion";
import { CalendarClock, ShieldCheck, Trophy, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge, Card, statusTone } from "@/components/ui";
import type { TournamentListItem } from "@/lib/types";
import { FORMAT_LABEL, STATUS_LABEL, formatBDT, formatDateTime } from "@/lib/utils";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-display text-2xl font-extrabold uppercase italic leading-none ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <path className="fill-primary" d="M7 2h23l-3 8H13l-1.5 4H24l-3 8H9l-1.5 4H22l-3 4H0z" />
      </svg>
      <span>Esports<span className="text-primary-hover">Grid</span></span>
    </span>
  );
}

export const StatusBadge = ({ status }: { status: string }) => <Badge tone={statusTone(status)}>{STATUS_LABEL[status] ?? status}</Badge>;

export function TournamentCard({ t }: { t: TournamentListItem }) {
  return (
    <motion.div whileHover={{ y: -2 }} transition={{ duration: 0.15 }}>
      <Link to={`/tournaments/${t.slug}`} className="block h-full rounded-card focus-visible:outline-offset-4">
        <Card className="flex h-full flex-col border-t-2 border-t-line-strong p-5 transition-colors hover:border-t-primary">
          <div className="flex items-start justify-between gap-2">
            <StatusBadge status={t.status} />
            <Badge tone="blue">{FORMAT_LABEL[t.format]}</Badge>
          </div>
          <h3 className="mt-3 line-clamp-2 font-display text-2xl font-bold uppercase leading-tight">{t.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-muted">
            {t.organizationName ?? t.organizerName}
            {t.organizationVerified && <ShieldCheck className="size-3.5 text-success" aria-label="Verified organization" />}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-faint">Prize pool</dt>
              <dd className="flex items-center gap-1 font-medium"><Trophy className="size-3.5 text-warning" aria-hidden />{t.prizePoolBdt ? formatBDT(t.prizePoolBdt) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Entry fee</dt>
              <dd className="font-medium">{t.entryFeeBdt ? formatBDT(t.entryFeeBdt) : "Free"}</dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Slots</dt>
              <dd className="flex items-center gap-1 font-medium"><Users className="size-3.5 text-muted" aria-hidden />{t.registered}/{t.maxParticipants}</dd>
            </div>
            <div>
              <dt className="text-xs text-faint">Starts</dt>
              <dd className="flex items-center gap-1 font-medium"><CalendarClock className="size-3.5 text-muted" aria-hidden /><span className="truncate">{formatDateTime(t.startsAt)}</span></dd>
            </div>
          </dl>
        </Card>
      </Link>
    </motion.div>
  );
}

export function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-hover">{eyebrow}</p>}
        <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl">{title}</h2>
        {description && <p className="mt-2 max-w-xl text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export const KV = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-xs uppercase tracking-wide text-faint">{label}</dt>
    <dd className="mt-0.5 text-sm">{children}</dd>
  </div>
);

export const Prose = ({ text, empty = "Not provided." }: { text?: string | null; empty?: string }) =>
  text ? <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{text}</p> : <p className="text-sm text-faint">{empty}</p>;
