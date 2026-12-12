import Link from "next/link";
import { db } from "@/lib/db";
import { formatDate, formatTime } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { calendarUrl } from "@/modules/camp/calendar-link";
import { TrainingStatusBadge } from "@/components/training-bits";
import { CalendarSubscribe } from "@/components/calendar-subscribe";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Eğitimlerim" };

export default async function InstructorPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { user } = await requirePanelRole(eventId, "INSTRUCTOR", "ASSISTANT");
  const [list, participants] = await Promise.all([
    db.training.findMany({
      where: { eventId, staff: { some: { userId: user.id } } },
      orderBy: { startsAt: "asc" },
      include: {
        staff: { where: { userId: user.id }, select: { role: true } },
        _count: { select: { attendances: true, materials: true, questions: { where: { answer: null } } } },
        feedbacks: { select: { rating: true } },
      },
    }),
    db.eventRoleAssignment.count({ where: { eventId, role: "PARTICIPANT", revokedAt: null } }),
  ]);
  const now = new Date();
  const B = `/panel/e/${eventId}`;

  return (
    <>
      <PageHeader eyebrow="Eğitmen" title="Eğitimlerim" description="Size atanan eğitimler. Yoklama ekranını derslikte projeksiyona yansıtın; materyalleri yalnızca kabul edilen katılımcılar görür."
        actions={<Link href={`${B}/egitmen/hakedis`} className={buttonClass("outline", "sm")}>Hakedişim</Link>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          {list.length === 0 && <EmptyState title="Henüz atanmış eğitim yok">Organizatör sizi bir eğitime atadığında burada görünür.</EmptyState>}
          {list.map((t) => {
            const live = t.status !== "CANCELLED" && t.startsAt.getTime() - 15 * 60e3 <= now.getTime() && t.endsAt > now;
            const avg = t.feedbacks.length ? t.feedbacks.reduce((a, f) => a + f.rating, 0) / t.feedbacks.length : null;
            return (
              <article key={t.id} className={`rounded-[14px] border-2 border-ink bg-card p-4 ${live ? "shadow-hard" : ""} ${t.status === "CANCELLED" ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm">{formatDate(t.startsAt)} · {formatTime(t.startsAt)}–{formatTime(t.endsAt)} · {t.location ?? "Konum yok"}</p>
                    <Link href={`${B}/egitim/${t.id}`} className="text-xl font-extrabold hover:underline">{t.title}</Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge tone="pine">{t.staff[0]?.role === "ASSISTANT" ? "Asistan" : "Eğitmen"}</Badge>
                      <TrainingStatusBadge status={t.status} />
                      {live && <Badge tone="highlight">Yoklama açık</Badge>}
                      <Badge>{t._count.attendances}/{participants} yoklama</Badge>
                      <Badge>{t._count.materials} materyal</Badge>
                      {t._count.questions > 0 && <Badge tone="accent">{t._count.questions} yanıtsız soru</Badge>}
                      {avg && <Badge tone="info">{avg.toFixed(1)}★ ({t.feedbacks.length})</Badge>}
                    </div>
                  </div>
                  {t.status !== "CANCELLED" && <Link href={`${B}/egitim/${t.id}/yoklama`} className={buttonClass(live ? "accent" : "outline", "sm")}>QR yoklama</Link>}
                </div>
              </article>
            );
          })}
        </div>
        <CalendarSubscribe url={calendarUrl(eventId, user.id)} />
      </div>
    </>
  );
}
