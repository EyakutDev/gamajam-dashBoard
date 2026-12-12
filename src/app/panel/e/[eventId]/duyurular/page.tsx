import type { Announcement, EventRole } from "@prisma/client";
import { formatDate } from "@/lib/utils";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { readSettings } from "@/modules/events/settings";
import { listForOrganizer, ROLE_LABEL } from "@/modules/announce/service";
import { createAnnouncementAction, deleteAnnouncementAction, publishNowAction, updateAnnouncementAction } from "@/modules/announce/actions";
import { ActionForm, Checkbox, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Duyurular" };
export const dynamic = "force-dynamic";

const ROLES = Object.keys(ROLE_LABEL) as EventRole[];
const TEAMS = { sent: "Teams'e gitti", failed: "Teams hatası", not_configured: "Teams ayarlı değil", skipped: "" } as Record<string, string>;

function Fields({ a, teamsReady, published }: { a?: Announcement; teamsReady: boolean; published?: boolean }) {
  return (
    <>
      <Field name="title" label="Başlık" required><Input name="title" defaultValue={a?.title} maxLength={140} /></Field>
      <Field name="body" label="Metin" required><Textarea name="body" defaultValue={a?.body} maxLength={8000} className="min-h-36" /></Field>
      <fieldset disabled={published} className="flex flex-col gap-4 disabled:opacity-60">
        <div>
          <p className="text-sm font-semibold">Kime</p>
          <p className="text-xs text-ink-soft">Hiçbiri seçilmezse etkinlikteki herkese gider.</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {ROLES.map((r) => <Checkbox key={r} name="audience" value={r} label={ROLE_LABEL[r]} defaultChecked={a?.audience.includes(r)} />)}
          </div>
        </div>
        <Field name="publishAt" label="Yayın zamanı" hint="Boş bırakılırsa hemen yayınlanır.">
          <Input name="publishAt" type="datetime-local" defaultValue={a && a.publishAt > new Date() ? toLocalInput(a.publishAt) : ""} className="sm:w-72" />
        </Field>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Checkbox name="sendEmail" label="E-postayla da gönder" defaultChecked={a?.sendEmail} />
          <Checkbox name="postToTeams" label={teamsReady ? "Teams kanalına da gönder" : "Teams kanalı (önce ayarlardan webhook ekleyin)"} defaultChecked={a?.postToTeams} disabled={!teamsReady} />
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <Checkbox name="isPublic" label="Etkinlik sayfasında herkese göster" defaultChecked={a?.isPublic} />
        <Checkbox name="pinned" label="Panoda en üste sabitle" defaultChecked={a?.pinned} />
      </div>
    </>
  );
}

export default async function AnnouncementsAdmin({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const items = await listForOrganizer(eventId);
  const teamsReady = !!readSettings(event.settings).integrations.teamsWebhookUrl;

  return (
    <>
      <PageHeader eyebrow={event.name} title="Duyurular" description="Rol bazlı hedefleme, planlanmış yayın, uygulama içi bildirim, e-posta ve Teams kanalı. Okunma durumu, alıcıların duyuruyu açmasından hesaplanır." />
      <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
        <Card raised className="self-start">
          <CardTitle>Yeni duyuru</CardTitle>
          <ActionForm action={createAnnouncementAction.bind(null, eventId)} resetOnSuccess className="mt-4 flex flex-col gap-4">
            <Fields teamsReady={teamsReady} />
            <div><SubmitButton variant="accent">Yayınla / planla</SubmitButton></div>
          </ActionForm>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          {!items.length && <EmptyState title="Henüz duyuru yok">İlk duyuruyu soldan oluşturun. Örn. “Jam açılışı yarın 10:00’da Amfi-1’de”.</EmptyState>}
          {items.map((a) => {
            const published = !!a.dispatchedAt;
            const info = (a.dispatchInfo ?? {}) as { recipients?: number; emails?: number; teams?: string };
            const pct = a.stats.recipients ? Math.round((a.stats.read / a.stats.recipients) * 100) : 0;
            return (
              <Card key={a.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-heading text-xl font-extrabold">{a.pinned && "📌 "}{a.title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      {published ? <Badge tone="pine">Yayında</Badge> : <Badge tone="kraft">Planlandı</Badge>}
                      {formatDate(a.publishAt, true)} · {a.audience.length ? a.audience.map((r) => ROLE_LABEL[r]).join(", ") : "Herkes"}
                      {a.isPublic && <Badge tone="info">Herkese açık</Badge>}
                      {a.sendEmail && <Badge>E-posta{info.emails ? ` · ${info.emails}` : ""}</Badge>}
                      {info.teams && TEAMS[info.teams] && <Badge tone={info.teams === "sent" ? "pine" : "danger"}>{TEAMS[info.teams]}</Badge>}
                    </p>
                  </div>
                  {published && (
                    <div className="min-w-40 text-right">
                      <p className="font-mono text-sm"><strong>{a.stats.read}</strong> / {a.stats.recipients} okudu</p>
                      <div className="mt-1 h-2 rounded-full border border-ink bg-card" role="img" aria-label={`Okunma oranı yüzde ${pct}`}>
                        <div className="h-full rounded-full bg-pine" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>
                <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm">{a.body}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {!published && (
                    <ActionForm action={publishNowAction.bind(null, eventId, a.id)} confirm="Duyuru şimdi yayınlansın mı?">
                      <SubmitButton size="sm" variant="outline">Şimdi yayınla</SubmitButton>
                    </ActionForm>
                  )}
                  <ActionForm action={deleteAnnouncementAction.bind(null, eventId, a.id)} confirm={published ? "Yayınlanmış duyuru ve bildirimleri silinsin mi? Gönderilmiş e-postalar geri alınamaz." : "Planlanmış duyuru silinsin mi?"}>
                    <button type="submit" className="text-sm text-danger underline">Sil</button>
                  </ActionForm>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold underline">Düzenle</summary>
                  {published && <p className="mt-2 text-xs text-ink-soft">Yayınlanmış duyuruda hedef kitle ve zaman değişmez; metin düzeltmesi alıcılara yeniden gönderilmez.</p>}
                  <ActionForm action={updateAnnouncementAction.bind(null, eventId, a.id)} className="mt-3 flex flex-col gap-4">
                    <Fields a={a} teamsReady={teamsReady} published={published} />
                    <div><SubmitButton size="sm">Kaydet</SubmitButton></div>
                  </ActionForm>
                </details>
              </Card>
            );
          })}
          <StickyNote>Planlanmış duyurular birkaç dakika içinde, zamanı gelince gönderilir. Yayın anına kadar katılımcılar duyuruyu göremez.</StickyNote>
        </div>
      </div>
    </>
  );
}
