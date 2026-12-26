import Link from "next/link";
import { db } from "@/lib/db";
import { formatTime, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listTrainings } from "@/modules/camp/trainings";
import { calendarUrl } from "@/modules/camp/calendar-link";
import { mealProgram } from "@/modules/organization/meals";
import { mealLabel } from "@/modules/organization/defaults";
import { ATT, TrainingStatusBadge } from "@/components/training-bits";
import { ProgramViews, TrainingCalendar } from "@/components/training-calendar";
import { CalendarSubscribe } from "@/components/calendar-subscribe";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Eğitim programı" };

const dayKey = (d: Date) => d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "long", day: "numeric", month: "long" });

export default async function ProgramPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ gorunum?: string }> }) {
  const { eventId } = await params;
  const grid = (await searchParams).gorunum === "takvim";
  const { user } = await requirePanelRole(eventId, "PARTICIPANT");
  const [list, mine, meals] = await Promise.all([
    listTrainings(eventId),
    db.attendance.findMany({ where: { userId: user.id, training: { eventId } }, select: { trainingId: true, status: true } }),
    mealProgram(eventId),
  ]);
  const att = new Map(mine.map((a) => [a.trainingId, a.status]));
  const days = new Map<string, typeof list>();
  for (const t of list) days.set(dayKey(t.startsAt), [...(days.get(dayKey(t.startsAt)) ?? []), t]);
  const now = new Date();
  const next = list.find((t) => t.status === "SCHEDULED" && t.endsAt > now);

  return (
    <>
      <PageHeader eyebrow="Kamp" title="Eğitim programı" description="Materyaller, soru-cevap ve geri bildirim her eğitimin sayfasında." />
      <ProgramViews href={`/panel/e/${eventId}/katilimci/program`} grid={grid} />
      {grid && list.length > 0 && <div className="mb-8"><TrainingCalendar eventId={eventId} trainings={list} /></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {list.length === 0 && <EmptyState title="Program henüz açıklanmadı">Eğitimler eklendiğinde burada ve takviminde görünecek.</EmptyState>}
          {!grid && [...days].map(([day, ts]) => (
            <section key={day}>
              <h2 className="mb-2 font-mono text-sm font-bold uppercase tracking-wider text-muted">{day}</h2>
              <ol className="flex flex-col gap-3">
                {ts.map((t) => {
                  const a = att.get(t.id);
                  return (
                    <li key={t.id} className={`rounded-[14px] border-2 border-ink bg-card p-4 ${t.status === "CANCELLED" ? "opacity-60" : ""} ${next?.id === t.id ? "shadow-hard" : ""}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-sm">{formatTime(t.startsAt)} – {formatTime(t.endsAt)} · {t.location ?? "Konum duyurulacak"}</p>
                          <Link href={`/panel/e/${eventId}/egitim/${t.id}`} className={`text-xl font-extrabold hover:underline ${t.status === "CANCELLED" ? "line-through" : ""}`}>{t.title}</Link>
                          <p className="text-sm text-ink-soft">{t.staff.map((s) => fullName(s.user)).join(", ") || "Eğitmen duyurulacak"}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {next?.id === t.id && <Badge tone="highlight">Sıradaki</Badge>}
                          {t.status !== "SCHEDULED" && <TrainingStatusBadge status={t.status} />}
                          {a && <Badge tone={ATT[a][1]}>{ATT[a][2]} {ATT[a][0]}</Badge>}
                          {t._count.materials > 0 && <Badge>{t._count.materials} materyal</Badge>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <CalendarSubscribe url={calendarUrl(eventId, user.id)} />
          {meals.length > 0 && (
            <Card>
              <CardTitle>Yemek ve ikram</CardTitle>
              <ul className="mt-3 flex flex-col gap-3 text-sm">
                {meals.map((m) => (
                  <li key={m.id}>
                    <p className="font-mono text-xs text-muted">{dayKey(m.date)} · {formatTime(m.date)}</p>
                    <p><strong>{mealLabel(m.mealType)}</strong> · {m.description}</p>
                    {m.location && <p className="text-ink-soft">{m.location}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Link href={`/panel/e/${eventId}/katilimci/pasaport`} className="underline">Devam durumum (Jam Pasaportu) →</Link>
        </div>
      </div>
    </>
  );
}
