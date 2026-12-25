import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { getPanelEvent } from "@/modules/panel/context";
import { setPhaseAction, setStatusAction } from "@/modules/events/actions";
import { PHASES } from "@/components/journey";
import { ActionForm, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

export default async function EventOverview({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event, has } = await getPanelEvent(eventId);
  if (!has("ORGANIZER")) {
    if (has("JURY")) redirect(`/panel/e/${eventId}/juri-paneli`);
    if (has("INSTRUCTOR", "ASSISTANT")) redirect(`/panel/e/${eventId}/egitmen`);
    redirect(`/panel/e/${eventId}/katilimci`);
  }
  const [appStats, invites, trainings, teams, games, finals, juryAssigned, evals, failedMail, openSupport] = await Promise.all([
    db.application.groupBy({ by: ["status"], where: { eventId }, _count: true }),
    db.participationInvite.groupBy({ by: ["status"], where: { eventId }, _count: true }),
    db.training.count({ where: { eventId } }),
    db.team.count({ where: { eventId } }),
    db.game.count({ where: { eventId } }),
    db.game.count({ where: { eventId, finalSubmissionId: { not: null } } }),
    db.eventRoleAssignment.count({ where: { eventId, role: "JURY", revokedAt: null } }),
    db.juryEvaluation.count({ where: { game: { eventId }, status: "SUBMITTED" } }),
    db.emailMessage.count({ where: { eventId, status: "FAILED" } }),
    db.supportRequest.count({ where: { eventId, status: { not: "RESOLVED" } } }),
  ]);
  const a = Object.fromEntries(appStats.map((s) => [s.status, s._count]));
  const i = Object.fromEntries(invites.map((s) => [s.status, s._count]));
  const totalApps = appStats.reduce((s, x) => s + x._count, 0);
  const B = `/panel/e/${eventId}`;

  return (
    <>
      <PageHeader
        eyebrow={`${event.year} · Genel bakış`}
        title={event.name}
        description={event.description.slice(0, 200)}
        actions={
          <>
            <Badge tone={event.status === "PUBLISHED" ? "pine" : event.status === "DRAFT" ? "kraft" : "neutral"}>
              {event.status === "PUBLISHED" ? "Yayında" : event.status === "DRAFT" ? "Taslak" : "Arşiv"}
            </Badge>
            {event.status !== "DRAFT" && <ButtonLink href={event.status === "ARCHIVED" ? `/arsiv/${event.slug}` : `/etkinlik/${event.slug}`} variant="outline" size="sm">Siteyi aç</ButtonLink>}
            {event.status === "DRAFT" && <ButtonLink href={`/etkinlik/${event.slug}?onizleme=1`} variant="outline" size="sm">Ön izleme</ButtonLink>}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Başvuru" value={totalApps} hint={`${a.SUBMITTED ?? 0} değerlendirmede · ${a.PENDING_VERIFICATION ?? 0} doğrulama bekliyor`} />
        <Stat label="Kabul" value={`${a.ACCEPTED ?? 0}/${event.quotaProgrammer + event.quotaDesigner}`} hint={`${i.CONFIRMED ?? 0} onayladı · ${i.PENDING ?? 0} bekliyor`} tone="pine" />
        <Stat label="Eğitim / takım" value={`${trainings} / ${teams}`} hint={`${openSupport} açık destek talebi`} />
        <Stat label="Oyun teslimi" value={`${finals}/${games}`} hint={`${evals} jüri değerlendirmesi · ${juryAssigned} jüri`} tone="kraft" />
      </div>

      {failedMail > 0 && (
        <p role="alert" className="mt-5 rounded-[12px] border-2 border-danger bg-danger/10 px-4 py-3 text-sm">
          {failedMail} e-posta gönderilemedi; sistem yeniden deneyecek. <Link href={`${B}/e-postalar`} className="font-semibold underline">Ayrıntılar</Link>
        </p>
      )}

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle>Yayın durumu</CardTitle>
          <p className="mt-1 text-sm text-ink-soft">Taslak etkinlik yalnızca organizatörlere görünür. Arşivlenen etkinlik salt okunur olur ve kendi temasıyla arşivde kalır.</p>
          <ActionForm action={setStatusAction.bind(null, eventId)} className="mt-4 flex flex-wrap items-end gap-2" confirm="Etkinliğin görünürlüğü değişecek. Emin misiniz?">
            <label className="sr-only" htmlFor="status">Durum</label>
            <Select name="status" defaultValue={event.status} className="w-auto">
              <option value="DRAFT">Taslak</option>
              <option value="PUBLISHED">Yayında</option>
              <option value="ARCHIVED">Arşivlendi</option>
            </Select>
            <SubmitButton>Güncelle</SubmitButton>
          </ActionForm>
        </Card>
        <Card>
          <CardTitle>Aşama</CardTitle>
          <p className="mt-1 text-sm text-ink-soft">Aşama, sitede ve panellerde hangi işlemlerin açık olduğunu belirler. Tarihler: başvuru {formatDate(event.applicationEnd)}’e kadar, jam {formatDate(event.jamStart, true)}.</p>
          <ActionForm action={setPhaseAction.bind(null, eventId)} className="mt-4 flex flex-wrap items-end gap-2">
            <label className="sr-only" htmlFor="phase">Aşama</label>
            <Select name="phase" defaultValue={event.phase} className="w-auto">
              {PHASES.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}
            </Select>
            <SubmitButton>Güncelle</SubmitButton>
          </ActionForm>
        </Card>
      </div>

      <h2 className="mt-10 text-2xl font-extrabold">Hızlı erişim</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {[
          ["basvurular", "Başvuruları değerlendir"],
          ["kabul", "Asil/yedek listeler"],
          ["egitimler", "Eğitim programı"],
          ["takimlar", "Takım oluştur"],
          ["jam", "Jam kontrol"],
          ["gorevler", "Görev dağılımı"],
          ["butce", "Bütçe ve maliyet"],
          ["raporlar", "Raporlar"],
        ].map(([h, l]) => (
          <ButtonLink key={h} href={`${B}/${h}`} variant="outline" size="sm">{l}</ButtonLink>
        ))}
      </div>
    </>
  );
}
