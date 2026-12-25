import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { getWorkspace } from "@/modules/jam/workspace";
import { teamFeedback } from "@/modules/jam/jury";
import { CATEGORY_LABEL } from "@/modules/jam/teams";
import { teamResources } from "@/modules/organization/resources";
import { or404, resolveTeamId } from "@/modules/jam/page-helpers";
import {
  addDevlogAction, createSupportAction, createTaskAction, deleteDevlogAction, deleteTaskAction, saveRepoAction, updateTaskAction, updateTeamProfileAction,
} from "@/modules/jam/actions";
import { JamClock, ThemeBanner } from "@/components/jam/theme-banner";
import { FileUpload } from "@/components/file-upload";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Takımım" };

const COLS = [
  { key: "TODO", label: "Yapılacak" },
  { key: "DOING", label: "Yapılıyor" },
  { key: "DONE", label: "Bitti" },
] as const;
const SUPPORT = { OPEN: ["Açık", "accent"], IN_PROGRESS: ["İlgileniliyor", "info"], RESOLVED: ["Çözüldü", "pine"] } as const;

function GearList({ title, items }: { title: string; items: Awaited<ReturnType<typeof teamResources>>["own"] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3 text-sm">
      <p className="font-semibold">{title}</p>
      <ul>{items.map((a) => <li key={a.id}>{a.quantity} × {a.equipment.name}{a.equipment.serialNo && <span className="font-mono text-xs text-muted"> · {a.equipment.serialNo}</span>}</li>)}</ul>
    </div>
  );
}

