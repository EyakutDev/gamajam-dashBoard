import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatDate, fullName } from "@/lib/utils";
import { getPanelEvent } from "@/modules/panel/context";
import { requireTraining } from "@/modules/camp/access";
import { qrAction, setAttendanceAction } from "@/modules/camp/actions";
import { QrRotator } from "@/components/qr-rotator";
import { ATT } from "@/components/training-bits";
import { ActionForm, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, Eyebrow, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Yoklama" };

export default async function TrainingAttendancePage({ params }: { params: Promise<{ eventId: string; trainingId: string }> }) {
  const { eventId, trainingId } = await params;
  await getPanelEvent(eventId);
  let t: Awaited<ReturnType<typeof requireTraining>>["training"];
  try {
    ({ training: t } = await requireTraining(trainingId, "teach"));
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  if (t.eventId !== eventId) notFound();

  const [people, records, changes] = await Promise.all([
    db.eventRoleAssignment.findMany({
      where: { eventId, role: "PARTICIPANT", revokedAt: null },
      include: { user: { select: { id: true, firstName: true, lastName: true, studentNo: true } } },
      orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
    }),
    db.attendance.findMany({ where: { trainingId } }),
    db.attendanceChange.findMany({
      where: { attendance: { trainingId } }, orderBy: { createdAt: "desc" }, take: 200,
      include: { actor: { select: { firstName: true, lastName: true } }, attendance: { select: { userId: true } } },
    }),
  ]);
  const rec = new Map(records.map((r) => [r.userId, r]));
  const hist = new Map<string, typeof changes>();
  for (const c of changes) hist.set(c.attendance.userId, [...(hist.get(c.attendance.userId) ?? []), c]);
  const count = (s: string) => records.filter((r) => r.status === s).length;
  const editable = t.status !== "CANCELLED" && t.startsAt.getTime() - 15 * 60e3 <= Date.now();

  return (
    <>
      <Link href={`/panel/e/${eventId}/egitim/${t.id}`} className="mb-4 block w-fit text-sm underline">← {t.title}</Link>
      <Eyebrow>{formatDate(t.startsAt, true)} – {formatDate(t.endsAt, true)}</Eyebrow>
      <h1 className="mt-1 mb-6 text-4xl font-extrabold">Yoklama</h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(280px,400px)_1fr]">
        <div className="flex flex-col gap-4">
          {t.status === "CANCELLED" ? <p className="rounded-[12px] border-2 border-accent p-4 font-semibold">Eğitim iptal edildi.</p> : <QrRotator load={qrAction.bind(null, t.id)} />}
          <p className="text-sm text-ink-soft">Katılımcı kodu telefonuyla okutur; giriş yapmış ve kabul edilmiş olması gerekir. Kod kısa süre geçerlidir, ekran görüntüsü paylaşmak işe yaramaz. Aynı kişi ikinci kez okutursa yeni kayıt oluşmaz.</p>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Katıldı" value={count("PRESENT")} tone="pine" />
            <Stat label="Geç" value={count("LATE")} tone="kraft" />
            <Stat label="Mazeretli" value={count("EXCUSED")} />
            <Stat label="Kayıtsız" value={people.length - records.length} tone="accent" hint={`${people.length} katılımcı`} />
          </div>
        </div>
        <Card className="min-w-0 p-0">
          <div className="p-5 pb-3">
            <CardTitle>Elle yoklama</CardTitle>
            <p className="mt-1 text-sm text-ink-soft">Mevcut bir kaydı değiştirirken gerekçe zorunludur; her değişiklik geçmişte saklanır.{!editable && " Eğitim başlamadan elle giriş yapılamaz."}</p>
          </div>
          <Table caption="Katılımcı yoklama listesi" className="rounded-none border-x-0 border-b-0">
            <thead><tr><Th>Katılımcı</Th><Th>Durum</Th><Th>Düzelt</Th></tr></thead>
            <tbody>
              {people.map(({ user: u }) => {
                const r = rec.get(u.id);
                const h = hist.get(u.id) ?? [];
                return (
                  <tr key={u.id}>
                    <Td><strong>{fullName(u)}</strong><div className="font-mono text-xs text-muted">{u.studentNo}</div></Td>
                    <Td>
                      {r ? <Badge tone={ATT[r.status][1]}>{ATT[r.status][2]} {ATT[r.status][0]}</Badge> : <span className="text-muted">—</span>}
                      {r && <div className="mt-1 text-xs text-muted">{r.method === "QR" ? "QR" : "Elle"} · {formatDate(r.checkedInAt, true)}</div>}
                      {h.length > 0 && (
                        <details className="mt-1 text-xs">
                          <summary className="cursor-pointer underline">{h.length} değişiklik</summary>
                          <ul className="mt-1 flex flex-col gap-1">
                            {h.map((c) => <li key={c.id}>{c.oldStatus ? ATT[c.oldStatus][0] : "—"} → {ATT[c.newStatus][0]} · {fullName(c.actor)} · {formatDate(c.createdAt, true)}{c.reason && ` · “${c.reason}”`}</li>)}
                          </ul>
                        </details>
                      )}
                    </Td>
                    <Td>
                      {editable ? (
                        <ActionForm action={setAttendanceAction.bind(null, eventId, t.id)} className="flex flex-wrap items-start gap-2">
                          <input type="hidden" name="userId" value={u.id} />
                          <label className="sr-only" htmlFor={`s-${u.id}`}>Durum</label>
                          <Select name="status" id={`s-${u.id}`} defaultValue={r?.status ?? "PRESENT"} className="w-auto">
                            {Object.entries(ATT).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
                          </Select>
                          <label className="sr-only" htmlFor={`r-${u.id}`}>Gerekçe</label>
                          <Input name="reason" id={`r-${u.id}`} placeholder={r ? "Gerekçe (zorunlu)" : "Not (isteğe bağlı)"} className="w-44" />
                          <SubmitButton size="sm">Kaydet</SubmitButton>
                        </ActionForm>
                      ) : <span className="text-xs text-muted">—</span>}
                    </Td>
                  </tr>
                );
              })}
              {people.length === 0 && <tr><Td colSpan={3} className="text-center text-muted">Henüz kabul edilmiş katılımcı yok.</Td></tr>}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
