import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { teamsOverview, CATEGORY_LABEL, type GenResult } from "@/modules/jam/teams";
import { creativeCompletion } from "@/modules/jam/creative";
import { applyTeamsAction, discardPreviewAction, moveMemberAction, previewTeamsAction } from "@/modules/jam/actions";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, Stat, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Takımlar" };

const ACTION: Record<string, string> = { generated: "oluşturuldu", moved_in: "katıldı", moved_out: "ayrıldı (taşındı)", removed: "çıkarıldı", added: "eklendi", left: "ayrıldı" };

export default async function TeamsAdminPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const [o, cc] = await Promise.all([teamsOverview(eventId), creativeCompletion(eventId)]);
  const need = { PROGRAMMER: o.rule.teamCount * o.rule.programmersPerTeam, DESIGNER: o.rule.teamCount * o.rule.designersPerTeam };
  const preview = o.preview ? (o.preview.result as unknown as GenResult) : null;
  const B = `/panel/e/${eventId}`;
  const people = [...o.teams.flatMap((t) => t.members.map((m) => ({ id: m.userId, name: fullName(m.user), team: t.name }))), ...o.unassigned.map((p) => ({ id: p.id, name: p.name, team: "takımsız" }))];

  return (
    <>
      <PageHeader
        eyebrow={event.name}
        title="Takımlar"
        description={`Kural: ${o.rule.teamCount} takım × (${o.rule.programmersPerTeam} programcı + ${o.rule.designersPerTeam} tasarımcı). Kural ayarlardan değiştirilebilir; yetersiz kişi varsa tutarsız takım üretilmez.`}
        actions={<Link href={`${B}/ayarlar`} className="underline">Takım kuralları →</Link>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Programcı" value={`${o.counts.PROGRAMMER} / ${need.PROGRAMMER}`} tone={o.counts.PROGRAMMER >= need.PROGRAMMER ? "pine" : "accent"} />
        <Stat label="Tasarımcı" value={`${o.counts.DESIGNER} / ${need.DESIGNER}`} tone={o.counts.DESIGNER >= need.DESIGNER ? "pine" : "accent"} />
        <Stat label="Takım" value={o.teams.length} />
        <Stat label="Yaratıcı girdi tamam" value={`${cc.complete} / ${cc.list.length}`} tone="kraft" />
      </div>

      <Card raised className="mb-6">
        <CardTitle>Otomatik oluşturma</CardTitle>
        <p className="mt-1 max-w-3xl text-sm text-ink-soft">
          Katılımcılar başvuru puanına göre yılan sırasıyla dağıtılır (her takımın gücü dengelenir); aynı puandakiler rastgele tohumla karıştırılır. Önce ön izleme oluşur,
          uygulanana kadar hiçbir takım değişmez. Tohum kaydedildiği için sonuç tekrar üretilebilir.
        </p>
        {o.locked && <p className="mt-3 text-sm font-semibold text-accent">Takımlarda çalışma başladı; toplu yeniden oluşturma kapalı. Aşağıdan tek tek değişiklik yapın.</p>}
        {!o.locked && (
          <ActionForm action={previewTeamsAction.bind(null, eventId)} className="mt-4">
            <SubmitButton variant="outline">{preview ? "Yeni ön izleme oluştur" : "Ön izleme oluştur"}</SubmitButton>
          </ActionForm>
        )}
        {preview && o.preview && (
          <div className="mt-5 rounded-[12px] border-2 border-dashed border-ink p-4">
            <p className="font-mono text-xs text-muted">Ön izleme · {formatDate(o.preview.createdAt, true)} · tohum {o.preview.seed}</p>
            {preview.warnings.map((w, i) => <p key={i} className="mt-2 text-sm font-semibold text-kraft">⚠ {w}</p>)}
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {preview.teams.map((t) => (
                <div key={t.name} className="rounded-[10px] border-2 border-ink bg-card p-3 text-sm">
                  <p className="font-heading font-extrabold">{t.name}</p>
                  <ul className="mt-1">{t.members.map((m) => <li key={m.id}>{m.name} <span className="text-xs text-muted">{m.category === "DESIGNER" ? "T" : "P"}{m.score != null ? ` · ${m.score}` : ""}</span></li>)}</ul>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <ActionForm action={applyTeamsAction.bind(null, eventId, o.preview.id)} confirm={o.teams.length ? "Mevcut takımlar silinip bu ön izleme uygulanacak. Emin misiniz?" : "Takımlar oluşturulsun ve üyelere bildirilsin mi?"}>
                <SubmitButton variant="accent">Uygula</SubmitButton>
              </ActionForm>
              <ActionForm action={discardPreviewAction.bind(null, eventId, o.preview.id)}>
                <SubmitButton variant="outline">Vazgeç</SubmitButton>
              </ActionForm>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {o.teams.map((t) => (
            <Card key={t.id} className={t.issues.length ? "border-accent" : undefined}>
              <div className="flex items-start justify-between gap-2">
                <CardTitle as="h3">{t.name}</CardTitle>
                <Link href={`${B}/takim?t=${t.id}`} className="text-sm underline">Çalışma alanı</Link>
              </div>
              {t.issues.length > 0 && <p className="mt-1 text-xs font-semibold text-accent">⚠ {t.issues.join(", ")}</p>}
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {t.members.map((m) => (
                  <li key={m.userId} className="flex items-center justify-between gap-2">
                    <span>{fullName(m.user)} <Badge tone={m.category === "DESIGNER" ? "kraft" : "info"}>{CATEGORY_LABEL[m.category]}</Badge></span>
                    {m.user.githubUsername && <a className="font-mono text-xs underline" href={`https://github.com/${m.user.githubUsername}`} target="_blank" rel="noopener noreferrer nofollow">gh</a>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          {!o.teams.length && <p className="text-sm text-muted">Henüz takım yok.</p>}
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardTitle as="h3">Elle değişiklik</CardTitle>
            <p className="mt-1 text-xs text-ink-soft">Gerekçe zorunlu; değişiklik takım geçmişine ve denetim kaydına yazılır, kişiye bildirilir.</p>
            <ActionForm action={moveMemberAction.bind(null, eventId)} resetOnSuccess className="mt-3 flex flex-col gap-3">
              <Field name="userId" label="Kişi">
                <Select name="userId" defaultValue="">
                  <option value="" disabled>Seçin</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.team})</option>)}
                </Select>
              </Field>
              <Field name="toTeamId" label="Hedef">
                <Select name="toTeamId" defaultValue="">
                  <option value="">Takımdan çıkar</option>
                  {o.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
              <Field name="reason" label="Gerekçe"><Input name="reason" maxLength={300} placeholder="Sağlık nedeniyle ayrıldı" /></Field>
              <div><SubmitButton size="sm">Uygula</SubmitButton></div>
            </ActionForm>
          </Card>
          {(o.unassigned.length > 0 || o.noCategory.length > 0) && (
            <Card>
              <CardTitle as="h3">Takımsız katılımcılar</CardTitle>
              <ul className="mt-2 text-sm">{o.unassigned.map((p) => <li key={p.id}>{p.name} · {CATEGORY_LABEL[p.category]}</li>)}</ul>
              {o.noCategory.length > 0 && <p className="mt-2 text-xs text-muted">Başvurusu olmayan: {o.noCategory.join(", ")}</p>}
            </Card>
          )}
          <Card>
            <CardTitle as="h3">Yaratıcı girdi eksikleri</CardTitle>
            <ul className="mt-2 max-h-60 overflow-auto text-sm">
              {cc.list.filter((p) => p.filled < cc.required).map((p) => <li key={p.id}>{fullName(p)} · {p.filled}/{cc.required}</li>)}
              {cc.list.every((p) => p.filled >= cc.required) && <li className="text-muted">Herkes tamamladı.</li>}
            </ul>
          </Card>
          <StickyNote>Katılımcı ayrıldığında (iptal ya da rol kaldırma) takımdan otomatik çıkar, görevleri boşa düşer ve takıma bildirilir.</StickyNote>
        </aside>
      </div>

      <Card className="mt-6">
        <CardTitle>Takım geçmişi</CardTitle>
        <div className="mt-3">
          <Table caption="Son takım değişiklikleri">
            <thead><tr><Th>Zaman</Th><Th>Takım</Th><Th>Kişi</Th><Th>İşlem</Th><Th>Gerekçe</Th><Th>Yapan</Th></tr></thead>
            <tbody>
              {o.changes.filter((c) => c.action !== "generated").concat(o.changes.filter((c) => c.action === "generated").slice(0, 5)).map((c) => (
                <tr key={c.id}>
                  <Td className="whitespace-nowrap text-xs">{formatDate(c.createdAt, true)}</Td>
                  <Td>{c.team.name}</Td>
                  <Td>{fullName(c.user)}</Td>
                  <Td>{ACTION[c.action] ?? c.action}</Td>
                  <Td className="text-xs">{c.reason}</Td>
                  <Td className="text-xs">{c.actor}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
    </>
  );
}