export default async function TeamPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ t?: string }> }) {
  const { eventId } = await params;
  const { t } = await searchParams;
  const { ctx, teamId } = await resolveTeamId(eventId, t);
  if (!teamId)
    return (
      <>
        <PageHeader eyebrow={ctx.event.name} title="Takımım" />
        <EmptyState title="Takımlar henüz kurulmadı">
          Organizatörler takımları oluşturduğunda burada takım arkadaşlarını, ortak yaratıcı girdileri ve çalışma alanını göreceksin. Bu sırada{" "}
          <Link className="underline" href={`/panel/e/${eventId}/katilimci/girdiler`}>yaratıcı girdilerini</Link> doldurmayı unutma.
        </EmptyState>
      </>
    );

  const w = await or404(getWorkspace(teamId));
  const place = await teamResources(teamId);
  const feedback = await teamFeedback(teamId);
  const q = w.asOrganizer && t ? `?t=${teamId}` : "";
  const B = `/panel/e/${eventId}`;
  const palette = w.creative.flatMap((m) => m.inputs.filter((i) => i.kind === "COLOR").map((i) => ({ v: i.value, by: m.name })));
  const concepts = w.creative.flatMap((m) => m.inputs.filter((i) => i.kind === "CONCEPT").map((i) => ({ v: i.value, by: m.name })));
  const sentences = w.creative.flatMap((m) => m.inputs.filter((i) => i.kind === "SENTENCE").map((i) => ({ v: i.value, by: m.name })));

  return (
    <>
      <PageHeader
        eyebrow={w.asOrganizer ? `${w.event.name} · organizatör görünümü` : w.event.name}
        title={
          <span className="flex items-center gap-3">
            {w.team.logoUrl && <img src={w.team.logoUrl} alt="" className="size-12 rounded-[10px] border-2 border-ink object-cover" />}
            {w.team.name}
          </span>
        }
        description={w.team.description ?? undefined}
        actions={<ButtonLink href={`${B}/takim/oyun${q}`} variant="accent">Oyun ve teslim →</ButtonLink>}
      />

      <div className="mb-6 grid gap-4 md:grid-cols-[1fr_260px]">
        <Card raised><ThemeBanner theme={w.theme} /></Card>
        <Card><JamClock state={w.state} jamStart={w.event.jamStart} jamEnd={w.event.jamEnd} />
          {w.game && <p className="mt-3 text-sm">{w.game._count.submissions} sürüm · {w.game.finalSubmissionId ? <Badge tone="pine">Kesinleşti</Badge> : <Badge tone="kraft">Kesinleşmedi</Badge>}</p>}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardTitle>Görev panosu</CardTitle>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {COLS.map((c) => {
                const tasks = w.tasks.filter((x) => x.status === c.key);
                return (
                  <section key={c.key} aria-label={c.label} className="rounded-[12px] border-2 border-dashed border-ink bg-paper p-3">
                    <h3 className="mb-2 flex items-center justify-between font-heading font-extrabold">{c.label} <Badge>{tasks.length}</Badge></h3>
                    <ul className="flex flex-col gap-2">
                      {tasks.map((task) => (
                        <li key={task.id} className="rounded-[10px] border-2 border-ink bg-card p-2.5 text-sm">
                          <p className="font-semibold">{task.title}</p>
                          {task.description && <p className="mt-1 text-xs text-ink-soft">{task.description}</p>}
                          <ActionForm action={updateTaskAction.bind(null, eventId, teamId, task.id)} className="mt-2 flex flex-wrap items-center gap-1.5">
                            <label className="sr-only" htmlFor={`st-${task.id}`}>Durum</label>
                            <select id={`st-${task.id}`} name="status" defaultValue={task.status} className="rounded-md border-2 border-ink bg-card px-1.5 py-1 text-xs">
                              {COLS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                            </select>
                            <label className="sr-only" htmlFor={`as-${task.id}`}>Sorumlu</label>
                            <select id={`as-${task.id}`} name="assigneeId" defaultValue={task.assigneeId ?? ""} className="rounded-md border-2 border-ink bg-card px-1.5 py-1 text-xs">
                              <option value="">Atanmamış</option>
                              {w.members.map((m) => <option key={m.userId} value={m.userId}>{m.user.firstName}</option>)}
                            </select>
                            <SubmitButton size="sm" variant="outline" pendingText="…">Kaydet</SubmitButton>
                          </ActionForm>
                          <ActionForm action={deleteTaskAction.bind(null, eventId, teamId, task.id)} confirm="Görev silinsin mi?" className="mt-1">
                            <button type="submit" className="text-xs text-danger underline">Sil</button>
                          </ActionForm>
                        </li>
                      ))}
                      {!tasks.length && <li className="text-xs text-muted">Boş</li>}
                    </ul>
                  </section>
                );
              })}
            </div>
            <ActionForm action={createTaskAction.bind(null, eventId, teamId)} resetOnSuccess className="mt-5 grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
              <Field name="title" label="Yeni görev"><Input name="title" placeholder="Ana menü ekranı" maxLength={120} /></Field>
              <Field name="assigneeId" label="Sorumlu">
                <Select name="assigneeId" defaultValue="">
                  <option value="">Atanmamış</option>
                  {w.members.map((m) => <option key={m.userId} value={m.userId}>{fullName(m.user)}</option>)}
                </Select>
              </Field>
              <SubmitButton>Ekle</SubmitButton>
            </ActionForm>
          </Card>

          <Card>
            <CardTitle>Geliştirme günlüğü</CardTitle>
            <ActionForm action={addDevlogAction.bind(null, eventId, teamId)} resetOnSuccess className="mt-4 flex flex-col gap-3">
              <Field name="title" label="Başlık"><Input name="title" maxLength={120} placeholder="İlk oynanabilir prototip" /></Field>
              <Field name="body" label="Ne yaptınız, ne öğrendiniz?"><Textarea name="body" maxLength={5000} /></Field>
              <div><SubmitButton variant="outline">Yayınla</SubmitButton></div>
            </ActionForm>
            <ol className="mt-5 flex flex-col gap-4 border-l-2 border-dashed border-ink pl-4">
              {w.devlogs.map((p) => (
                <li key={p.id}>
                  <p className="font-mono text-xs text-muted">{formatDate(p.createdAt, true)} · {fullName(p.author)}</p>
                  <p className="font-semibold">{p.title}</p>
                  <p className="whitespace-pre-line text-sm">{p.body}</p>
                  {(p.author.id === w.me.id || w.asOrganizer) && (
                    <ActionForm action={deleteDevlogAction.bind(null, eventId, teamId, p.id)} confirm="Yazı silinsin mi?">
                      <button type="submit" className="text-xs text-danger underline">Sil</button>
                    </ActionForm>
                  )}
                </li>
              ))}
              {!w.devlogs.length && <li className="text-sm text-muted">Henüz yazı yok. Kısa notlar bile jüriye süreci anlatır.</li>}
            </ol>
          </Card>

          <Card id="destek">
            <CardTitle>Destek talepleri</CardTitle>
            <p className="mt-1 text-sm text-ink-soft">Takıldığınız yerde eğitmen ve organizatörlere yazın; üstlenen kişi ve yanıt burada görünür.</p>
            <ul className="mt-4 flex flex-col gap-3">
              {w.support.map((s) => (
                <li key={s.id} className="rounded-[10px] border-2 border-ink p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{s.title}</strong>
                    <Badge tone={SUPPORT[s.status][1]}>{SUPPORT[s.status][0]}{s.assignee ? ` · ${fullName(s.assignee)}` : ""}</Badge>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-ink-soft">{s.body}</p>
                  {s.response && <p className="mt-2 rounded-md bg-pine/10 p-2"><strong>Yanıt:</strong> {s.response}</p>}
                  <p className="mt-1 text-xs text-muted">{s.requester.firstName} · {formatDate(s.createdAt, true)}</p>
                </li>
              ))}
            </ul>
            <ActionForm action={createSupportAction.bind(null, eventId, teamId)} resetOnSuccess className="mt-4 flex flex-col gap-3">
              <Field name="title" label="Konu"><Input name="title" maxLength={120} placeholder="Unity build WebGL'de açılmıyor" /></Field>
              <Field name="body" label="Ayrıntı"><Textarea name="body" maxLength={2000} /></Field>
              <div><SubmitButton variant="outline">Talep aç</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardTitle as="h3">Üyeler</CardTitle>
            <ul className="mt-3 flex flex-col gap-2">
              {w.members.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-2 text-sm">
                  <span><strong>{fullName(m.user)}</strong> <Badge tone={m.category === "DESIGNER" ? "kraft" : "info"}>{CATEGORY_LABEL[m.category]}</Badge></span>
                  {m.user.githubUsername && <a className="font-mono text-xs underline" href={`https://github.com/${m.user.githubUsername}`} target="_blank" rel="noopener noreferrer nofollow">@{m.user.githubUsername}</a>}
                </li>
              ))}
            </ul>
          </Card>

          {(place.workspace || place.own.length > 0) && (
            <Card>
              <CardTitle as="h3">Yeriniz ve ekipmanınız</CardTitle>
              <p className="mt-2 text-sm">{place.workspace ? <>Çalışma alanı: <strong>{place.workspace}</strong></> : "Çalışma alanınız henüz belirlenmedi."}</p>
              <GearList title="Takımınıza ayrılan" items={place.own} />
              <GearList title="Alanda ortak kullanılan" items={place.shared} />
            </Card>
          )}

          <Card>
            <CardTitle as="h3">İlham panosu</CardTitle>
            {palette.length > 0 && (
              <ul aria-label="Takım paleti" className="mt-3 flex flex-wrap gap-2">
                {palette.map((p, i) => (
                  <li key={i} title={`${p.v} · ${p.by}`} className="flex flex-col items-center gap-1">
                    <span className="block size-10 rounded-full border-2 border-ink" style={{ background: p.v }} />
                    <span className="font-mono text-[10px]">{p.v}</span>
                  </li>
                ))}
              </ul>
            )}
            {concepts.length > 0 && <p className="mt-3 flex flex-wrap gap-1.5">{concepts.map((c, i) => <Badge key={i} tone="highlight">{c.v}</Badge>)}</p>}
            {sentences.map((s, i) => <blockquote key={i} className="mt-3 border-l-4 border-accent pl-3 text-sm italic">“{s.v}” <span className="not-italic text-muted">— {s.by}</span></blockquote>)}
            {!palette.length && !concepts.length && !sentences.length && <p className="mt-2 text-sm text-muted">Üyeler henüz yaratıcı girdi eklemedi.</p>}
          </Card>

          <Card>
            <CardTitle as="h3">Kaynak kodu</CardTitle>
            <ActionForm action={saveRepoAction.bind(null, eventId, teamId)} className="mt-3 flex flex-col gap-2">
              <Field name="repoUrl" label="GitHub / GitLab deposu"><Input name="repoUrl" type="url" defaultValue={w.game?.repoUrl ?? ""} placeholder="https://github.com/takim/oyun" /></Field>
              <div><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></div>
            </ActionForm>
          </Card>

          <Card>
            <CardTitle as="h3">Takım profili</CardTitle>
            <ActionForm action={updateTeamProfileAction.bind(null, eventId, teamId)} className="mt-3 flex flex-col gap-3">
              <Field name="name" label="Takım adı"><Input name="name" defaultValue={w.team.name} maxLength={40} /></Field>
              <Field name="description" label="Kısa tanıtım"><Textarea name="description" defaultValue={w.team.description ?? ""} maxLength={500} /></Field>
              <FileUpload name="logoFileId" purpose="TEAM_LOGO" accept="image/png,image/jpeg,image/webp" label="Logo (PNG/JPG/WebP, en çok 2 MB)" eventId={eventId} />
              <div><SubmitButton size="sm">Profili kaydet</SubmitButton></div>
            </ActionForm>
          </Card>

          {w.event.rules && (
            <Card>
              <CardTitle as="h3">Yarışma kuralları</CardTitle>
              <p className="mt-2 whitespace-pre-line text-sm">{w.event.rules}</p>
            </Card>
          )}

          {feedback && feedback.length > 0 && (
            <Card>
              <CardTitle as="h3">Jüri geri bildirimleri</CardTitle>
              <ul className="mt-3 flex flex-col gap-3 text-sm">
                {feedback.map((f, i) => <li key={i} className="rounded-md border-2 border-dashed border-ink p-2"><p className="whitespace-pre-line">{f.feedback}</p><p className="mt-1 font-mono text-xs text-muted">Puan: {f.total.toFixed(1)} / 100</p></li>)}
              </ul>
            </Card>
          )}
          <StickyNote>Takım değişiklikleri organizatörlerce gerekçeyle yapılır ve kayıt altına alınır.</StickyNote>
        </aside>
      </div>
    </>
  );
}
