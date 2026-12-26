import type { TrainingStatus } from "@prisma/client";
import Link from "next/link";
import { cn, formatTime } from "@/lib/utils";
import { calendarWeeks } from "@/modules/camp/logic";
import { SubNav } from "./ui/sub-nav";

export const ProgramViews = ({ href, grid }: { href: string; grid: boolean }) => (
  <SubNav label="Program görünümü" current={grid ? `${href}?gorunum=takvim` : href} items={[{ href, label: "Liste" }, { href: `${href}?gorunum=takvim`, label: "Takvim" }]} />
);

type T = { id: string; title: string; location: string | null; startsAt: Date; endsAt: Date; status: TrainingStatus };
const GUNLER = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const dayFmt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });

/** Haftalık takvim: geniş ekranda yedi sütun, telefonda yalnızca eğitim olan günler alt alta. */
export function TrainingCalendar({ eventId, trainings }: { eventId: string; trainings: T[] }) {
  const weeks = calendarWeeks(trainings), today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  return (
    <div role="table" aria-label="Eğitim takvimi" className="overflow-hidden rounded-[14px] border-2 border-ink bg-card">
      <div role="row" className="hidden grid-cols-7 border-b-2 border-ink md:grid">
        {GUNLER.map((g) => <span role="columnheader" key={g} className="truncate border-l border-line-strong p-2 font-mono text-xs font-bold text-muted first:border-l-0">{g}</span>)}
      </div>
      {weeks.map((week) => (
        <div role="row" key={week[0].date} className="grid border-t border-line-strong first:border-t-0 md:grid-cols-7">
          {week.map((d, i) => (
            <div role="cell" key={d.date} className={cn("min-w-0 border-line-strong p-2 md:min-h-28 md:border-l md:first:border-l-0", d.items.length === 0 && "hidden md:block", d.date === today && "bg-sticky")}>
              <p className="font-mono text-xs text-muted"><span className="md:hidden">{GUNLER[i]}, </span>{dayFmt.format(new Date(`${d.date}T00:00:00Z`))}{d.date === today && <strong> · bugün</strong>}</p>
              <ul className="mt-1 flex flex-col gap-1.5">
                {d.items.map((t) => (
                  <li key={t.id}>
                    <Link href={`/panel/e/${eventId}/egitim/${t.id}`} className={cn("block break-words rounded-lg border-2 border-ink bg-bg p-2 text-sm hover:shadow-hard", t.status === "CANCELLED" && "line-through opacity-60")}>
                      <span className="block font-mono text-xs">{formatTime(t.startsAt)} – {formatTime(t.endsAt)}</span>
                      <strong className="leading-tight">{t.title}</strong>
                      {t.location && <span className="block text-xs text-ink-soft">{t.location}</span>}
                      {t.status === "CANCELLED" && <span className="sr-only"> (iptal)</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
