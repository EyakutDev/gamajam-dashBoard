import Link from "next/link";
import { formatDate } from "@/lib/utils";
import type { EventCardData } from "@/modules/archive/service";
import { EventThemeScope } from "./event-theme";
import { PHASE_LABEL } from "./journey";
import { Badge } from "./ui/badge";

/** Etkinlik kartı kendi temasının rengini ve yazısını taşır; geçmiş yıllar birbirinden ayırt edilir. */
export function EventCard({ e, theme }: { e: EventCardData; theme?: string | null }) {
  const past = e.status === "ARCHIVED" || e.phase === "COMPLETED";
  const t = e.activeTheme;
  return (
    <EventThemeScope theme={t} className="h-full">
      <Link href={past ? `/arsiv/${e.slug}` : `/etkinlik/${e.slug}`} className="group flex h-full flex-col border-2 border-ink bg-card transition-transform hover:-translate-y-0.5 hover:shadow-hard">
        <span aria-hidden="true" className="flex h-3 border-b-2 border-ink">
          <span className="flex-[3] bg-accent" /><span className="flex-[2] bg-highlight" /><span className="flex-1" style={{ background: "var(--event-ink)" }} />
        </span>
        <span className="flex flex-1 flex-col p-5">
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-muted">{e.year}</span>
            <Badge tone={past ? "neutral" : e.phase === "APPLICATION" ? "pine" : "info"}>{past ? "Tamamlandı" : PHASE_LABEL[e.phase]}</Badge>
          </span>
          <strong className="mt-2 block font-heading text-3xl font-normal leading-none group-hover:underline">{e.name}</strong>
          {theme && <span className="mt-2 text-sm">Jam teması: <strong>{theme}</strong></span>}
          <span className="mt-2 line-clamp-3 text-sm text-ink-soft">{e.description}</span>
          <span className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-4 text-sm text-muted">
            {past ? (
              <><span>{e._count.teams} takım</span><span>{e._count.games} oyun</span></>
            ) : (
              <>{e.phase === "APPLICATION" && e.applicationEnd && <span>Son başvuru {formatDate(e.applicationEnd)}</span>}{e.jamStart && <span>Game Jam {formatDate(e.jamStart)}</span>}</>
            )}
          </span>
        </span>
      </Link>
    </EventThemeScope>
  );
}
