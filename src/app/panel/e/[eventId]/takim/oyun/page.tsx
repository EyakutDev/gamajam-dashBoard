import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { teamGame, html5Url } from "@/modules/jam/games";
import { publicFileUrl } from "@/modules/files/service";
import { or404, resolveTeamId } from "@/modules/jam/page-helpers";
import {
  addScreenshotAction, finalizeSubmissionAction, removeScreenshotAction, saveCreditsAction, saveGameAction, submitVersionAction,
} from "@/modules/jam/actions";
import { JamClock } from "@/components/jam/theme-banner";
import { FileUpload } from "@/components/file-upload";
import { ActionForm, Checkbox, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Oyun ve teslim" };

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

export default async function TeamGamePage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ t?: string }> }) {
  const { eventId } = await params;
  const { t } = await searchParams;
  const { ctx, teamId } = await resolveTeamId(eventId, t);
  if (!teamId) return <EmptyState title="Takımın yok">Takımlar kurulduğunda oyun kaydı burada açılır.</EmptyState>;
  const d = await or404(teamGame(teamId));
  const g = d.game;
  const canWrite = d.asOrganizer || d.state === "OPEN";
  const q = d.asOrganizer && t ? `?t=${teamId}` : "";
  const B = `/panel/e/${eventId}`;
  const credit = new Map(g.credits.map((c) => [c.userId, c.roleText]));

  return (
    <>
      <Link href={`${B}/takim${q}`} className="mb-4 inline-block text-sm underline">← Çalışma alanı</Link>
      <PageHeader
        eyebrow={`${ctx.event.name} · ${d.team.name}`}
        title="Oyun ve teslim"
        description="Her yükleme yeni bir sürümdür; eskiler silinmez. Jüriye gidecek sürümü kesinleştirin. Süre bitince kesinleştirilmemiş oyunlarda en son sürüm otomatik olarak jüriye gider."
        actions={g.isPublished ? <Link className="underline" href={`/oyun/${g.slug}`}>Genel oyun sayfası ↗</Link> : <Badge>Yayında değil</Badge>}
      />
      <div className="mb-6 grid gap-4 md:grid-cols-[260px_1fr]">
        <Card><JamClock state={d.state} jamStart={d.window.jamStart} jamEnd={d.window.jamEnd} /></Card>
        {!canWrite ? (
          <p role="status" className="self-center rounded-[12px] border-2 border-ink bg-line/40 p-4 text-sm font-semibold">
            {d.state === "CLOSED" ? "Teslim süresi doldu. Oyun kaydı ve sürümler artık değiştirilemez (yalnızca okunur)." : "Jam başlamadan teslim yapılamaz."}
          </p>
        ) : d.asOrganizer && d.state !== "OPEN" ? (
          <p role="status" className="self-center rounded-[12px] border-2 border-accent bg-accent/10 p-4 text-sm font-semibold">Teslim penceresi kapalı; organizatör olarak düzenliyorsunuz ve her değişiklik denetim kaydına yazılır.</p>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardTitle>Sürümler</CardTitle>
            {canWrite && (
              <ActionForm action={submitVersionAction.bind(null, eventId, teamId)} resetOnSuccess className="mt-4 flex flex-col gap-3 rounded-[12px] border-2 border-dashed border-ink p-4">
                <FileUpload name="fileId" purpose="GAME_BUILD" accept=".zip,application/zip" label="Oyun dosyası (ZIP)" hint="Windows/Linux derlemesi ya da HTML5 (index.html içeren) ZIP. İndirme bağlantısı verdiyseniz dosya zorunlu değil." eventId={eventId} />
                <Checkbox name="html5" label="Bu bir HTML5 / WebGL derlemesi: tarayıcıda oynatılabilsin (index.html ZIP içinde olmalı)" />
                <Field name="notes" label="Sürüm notu"><Input name="notes" maxLength={1000} placeholder="Ses ayarı eklendi, 2. bölüm düzeltildi" /></Field>
                <div><SubmitButton variant="accent">Yeni sürüm teslim et</SubmitButton></div>
              </ActionForm>
            )}
            {g.submissions.length === 0 ? <p className="mt-4 text-sm text-muted">Henüz teslim yok.</p> : (
              <div className="mt-4">
                <Table caption="Sürüm geçmişi">
                  <thead><tr><Th>Sürüm</Th><Th>Zaman</Th><Th>Dosya</Th><Th>Not</Th><Th /></tr></thead>
                  <tbody>
                    {g.submissions.map((s) => {
                      const final = g.finalSubmissionId === s.id;
                      return (
                        <tr key={s.id} className={final ? "bg-pine/10" : undefined}>
                          <Td className="font-mono font-bold">v{s.version} {final && <Badge tone="pine">Jüri sürümü</Badge>}</Td>
                          <Td className="whitespace-nowrap text-xs">{formatDate(s.createdAt, true)}<br />{fullName(s.submittedBy)}</Td>
                          <Td className="text-xs">
                            {s.buildFile ? <>{s.buildFile.originalName} · {mb(s.buildFile.size)}</> : <span className="text-muted">bağlantı</span>}
                            {s.isHtml5 && s.html5Prefix && <> · <a className="underline" href={html5Url(s.html5Prefix)} target="_blank" rel="noopener noreferrer">HTML5 önizleme ↗</a></>}
                          </Td>
                          <Td className="text-xs">{s.notes}</Td>
                          <Td>
                            {canWrite && !final && (
                              <ActionForm action={finalizeSubmissionAction.bind(null, eventId, teamId, s.id)} confirm={`v${s.version} jüriye gidecek sürüm olarak kesinleştirilsin mi? Süre bitene kadar değiştirebilirsiniz.`}>
                                <SubmitButton size="sm" variant="outline">Kesinleştir</SubmitButton>
                              </ActionForm>
                            )}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle>Oyun bilgileri</CardTitle>
            <ActionForm action={saveGameAction.bind(null, eventId, teamId)} className="mt-4 grid gap-4 sm:grid-cols-2">
              <fieldset disabled={!canWrite} className="contents">
                <Field name="title" label="Oyun adı" required><Input name="title" defaultValue={g.title} maxLength={80} /></Field>
                <Field name="genre" label="Tür"><Input name="genre" defaultValue={g.genre ?? ""} placeholder="Bulmaca, platform…" maxLength={60} /></Field>
                <Field name="description" label="Açıklama" required className="sm:col-span-2" hint="Yayın ve kesinleştirme için en az 20 karakter."><Textarea name="description" defaultValue={g.description} maxLength={4000} /></Field>
                <Field name="engine" label="Motor"><Input name="engine" defaultValue={g.engine ?? ""} placeholder="Godot 4, Unity, Phaser…" maxLength={60} /></Field>
                <Field name="technologies" label="Teknolojiler"><Input name="technologies" defaultValue={g.technologies ?? ""} placeholder="C#, Aseprite, FMOD" maxLength={200} /></Field>
                <Field name="trailerUrl" label="Tanıtım videosu (YouTube)"><Input name="trailerUrl" type="url" defaultValue={g.trailerUrl ?? ""} placeholder="https://www.youtube.com/watch?v=…" /></Field>
                <Field name="repoUrl" label="Kaynak kodu"><Input name="repoUrl" type="url" defaultValue={g.repoUrl ?? ""} placeholder="https://github.com/…" /></Field>
                <Field name="downloadUrl" label="Harici indirme bağlantısı" className="sm:col-span-2" hint="Dosya çok büyükse (itch.io, Drive…)."><Input name="downloadUrl" type="url" defaultValue={g.downloadUrl ?? ""} /></Field>
                <Field name="instructions" label="Oynanış talimatları" className="sm:col-span-2"><Textarea name="instructions" defaultValue={g.instructions ?? ""} placeholder="Ok tuşları: hareket · Boşluk: zıpla" maxLength={2000} /></Field>
                <div className="sm:col-span-2">
                  <FileUpload name="coverFileId" purpose="GAME_COVER" accept="image/png,image/jpeg,image/webp" label="Kapak görseli (16:9 önerilir)" eventId={eventId} />
                </div>
                {canWrite && <div className="sm:col-span-2"><SubmitButton>Bilgileri kaydet</SubmitButton></div>}
              </fieldset>
            </ActionForm>
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardTitle as="h3">Kapak</CardTitle>
            {d.coverUrl ? <img src={d.coverUrl} alt={`${g.title} kapak görseli`} className="mt-3 aspect-video w-full rounded-[10px] border-2 border-ink object-cover" /> : <p className="mt-2 text-sm text-muted">Kapak yok.</p>}
          </Card>
          <Card>
            <CardTitle as="h3">Ekran görüntüleri <span className="text-sm font-normal text-muted">({g.screenshots.length}/6)</span></CardTitle>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {g.screenshots.map((s) => (
                <li key={s.id} className="relative">
                  <img src={publicFileUrl(s.file.key)} alt="Ekran görüntüsü" className="aspect-video w-full rounded-md border-2 border-ink object-cover" />
                  {canWrite && (
                    <ActionForm action={removeScreenshotAction.bind(null, eventId, teamId, s.id)} confirm="Ekran görüntüsü kaldırılsın mı?" className="mt-1">
                      <button type="submit" className="text-xs text-danger underline">Kaldır</button>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
            {canWrite && g.screenshots.length < 6 && (
              <ActionForm action={addScreenshotAction.bind(null, eventId, teamId)} resetOnSuccess className="mt-3 flex flex-col gap-2">
                <FileUpload name="fileId" purpose="GAME_SCREENSHOT" accept="image/png,image/jpeg,image/webp" label="Görsel ekle" eventId={eventId} />
                <div><SubmitButton size="sm" variant="outline">Ekle</SubmitButton></div>
              </ActionForm>
            )}
          </Card>
          <Card>
            <CardTitle as="h3">Üyeler ve görevleri</CardTitle>
            <ActionForm action={saveCreditsAction.bind(null, eventId, teamId)} className="mt-3 flex flex-col gap-3">
              <fieldset disabled={!canWrite} className="contents">
                {d.members.map((m) => (
                  <Field key={m.userId} name={`credit.${m.userId}`} label={fullName(m.user)}>
                    <Input name={`credit.${m.userId}`} defaultValue={credit.get(m.userId) ?? ""} placeholder="Programlama, seviye tasarımı" maxLength={120} />
                  </Field>
                ))}
                {canWrite && <div><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></div>}
              </fieldset>
            </ActionForm>
          </Card>
          <StickyNote>HTML5 derlemeler ayrı bir alan adında, sandbox içinde açılır: oyun kodu sitenin oturumuna ve verilerine erişemez.</StickyNote>
        </aside>
      </div>
    </>
  );
}
