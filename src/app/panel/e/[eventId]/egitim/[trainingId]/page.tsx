import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatDate, fullName } from "@/lib/utils";
import { getPanelEvent } from "@/modules/panel/context";
import { getTrainingDetail } from "@/modules/camp/trainings";
import {
  addMaterialAction, answerAction, approveDurationAction, askAction, assignStaffAction, cancelTrainingAction, deleteMaterialAction,
  feedbackAction, materialUrlAction, removeStaffAction, updateTrainingAction,
} from "@/modules/camp/actions";
import { TrainingFields, TrainingStatusBadge } from "@/components/training-bits";
import { FileUpload } from "@/components/file-upload";
import { TranscriptButton } from "@/components/transcript-button";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, Eyebrow, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Eğitim" };

const MT: Record<string, string> = { NOTE: "Not", SLIDE: "Slayt", PDF: "PDF", CODE: "Kod", VIDEO: "Video", LINK: "Bağlantı" };

export default async function TrainingPage({ params, searchParams }: { params: Promise<{ eventId: string; trainingId: string }>; searchParams: Promise<{ yeni?: string }> }) {
  const { eventId, trainingId } = await params;
  const { yeni } = await searchParams;
  await getPanelEvent(eventId);
  let d: Awaited<ReturnType<typeof getTrainingDetail>>;
  try {
    d = await getTrainingDetail(trainingId);
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
  const { training: t, isOrganizer, isAssigned, isParticipant, user, myFeedback, feedbackStats, feedbacks } = d;
  if (t.eventId !== eventId) notFound();
  const canTeach = isOrganizer || isAssigned;
  const started = t.startsAt <= new Date();
  const candidates = isOrganizer
    ? await db.eventRoleAssignment.findMany({ where: { eventId, role: { in: ["INSTRUCTOR", "ASSISTANT"] }, revokedAt: null }, include: { user: { select: { id: true, firstName: true, lastName: true } } } })
    : [];
  const B = `/panel/e/${eventId}`;

  return (
    <>
      <Link href={isOrganizer ? `${B}/egitimler` : canTeach ? `${B}/egitmen` : `${B}/katilimci/program`} className="mb-4 inline-block text-sm underline">← Program</Link>
      {yeni && <p role="status" className="mb-4 rounded-[12px] border-2 border-pine bg-pine/10 p-3 text-sm font-semibold text-pine">Eğitim oluşturuldu. Şimdi eğitmen atayın.</p>}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Eyebrow>{formatDate(t.startsAt, true)} – {formatDate(t.endsAt, true)} · {t.location ?? "Konum yok"}</Eyebrow>
          <h1 className="mt-1 text-4xl font-extrabold">{t.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <TrainingStatusBadge status={t.status} />
            {t.staff.map((s) => <Badge key={s.id} tone={s.role === "INSTRUCTOR" ? "pine" : "neutral"}>{fullName(s.user)} · {s.role === "INSTRUCTOR" ? "eğitmen" : "asistan"}</Badge>)}
            {t.actualMinutes != null && <Badge tone="info">Gerçekleşen {t.actualMinutes} dk</Badge>}
          </div>
          {t.description && <p className="mt-3 max-w-3xl whitespace-pre-line text-ink-soft">{t.description}</p>}
        </div>
        {canTeach && t.status !== "CANCELLED" && <ButtonLink href={`${B}/egitim/${t.id}/yoklama`} variant="accent">QR yoklama ekranı</ButtonLink>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardTitle>Materyaller</CardTitle>
            {t.materials.length === 0 ? <p className="mt-2 text-sm text-muted">Henüz materyal yok.</p> : (
              <ul className="mt-4 flex flex-col gap-3">
                {t.materials.map((m) => (
                  <li key={m.id} className="rounded-[12px] border-2 border-ink p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2"><Badge tone="highlight">{MT[m.type]}</Badge><strong>{m.title}</strong></span>
                      <span className="text-xs text-muted">{fullName(m.uploader)} · {formatDate(m.createdAt, true)}</span>
                    </div>
                    {m.body && (m.type === "CODE"
                      ? <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-ink p-3 font-mono text-xs text-bg">{m.body}</pre>
                      : <p className="mt-2 whitespace-pre-line text-sm">{m.body}</p>)}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {m.url && <a href={m.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-sm underline">{m.url} ↗</a>}
                      {m.file && <TranscriptButton action={materialUrlAction.bind(null, m.id)} label={`İndir: ${m.file.originalName}`} />}
                      {(isOrganizer || m.uploaderId === user.id) && (
                        <ActionForm action={deleteMaterialAction.bind(null, eventId, t.id, m.id)} confirm="Materyal silinecek.">
                          <SubmitButton size="sm" variant="ghost">Sil</SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {canTeach && (
              <details className="mt-5 rounded-[12px] border-2 border-dashed border-ink p-4">
                <summary className="cursor-pointer font-semibold">+ Materyal ekle</summary>
                <ActionForm action={addMaterialAction.bind(null, eventId, t.id)} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
                  <Field name="type" label="Tür"><Select name="type">{Object.entries(MT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field name="title" label="Başlık" required><Input name="title" /></Field>
                  <Field name="url" label="Bağlantı" hint="Video, depo, slayt bağlantısı" className="sm:col-span-2"><Input name="url" type="url" placeholder="https://" /></Field>
                  <Field name="body" label="Not / kod" className="sm:col-span-2"><Textarea name="body" rows={4} className="font-mono text-sm" /></Field>
                  <div className="sm:col-span-2"><FileUpload name="fileId" purpose="MATERIAL" accept="application/pdf,application/zip,image/*,video/mp4" label="Dosya" eventId={eventId} hint="PDF, ZIP, görsel ya da MP4 · en fazla 50 MB" /></div>
                  <SubmitButton variant="pine" className="self-start">Ekle</SubmitButton>
                </ActionForm>
              </details>
            )}
          </Card>

          <Card id="sorular">
            <CardTitle>Soru-cevap</CardTitle>
            <ActionForm action={askAction.bind(null, eventId, t.id)} className="mt-4 flex flex-col gap-2" resetOnSuccess>
              <Field name="body" label="Sorunu yaz"><Textarea name="body" rows={2} /></Field>
              <SubmitButton size="sm" className="self-start">Gönder</SubmitButton>
            </ActionForm>
            <ul className="mt-5 flex flex-col gap-3">
              {t.questions.map((q) => (
                <li key={q.id} className="rounded-[12px] border border-line-strong bg-paper p-3">
                  <p className="text-sm"><strong>{fullName(q.author)}</strong> <span className="text-xs text-muted">{formatDate(q.createdAt, true)}</span></p>
                  <p className="mt-1 whitespace-pre-line">{q.body}</p>
                  {q.answer ? (
                    <div className="mt-2 border-l-4 border-pine pl-3 text-sm"><p className="whitespace-pre-line">{q.answer}</p><p className="text-xs text-muted">— {q.answeredBy ? fullName(q.answeredBy) : ""}, {formatDate(q.answeredAt, true)}</p></div>
                  ) : canTeach ? (
                    <ActionForm action={answerAction.bind(null, eventId, t.id, q.id)} className="mt-2 flex flex-col gap-2">
                      <label className="sr-only" htmlFor={`a-${q.id}`}>Yanıt</label>
                      <Textarea name="answer" id={`a-${q.id}`} rows={2} placeholder="Yanıtınız" />
                      <SubmitButton size="sm" variant="pine" className="self-start">Yanıtla</SubmitButton>
                    </ActionForm>
                  ) : <p className="mt-1 text-xs text-kraft">Yanıt bekleniyor</p>}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          {isParticipant && t.status !== "CANCELLED" && (
            <Card>
              <CardTitle as="h2">Geri bildirim</CardTitle>
              {!started ? <p className="mt-2 text-sm text-muted">Eğitim başladığında açılır.</p> : (
                <ActionForm action={feedbackAction.bind(null, eventId, t.id)} className="mt-3 flex flex-col gap-3">
                  <fieldset>
                    <legend className="text-sm font-semibold">Puanın</legend>
                    <div className="mt-2 flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <label key={n} className="cursor-pointer">
                          <input type="radio" name="rating" value={n} defaultChecked={myFeedback?.rating === n} className="peer sr-only" />
                          <span className="flex size-10 items-center justify-center rounded-lg border-2 border-ink bg-card font-mono font-bold peer-checked:bg-highlight peer-checked:text-[#22211f] peer-focus-visible:outline-3 peer-focus-visible:outline-info">{n}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Field name="comment" label="Yorum (isteğe bağlı)"><Textarea name="comment" defaultValue={myFeedback?.comment ?? ""} rows={3} /></Field>
                  <SubmitButton size="sm" variant="accent" className="self-start">{myFeedback ? "Güncelle" : "Gönder"}</SubmitButton>
                </ActionForm>
              )}
            </Card>
          )}
          {(isOrganizer || isAssigned) && (
            <Card>
              <CardTitle as="h2">Geri bildirimler</CardTitle>
              <p className="mt-2 font-mono text-2xl font-bold">{feedbackStats._avg.rating ? feedbackStats._avg.rating.toFixed(1) : "—"}<span className="text-sm font-normal text-muted"> / 5 · {feedbackStats._count} kişi</span></p>
              <ul className="mt-3 flex max-h-72 flex-col gap-2 overflow-auto text-sm">
                {feedbacks.filter((f) => f.comment).map((f) => <li key={f.id} className="rounded-lg bg-paper p-2"><span className="font-mono font-bold">{f.rating}★</span> {f.comment}</li>)}
              </ul>
              <p className="mt-2 text-xs text-muted">Yorumlar anonim gösterilir.</p>
            </Card>
          )}

          {isOrganizer && (
            <>
              <Card>
                <CardTitle as="h2">Eğitmen ve asistanlar</CardTitle>
                <ul className="mt-3 flex flex-col gap-2">
                  {t.staff.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                      <span>{fullName(s.user)} <span className="text-muted">({s.role === "INSTRUCTOR" ? "eğitmen" : "asistan"})</span></span>
                      <ActionForm action={removeStaffAction.bind(null, eventId, t.id, s.userId)} confirm="Atama kaldırılacak; bekleyen hakedişi silinir."><SubmitButton size="sm" variant="ghost">Kaldır</SubmitButton></ActionForm>
                    </li>
                  ))}
                </ul>
                {candidates.length === 0 ? <p className="mt-3 text-sm">Önce <Link className="underline" href={`${B}/personel`}>Ekip ve roller</Link> sayfasından eğitmen ekleyin.</p> : (
                  <ActionForm action={assignStaffAction.bind(null, eventId, t.id)} className="mt-4 flex flex-col gap-2">
                    <Field name="userId" label="Kişi"><Select name="userId">{candidates.map((c) => <option key={c.id} value={c.user.id}>{fullName(c.user)} — {c.role === "INSTRUCTOR" ? "eğitmen" : "asistan"}</option>)}</Select></Field>
                    <Field name="role" label="Bu eğitimdeki görevi"><Select name="role"><option value="INSTRUCTOR">Eğitmen</option><option value="ASSISTANT">Asistan</option></Select></Field>
                    <SubmitButton size="sm" variant="pine" className="self-start">Ata</SubmitButton>
                  </ActionForm>
                )}
              </Card>

              {started && t.status !== "CANCELLED" && (
                <Card>
                  <CardTitle as="h2">Gerçekleşen süre</CardTitle>
                  <p className="mt-1 text-sm text-ink-soft">Planlanan {t.plannedMinutes} dk. Onaylandığında atanmış personel için hakediş anlık görüntüsü oluşur.</p>
                  <ActionForm action={approveDurationAction.bind(null, eventId, t.id)} className="mt-3 flex flex-col gap-2">
                    <Field name="actualMinutes" label="Süre (dakika)"><Input name="actualMinutes" type="number" min={1} max={720} defaultValue={t.actualMinutes ?? t.plannedMinutes} /></Field>
                    {t.actualMinutes != null && <Field name="reason" label="Değişiklik gerekçesi"><Input name="reason" /></Field>}
                    <SubmitButton size="sm" variant="accent" className="self-start">{t.actualMinutes != null ? "Süreyi güncelle" : "Süreyi onayla"}</SubmitButton>
                  </ActionForm>
                </Card>
              )}

              {t.status === "SCHEDULED" && (
                <Card>
                  <details>
                    <summary className="cursor-pointer font-heading text-xl font-extrabold">Düzenle</summary>
                    <ActionForm action={updateTrainingAction.bind(null, eventId, t.id)} className="mt-4 grid gap-3">
                      <TrainingFields t={t} />
                      <Checkbox name="notify" label="Saat/konum değiştiyse katılımcılara bildir" defaultChecked />
                      <SubmitButton size="sm" className="self-start">Kaydet</SubmitButton>
                    </ActionForm>
                  </details>
                </Card>
              )}
              {t.status !== "CANCELLED" && (
                <Card>
                  <details>
                    <summary className="cursor-pointer font-heading text-xl font-extrabold text-danger">İptal et</summary>
                    <ActionForm action={cancelTrainingAction.bind(null, eventId, t.id)} confirm="Eğitim iptal edilecek ve herkese bildirilecek. Bekleyen hakedişler silinir." className="mt-3 flex flex-col gap-2">
                      <Field name="reason" label="Gerekçe" required><Input name="reason" /></Field>
                      <SubmitButton size="sm" variant="danger" className="self-start">Eğitimi iptal et</SubmitButton>
                    </ActionForm>
                  </details>
                </Card>
              )}
            </>
          )}
          {isParticipant && <StickyNote tilt={2}>Yoklama için eğitimde ekrandaki QR kodu telefonunla okut. Kod her dakika değişir.</StickyNote>}
        </div>
      </div>
    </>
  );
}
