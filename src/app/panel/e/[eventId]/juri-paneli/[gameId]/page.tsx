import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { evaluationForm } from "@/modules/jam/jury";
import { or404 } from "@/modules/jam/page-helpers";
import { buildDownloadAction, saveEvaluationAction } from "@/modules/jam/actions";
import { GamePlayer } from "@/components/jam/game-player";
import { youtubeEmbed } from "@/lib/youtube";
import { TranscriptButton } from "@/components/transcript-button";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Oyun değerlendirmesi" };

export default async function EvaluatePage({ params }: { params: Promise<{ eventId: string; gameId: string }> }) {
  const { eventId, gameId } = await params;
  await requirePanelRole(eventId, "JURY");
  const d = await or404(evaluationForm(eventId, gameId));
  const g = d.game;
  const submitted = d.evaluation?.status === "SUBMITTED";
  const readOnly = submitted || d.locked;
  const trailer = youtubeEmbed(g.trailerUrl);

  return (
    <>
      <Link href={`/panel/e/${eventId}/juri-paneli`} className="mb-4 inline-block text-sm underline">← Oyun listesi</Link>
      <PageHeader eyebrow={`${g.team.name} · v${g.finalSubmission!.version} (${formatDate(g.finalSubmission!.createdAt, true)})`} title={g.title} description={g.genre ?? undefined} />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="flex min-w-0 flex-col gap-6">
          {d.playUrl && <GamePlayer src={d.playUrl} title={g.title} />}
          <Card>
            <CardTitle as="h3">Oyun hakkında</CardTitle>
            <p className="mt-2 whitespace-pre-line">{g.description}</p>
            {g.instructions && <><p className="mt-4 font-semibold">Nasıl oynanır</p><p className="whitespace-pre-line text-sm">{g.instructions}</p></>}
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {g.engine && <><dt className="text-muted">Motor</dt><dd>{g.engine}</dd></>}
              {g.technologies && <><dt className="text-muted">Teknolojiler</dt><dd>{g.technologies}</dd></>}
            </dl>
            <div className="mt-4 flex flex-wrap gap-3">
              {g.finalSubmission!.buildFileId && <TranscriptButton action={buildDownloadAction.bind(null, g.id)} label="Oyun dosyasını indir" />}
              {g.downloadUrl && <a className="underline" href={g.downloadUrl} target="_blank" rel="noopener noreferrer nofollow">Harici indirme ↗</a>}
              {g.repoUrl && <a className="underline" href={g.repoUrl} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu ↗</a>}
            </div>
            {g.finalSubmission!.notes && <p className="mt-3 text-xs text-muted">Sürüm notu: {g.finalSubmission!.notes}</p>}
          </Card>
          {trailer && (
            <div className="aspect-video overflow-hidden rounded-[12px] border-2 border-ink">
              <iframe src={trailer} title={`${g.title} tanıtım videosu`} allow="encrypted-media; picture-in-picture" allowFullScreen className="size-full" />
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <Card raised>
            <div className="flex items-center justify-between gap-2">
              <CardTitle as="h3">Puanlarınız</CardTitle>
              {submitted ? <Badge tone="pine">Onaylandı · kilitli</Badge> : d.evaluation ? <Badge tone="kraft">Taslak</Badge> : null}
            </div>
            {d.locked && <p className="mt-2 text-sm font-semibold">Sonuçlar yayımlandı; değerlendirmeler değiştirilemez.</p>}
            {!d.criteria.length ? <p className="mt-2 text-sm text-muted">Organizatör henüz kriter tanımlamadı.</p> : (
              <ActionForm action={saveEvaluationAction.bind(null, eventId, gameId)} className="mt-3 flex flex-col gap-4">
                <fieldset disabled={readOnly} className="contents">
                  {d.criteria.map((c) => (
                    <Field key={c.id} name={`score.${c.id}`} label={<>{c.name} <span className="font-normal text-muted">(ağırlık %{Math.round(Number(c.weight) * 100)} · {c.minScore}–{c.maxScore})</span></>} hint={c.description ?? undefined}>
                      <Input name={`score.${c.id}`} type="number" inputMode="numeric" min={c.minScore} max={c.maxScore} step={1} defaultValue={d.scores[c.id] ?? ""} className="w-28" />
                    </Field>
                  ))}
                  <Field name="feedback" label="Takıma yazılı geri bildirim" hint="Onay için en az 20 karakter. Sonuçlar açıklandıktan sonra takım görür; adınız gösterilmez.">
                    <Textarea name="feedback" defaultValue={d.evaluation?.feedback ?? ""} maxLength={4000} className="min-h-36" />
                  </Field>
                  {!readOnly && (
                    <div className="flex flex-wrap gap-2">
                      <SubmitButton variant="outline" name="intent" value="draft">Taslak kaydet</SubmitButton>
                      <SubmitButton variant="accent" name="intent" value="submit">Onayla ve kilitle</SubmitButton>
                    </div>
                  )}
                </fieldset>
              </ActionForm>
            )}
            {d.evaluation?.total != null && <p className="mt-3 font-mono text-sm">Ağırlıklı toplam: <strong>{Number(d.evaluation.total).toFixed(2)}</strong> / 100</p>}
          </Card>
          <StickyNote>Değerlendirmeniz bağımsızdır: diğer jürilerin puanlarını göremezsiniz, onlar da sizinkini. Onaydan sonra değişiklik yalnızca organizatörün gerekçeli yeniden açmasıyla mümkündür.</StickyNote>
        </aside>
      </div>
    </>
  );
}
