import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { getApplicationDetail } from "@/modules/applications/review";
import { getFormConfig } from "@/modules/applications/form-fields";
import { getGithubSummary } from "@/modules/github/service";
import { CATEGORY_LABEL } from "@/modules/applications/selection";
import { participantTeamsAction, refreshGithubAction, saveReviewAction, studentVerifiedAction, transcriptAction } from "@/modules/applications/actions";
import { AppStatusBadge, LIST_LABEL } from "@/components/application-status";
import { GithubCard } from "@/components/github-card";
import { TranscriptButton } from "@/components/transcript-button";
import { TeamsMessageButton } from "@/components/teams-message";
import { ActionForm, Field, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, Eyebrow } from "@/components/ui/card";
import { Badge, Stamp } from "@/components/ui/badge";

export const metadata = { title: "Başvuru detayı" };

export default async function ApplicationDetail({ params }: { params: Promise<{ eventId: string; appId: string }> }) {
  const { eventId, appId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  let d: Awaited<ReturnType<typeof getApplicationDetail>>;
  try {
    d = await getApplicationDetail(eventId, appId);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { app, criteria, mine, others, canSeeOthers, history } = d;
  const [github, form] = await Promise.all([getGithubSummary(app.githubUsername), getFormConfig(eventId)]);
  const myScores = new Map(mine?.scores.map((s) => [s.criterionId, s.score]) ?? []);
  const extra = (app.extra ?? {}) as Record<string, unknown>;
  const decided = !["SUBMITTED", "WAITLISTED"].includes(app.status);
  const B = `/panel/e/${eventId}/basvurular`;

  return (
    <>
      <Link href={B} className="mb-4 inline-block text-sm underline">← Başvurular</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Eyebrow>{CATEGORY_LABEL[app.category]} · {app.department.name} · {app.classYear}. sınıf</Eyebrow>
          <h1 className="mt-1 text-4xl font-extrabold">{fullName(app)}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <AppStatusBadge status={app.status} />
            {app.selectionList !== "NONE" && <Badge tone="highlight">{LIST_LABEL[app.selectionList]} listesi{app.rank ? ` · #${app.rank}` : ""}</Badge>}
            {app.previouslyRejected && <Stamp tone="kraft">Önceki yıl reddedildi</Stamp>}
            {app.finalScore != null && <Badge tone="info">Nihai puan {Number(app.finalScore).toFixed(2)}</Badge>}
          </div>
        </div>
        {app.status === "ACCEPTED" && (
          <div className="w-full max-w-sm">
            <TeamsMessageButton action={participantTeamsAction.bind(null, eventId)} hidden={{ appId }} label="Teams kabul mesajı oluştur" />
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardTitle>Başvuru bilgileri</CardTitle>
            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                ["E-posta", app.email], ["Öğrenci no", app.studentNo], ["Telefon", app.phone], ["Fakülte", app.faculty.name],
                ["Genel not ortalaması", app.gpa.toFixed(2)], ["Başvuru", formatDate(app.submittedAt, true)],
              ].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
              {app.portfolioUrl && <div className="sm:col-span-2"><dt className="text-muted">Portfolyo</dt><dd><a href={app.portfolioUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline">{app.portfolioUrl} ↗</a></dd></div>}
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t-2 border-dashed border-line-strong pt-4">
              <TranscriptButton action={transcriptAction.bind(null, eventId, appId)} />
              <ActionForm action={studentVerifiedAction.bind(null, eventId, appId)} className="flex items-center gap-2">
                <input type="hidden" name="verified" value={app.studentVerifiedAt ? "0" : "1"} />
                {app.studentVerifiedAt ? <Badge tone="pine">Öğrencilik doğrulandı · {formatDate(app.studentVerifiedAt)}</Badge> : <Badge tone="kraft">Öğrencilik elle doğrulanmadı</Badge>}
                <SubmitButton size="sm" variant="ghost">{app.studentVerifiedAt ? "Geri al" : "Transkripte göre doğrula"}</SubmitButton>
              </ActionForm>
            </div>
          </Card>

          {[["Deneyim", app.experience], ["Teknolojiler", app.technologies], ["Motivasyon", app.motivation]].some(([, v]) => v) && (
            <Card>
              <CardTitle>Anlatımı</CardTitle>
              {[["Deneyim", app.experience], ["Teknolojiler", app.technologies], ["Motivasyon", app.motivation]].map(([k, v]) => v && (
                <div key={k} className="mt-4"><h3 className="font-mono text-xs font-bold uppercase text-muted">{k}</h3><p className="mt-1 whitespace-pre-line leading-relaxed">{v}</p></div>
              ))}
              {form.custom.filter((c) => extra[c.key] !== undefined && extra[c.key] !== "").map((c) => (
                <div key={c.key} className="mt-4"><h3 className="font-mono text-xs font-bold uppercase text-muted">{c.label}</h3><p className="mt-1 whitespace-pre-line">{typeof extra[c.key] === "boolean" ? (extra[c.key] ? "Evet" : "Hayır") : String(extra[c.key])}</p></div>
              ))}
            </Card>
          )}

          <Card>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>GitHub</CardTitle>
              {app.githubUsername && <ActionForm action={refreshGithubAction.bind(null, eventId, appId)}><SubmitButton size="sm" variant="ghost">Yenile</SubmitButton></ActionForm>}
            </div>
            <div className="mt-4"><GithubCard result={github} username={app.githubUsername} /></div>
          </Card>

          {history.length > 0 && (
            <Card>
              <CardTitle>Önceki başvuruları</CardTitle>
              <ul className="mt-3 flex flex-col gap-2 text-sm">{history.map((h) => <li key={h.id} className="flex items-center gap-2">{h.event.name} ({h.event.year}) <AppStatusBadge status={h.status} /></li>)}</ul>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card raised className="xl:sticky xl:top-4">
            <CardTitle>Benim değerlendirmem</CardTitle>
            {mine?.status === "SUBMITTED" && <p className="mt-1 text-xs text-pine">Gönderildi · {formatDate(mine.submittedAt, true)} · toplam {Number(mine.total).toFixed(1)}/100. Karar verilene kadar güncelleyebilirsiniz.</p>}
            {criteria.length === 0 ? (
              <p className="mt-3 text-sm">Önce <Link className="underline" href={`/panel/e/${eventId}/kriterler`}>kriterleri</Link> tanımlayın.</p>
            ) : decided ? (
              <p className="mt-3 text-sm text-ink-soft">Bu başvuru için karar verildi; puanlar kilitli.</p>
            ) : (
              <ActionForm action={saveReviewAction.bind(null, eventId, appId)} className="mt-4 flex flex-col gap-4">
                {criteria.map((c) => (
                  <Field key={c.id} name={`score.${c.id}`} label={<>{c.name} <span className="font-mono text-xs text-muted">ağırlık %{Math.round(Number(c.weight) * 100)}</span></>} hint={c.description ?? undefined}>
                    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={c.name}>
                      {Array.from({ length: c.maxScore - c.minScore + 1 }, (_, i) => c.minScore + i).map((n) => (
                        <label key={n} className="cursor-pointer">
                          <input type="radio" name={`score.${c.id}`} value={n} defaultChecked={myScores.get(c.id) === n} className="peer sr-only" />
                          <span className="flex size-9 items-center justify-center rounded-lg border-2 border-ink bg-card font-mono text-sm font-bold peer-checked:bg-ink peer-checked:text-bg peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-info">{n}</span>
                        </label>
                      ))}
                    </div>
                  </Field>
                ))}
                <Field name="privateNote" label="Özel not" hint="Yalnızca siz görürsünüz.">
                  <Textarea name="privateNote" defaultValue={mine?.privateNote ?? ""} rows={3} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <SubmitButton name="intent" value="submit" variant="accent">Gönder</SubmitButton>
                  <SubmitButton name="intent" value="draft" variant="outline">Taslak kaydet</SubmitButton>
                </div>
              </ActionForm>
            )}
          </Card>
          <Card>
            <CardTitle>Diğer organizatörler</CardTitle>
            {others.length === 0 ? <p className="mt-2 text-sm text-muted">Henüz başka değerlendirme yok.</p> : (
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {others.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2">
                    <span>{fullName(o.reviewer)}</span>
                    <span className="font-mono font-bold">{canSeeOthers ? `${Number(o.total).toFixed(1)}` : "🔒 gizli"}</span>
                  </li>
                ))}
              </ul>
            )}
            {!canSeeOthers && others.length > 0 && <p className="mt-2 text-xs text-muted">Bağımsız değerlendirme için puanlar, kendi değerlendirmenizi gönderince görünür.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
