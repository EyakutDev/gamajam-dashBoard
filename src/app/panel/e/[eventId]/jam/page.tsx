import Link from "next/link";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { jamMonitor } from "@/modules/jam/control";
import { saveRulesAction, saveThemeAction, setJamWindowAction } from "@/modules/jam/actions";
import { JamClock } from "@/components/jam/theme-banner";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, Stat, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Jam kontrol" };
export const dynamic = "force-dynamic";

const ago = (d: Date | null) => {
  if (!d) return "—";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 60 ? `${m} dk önce` : m < 1440 ? `${Math.round(m / 60)} sa önce` : formatDate(d);
};

export default async function JamControlPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const [m, theme] = await Promise.all([jamMonitor(eventId), db.jamTheme.findUnique({ where: { eventId } })]);
  const B = `/panel/e/${eventId}`;
  const finalized = m.rows.filter((r) => r.game?.finalSubmissionId).length;
  const submitted = m.rows.filter((r) => r.game?.submissions.length).length;

  return (
    <>
      <PageHeader eyebrow={event.name} title="Jam kontrol" description="Tema, süre ve kurallar; takımların geliştirme ve teslim durumunun canlı özeti." />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Card><JamClock state={m.state} jamStart={m.window.jamStart} jamEnd={m.window.jamEnd} /></Card>
        <Stat label="Teslim yapan takım" value={`${submitted} / ${m.rows.length}`} />
        <Stat label="Kesinleşen" value={`${finalized} / ${m.rows.length}`} tone="pine" />
        <Stat label="Açık destek talebi" value={m.openSupport} tone={m.openSupport ? "accent" : undefined} hint={<Link href={`${B}/destek`} className="underline">Destek masası</Link>} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardTitle as="h3">Yarışma teması</CardTitle>
          <p className="mt-1 text-xs text-ink-soft">Açıklama anına kadar katılımcı ekranlarına, API yanıtlarına ve denetim kaydına tema metni gitmez.</p>
          <ActionForm action={saveThemeAction.bind(null, eventId)} className="mt-3 flex flex-col gap-3">
            <Field name="title" label="Tema"><Input name="title" defaultValue={theme?.title ?? ""} maxLength={120} autoComplete="off" /></Field>
            <Field name="description" label="Açıklama"><Textarea name="description" defaultValue={theme?.description ?? ""} maxLength={2000} /></Field>
            <Field name="revealAt" label="Açıklanma zamanı"><Input name="revealAt" type="datetime-local" defaultValue={toLocalInput(theme?.revealAt ?? m.window.jamStart)} /></Field>
            <div className="flex items-center gap-2"><SubmitButton>Kaydet</SubmitButton>{theme && <Badge tone={theme.revealAt <= new Date() ? "pine" : "kraft"}>{theme.revealAt <= new Date() ? "Açıklandı" : "Mühürlü"}</Badge>}</div>
          </ActionForm>
        </Card>
        <Card>
          <CardTitle as="h3">Jam süresi</CardTitle>
          <p className="mt-1 text-xs text-ink-soft">Bitişi ileri almak süre uzatmasıdır: gerekçe ister, takımlara bildirilir ve denetim kaydına yazılır.</p>
          <ActionForm action={setJamWindowAction.bind(null, eventId)} className="mt-3 flex flex-col gap-3">
            <Field name="jamStart" label="Başlangıç"><Input name="jamStart" type="datetime-local" defaultValue={toLocalInput(m.window.jamStart)} /></Field>
            <Field name="jamEnd" label="Bitiş (teslim son anı)"><Input name="jamEnd" type="datetime-local" defaultValue={toLocalInput(m.window.jamEnd)} /></Field>
            <Field name="reason" label="Değişiklik gerekçesi"><Input name="reason" maxLength={300} placeholder="Elektrik kesintisi nedeniyle 30 dk uzatma" /></Field>
            <div><SubmitButton>Kaydet</SubmitButton></div>
          </ActionForm>
        </Card>
        <Card>
          <CardTitle as="h3">Kurallar</CardTitle>
          <ActionForm action={saveRulesAction.bind(null, eventId)} className="mt-3 flex flex-col gap-3">
            <Field name="rules" label="Takımların göreceği kurallar"><Textarea name="rules" defaultValue={m.window.rules ?? ""} className="min-h-56" maxLength={8000} /></Field>
            <div><SubmitButton variant="outline">Kaydet</SubmitButton></div>
          </ActionForm>
        </Card>
      </div>

      <Card className="mt-6">
        <CardTitle>Takım izleme</CardTitle>
        <div className="mt-3">
          <Table caption="Takımların geliştirme ve teslim durumu">
            <thead><tr><Th>Takım</Th><Th>Görevler</Th><Th>Devlog</Th><Th>Son hareket</Th><Th>Depo</Th><Th>Son sürüm</Th><Th>Durum</Th><Th>Destek</Th></tr></thead>
            <tbody>
              {m.rows.map((r) => {
                const last = r.game?.submissions[0];
                return (
                  <tr key={r.id}>
                    <Td><Link className="font-semibold underline" href={`${B}/takim?t=${r.id}`}>{r.name}</Link><br /><span className="text-xs text-muted">{r.members} üye</span></Td>
                    <Td>{r.tasks.done}/{r.tasks.total}</Td>
                    <Td>{r.devlogs}</Td>
                    <Td className="whitespace-nowrap text-xs">{ago(r.lastActivity)}</Td>
                    <Td>{r.game?.repoUrl ? <a className="text-xs underline" href={r.game.repoUrl} target="_blank" rel="noopener noreferrer nofollow">depo ↗</a> : <span className="text-xs text-muted">yok</span>}</Td>
                    <Td className="text-xs">{last ? <>v{last.version} · {formatDate(last.createdAt, true)}{last.isHtml5 && " · HTML5"}</> : "—"}</Td>
                    <Td>{r.game?.finalSubmissionId ? <Badge tone="pine">Kesinleşti</Badge> : last ? <Badge tone="kraft">Taslak</Badge> : <Badge tone="danger">Teslim yok</Badge>}</Td>
                    <Td>{r.openSupport ? <Badge tone="accent">{r.openSupport} açık</Badge> : "—"}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      </Card>
      <StickyNote className="mt-6">Süre bittiğinde kesinleştirilmemiş oyunlarda son sürüm otomatik olarak jüri sürümü olur (zamanlanmış iş, birkaç dakika içinde).</StickyNote>
    </>
  );
}
