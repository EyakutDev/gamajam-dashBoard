import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listTrainings } from "@/modules/camp/trainings";
import { createTrainingAction } from "@/modules/camp/actions";
import { TrainingFields, TrainingStatusBadge } from "@/components/training-bits";
import { ProgramViews, TrainingCalendar } from "@/components/training-calendar";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Eğitimler" };

export default async function TrainingsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ gorunum?: string }> }) {
  const { eventId } = await params;
  const grid = (await searchParams).gorunum === "takvim";
  await requirePanelRole(eventId, "ORGANIZER");
  const list = await listTrainings(eventId);
  const totalPlanned = list.filter((t) => t.status !== "CANCELLED").reduce((a, t) => a + t.plannedMinutes, 0);
  return (
    <>
      <PageHeader
        eyebrow="Kamp"
        title="Eğitim programı"
        description={`${list.length} eğitim · toplam planlanan ${Math.floor(totalPlanned / 60)} sa ${totalPlanned % 60} dk. Saat değişikliği ya da iptal, katılımcılara ve eğitmenlere e-posta ve bildirimle iletilir.`}
        actions={<a href={`/api/export/attendance?eventId=${eventId}&format=xlsx`} className={buttonClass("outline", "sm")}>Yoklama Excel</a>}
      />
      <Card className="mb-6">
        <CardTitle>Yeni eğitim</CardTitle>
        <ActionForm action={createTrainingAction.bind(null, eventId)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <TrainingFields />
          <SubmitButton variant="accent" className="self-start">Eğitimi oluştur</SubmitButton>
        </ActionForm>
      </Card>
      <ProgramViews href={`/panel/e/${eventId}/egitimler`} grid={grid} />
      {list.length === 0 ? <EmptyState title="Henüz eğitim yok">İlk eğitimi yukarıdan ekleyin.</EmptyState> : grid ? <TrainingCalendar eventId={eventId} trainings={list} /> : (
        <Table caption="Eğitimler">
          <thead><tr><Th>Eğitim</Th><Th>Zaman</Th><Th>Eğitmen / asistan</Th><Th>Yoklama</Th><Th>Materyal</Th><Th>Durum</Th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <Td><Link className="font-semibold hover:underline" href={`/panel/e/${eventId}/egitim/${t.id}`}>{t.title}</Link><div className="text-xs text-muted">{t.location ?? "Konum yok"}</div></Td>
                <Td className="whitespace-nowrap text-sm">{formatDate(t.startsAt, true)}<div className="text-xs text-muted">{t.plannedMinutes} dk{t.actualMinutes != null ? ` · gerçekleşen ${t.actualMinutes} dk` : ""}</div></Td>
                <Td className="text-sm">{t.staff.length ? t.staff.map((s) => `${fullName(s.user)}${s.role === "ASSISTANT" ? " (asistan)" : ""}`).join(", ") : <span className="text-danger">Atanmadı</span>}</Td>
                <Td className="font-mono">{t._count.attendances}</Td>
                <Td className="font-mono">{t._count.materials}{t._count.questions > 0 && <div className="text-xs font-sans text-kraft">{t._count.questions} yanıtsız soru</div>}</Td>
                <Td><TrainingStatusBadge status={t.status} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
