import Link from "next/link";
import type { Category, InviteStatus } from "@prisma/client";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { CATEGORY_LABEL, selectionOverview, type SelectionApp } from "@/modules/applications/selection";
import { readSettings } from "@/modules/events/settings";
import {
  acceptOneAction, acceptPrincipalsAction, buildListsAction, finalizeOthersAction, manualMoveAction, participantTeamsAction, resendAcceptanceAction,
} from "@/modules/applications/actions";
import { AppStatusBadge, LIST_LABEL } from "@/components/application-status";
import { TeamsMessageButton } from "@/components/teams-message";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge, type Tone } from "@/components/ui/badge";

export const metadata = { title: "Seçim ve kabul" };

const INVITE: Record<InviteStatus, [string, Tone]> = { PENDING: ["Onay bekliyor", "highlight"], CONFIRMED: ["Onayladı", "pine"], DECLINED: ["Reddetti", "accent"], EXPIRED: ["Süresi doldu", "neutral"] };
const MAIL: Record<string, [string, Tone]> = { PENDING: ["Kuyrukta", "neutral"], SENDING: ["Gönderiliyor", "info"], SENT: ["Gönderildi", "pine"], FAILED: ["Başarısız", "danger"] };

export default async function SelectionPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const { event, apps } = await selectionOverview(eventId);
  const s = readSettings(event.settings).selection;
  const by = (c: Category) => apps.filter((a) => a.category === c);
  const quota = { PROGRAMMER: event.quotaProgrammer, DESIGNER: event.quotaDesigner };
  const unscored = apps.filter((a) => a.status === "SUBMITTED" && a.finalScore == null).length;

  return (
    <>
      <PageHeader
        eyebrow="Seçim süreci"
        title="Seçim ve kabul"
        description={`Asil ve yedek listeler puan sırasına göre hazırlanır (eşitlikte: önceki yıl reddedilen → öncelikli sınıf → erken başvuru). Kabul edilen adayın hesabı otomatik açılır; ${s.acceptanceMethod === "TEMP_PASSWORD" ? "tek kullanımlık geçici şifre" : "şifre belirleme bağlantısı"} e-postayla gider ve ${s.confirmationDays} gün içinde katılımını onaylaması gerekir. Onaylamayan ya da reddeden adayın yerine sıradaki yedek otomatik davet edilir.`}
      />
      {unscored > 0 && <p className="mb-4 rounded-[12px] border-2 border-kraft bg-kraft/10 p-3 text-sm">{unscored} başvuru henüz puanlanmadı; puansız başvurular listelere girmez. <Link className="underline" href={`/panel/e/${eventId}/basvurular?mine=todo`}>Puanlanmayanlar</Link></p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(["PROGRAMMER", "DESIGNER"] as Category[]).map((c) => {
          const list = by(c);
          const acc = list.filter((a) => a.status === "ACCEPTED").length;
          return (
            <Stat key={c} label={`${CATEGORY_LABEL[c]} kontenjanı`} value={`${acc}/${quota[c]}`} tone={acc >= quota[c] ? "pine" : undefined}
              hint={`${list.filter((a) => a.selectionList === "PRINCIPAL" && a.status !== "ACCEPTED").length} asil bekliyor · ${list.filter((a) => a.selectionList === "RESERVE").length} yedek`} />
          );
        })}
        <Stat label="Onaylayan" value={apps.filter((a) => a.invite?.status === "CONFIRMED").length} hint={`${apps.filter((a) => a.invite?.status === "PENDING").length} onay bekliyor`} tone="kraft" />
        <Stat label="E-posta hatası" value={apps.filter((a) => a.mail?.status === "FAILED").length} hint="Otomatik yeniden denenir" tone="accent" />
      </div>

      <Card className="mb-6">
        <CardTitle>Adımlar</CardTitle>
        <ol className="mt-4 grid gap-4 md:grid-cols-3">
          <li className="flex flex-col gap-2 rounded-[12px] border-2 border-dashed border-ink p-4">
            <strong>1 · Listeleri hazırla</strong>
            <p className="text-sm text-ink-soft">Kalan kontenjana göre asil, ardından {s.reserveCount} yedek seçilir. Elle yapılmış (gerekçeli) değişiklikler korunur.</p>
            <ActionForm action={buildListsAction.bind(null, eventId)} className="mt-auto"><SubmitButton variant="outline" size="sm">Listeleri hazırla</SubmitButton></ActionForm>
          </li>
          <li className="flex flex-col gap-2 rounded-[12px] border-2 border-dashed border-ink p-4">
            <strong>2 · Asilleri kabul et</strong>
            <p className="text-sm text-ink-soft">Her kabul ayrı işlemdir; kontenjan veritabanı kilidiyle korunur, iki organizatör aynı anda bassa bile aşılmaz.</p>
            <ActionForm action={acceptPrincipalsAction.bind(null, eventId)} confirm="Asil listedeki tüm adaylar kabul edilecek ve hesapları açılacak. Devam edilsin mi?" className="mt-auto"><SubmitButton variant="pine" size="sm">Asilleri kabul et</SubmitButton></ActionForm>
          </li>
          <li className="flex flex-col gap-2 rounded-[12px] border-2 border-dashed border-ink p-4">
            <strong>3 · Diğerlerini bilgilendir</strong>
            <p className="text-sm text-ink-soft">Yedekler “yedek listede”, diğerleri “bu yıl olmadı” e-postası alır. Reddedilenler gelecek yıl öncelik kazanır.</p>
            <ActionForm action={finalizeOthersAction.bind(null, eventId)} confirm="Asil listede olmayan tüm değerlendirmedeki başvurular sonuçlandırılacak ve e-posta gönderilecek. Bu işlem geri alınamaz." className="mt-auto"><SubmitButton variant="danger" size="sm">Sonuçlandır</SubmitButton></ActionForm>
          </li>
        </ol>
      </Card>

      {(["PROGRAMMER", "DESIGNER"] as Category[]).map((c) => (
        <section key={c} className="mb-8">
          <h2 className="mb-3 text-2xl font-extrabold">{CATEGORY_LABEL[c]}lar</h2>
          <Table caption={`${CATEGORY_LABEL[c]} seçim listesi`}>
            <thead><tr><Th>#</Th><Th>Aday</Th><Th>Puan</Th><Th>Liste</Th><Th>Durum</Th><Th>Davet / e-posta</Th><Th>İşlem</Th></tr></thead>
            <tbody>{by(c).filter((a) => a.status !== "WITHDRAWN" || a.invite).map((a) => <Row key={a.id} a={a} eventId={eventId} />)}</tbody>
          </Table>
        </section>
      ))}
    </>
  );
}

function Row({ a, eventId }: { a: SelectionApp; eventId: string }) {
  const open = a.status === "SUBMITTED" || a.status === "WAITLISTED";
  return (
    <tr>
      <Td className="font-mono">{a.rank ?? "—"}</Td>
      <Td>
        <Link className="font-semibold hover:underline" href={`/panel/e/${eventId}/basvurular/${a.id}`}>{a.firstName} {a.lastName}</Link>
        <div className="text-xs text-muted">{a.department.name} · {a.classYear}. sınıf{a.previouslyRejected ? " · önceki red" : ""}</div>
        {a.manualReason && <div className="mt-1 text-xs italic text-kraft">Elle: {a.manualReason}</div>}
      </Td>
      <Td className="font-mono font-bold">{a.finalScore != null ? Number(a.finalScore).toFixed(2) : "—"}</Td>
      <Td>{a.selectionList === "NONE" ? <span className="text-muted">—</span> : <Badge tone={a.selectionList === "PRINCIPAL" ? "pine" : "kraft"}>{LIST_LABEL[a.selectionList]}</Badge>}</Td>
      <Td><AppStatusBadge status={a.status} /></Td>
      <Td>
        {a.invite && (() => { const [t, tone] = INVITE[a.invite.status]; return <div><Badge tone={tone}>{t}</Badge><div className="text-xs text-muted">son: {formatDate(a.invite.deadline, true)}{a.invite.fromReserve ? " · yedekten" : ""}</div></div>; })()}
        {a.mail && (() => { const [t, tone] = MAIL[a.mail.status] ?? ["?", "neutral"]; return <div className="mt-1"><Badge tone={tone}>E-posta: {t}</Badge>{a.mail.lastError && <div className={`max-w-48 truncate text-xs ${a.mail.status === "SENT" ? "text-muted" : "text-danger"}`} title={a.mail.lastError}>{a.mail.lastError}</div>}</div>; })()}
      </Td>
      <Td className="min-w-72">
        <div className="flex flex-col gap-2">
          {open && (
            <>
              <ActionForm action={acceptOneAction.bind(null, eventId, a.id)} confirm={`${a.firstName} ${a.lastName} kabul edilsin mi? Hesabı açılacak ve e-posta gönderilecek.`}>
                <SubmitButton size="sm" variant="pine">Kabul et</SubmitButton>
              </ActionForm>
              <ActionForm action={manualMoveAction.bind(null, eventId, a.id)} className="flex flex-wrap items-center gap-1">
                <label className="sr-only" htmlFor={`l-${a.id}`}>Liste</label>
                <select id={`l-${a.id}`} name="list" defaultValue={a.selectionList} className="rounded-lg border-2 border-ink bg-card px-1 py-1 text-xs">
                  <option value="PRINCIPAL">Asil</option><option value="RESERVE">Yedek</option><option value="NONE">Liste dışı</option>
                </select>
                <label className="sr-only" htmlFor={`r-${a.id}`}>Gerekçe</label>
                <input id={`r-${a.id}`} name="reason" placeholder="Gerekçe" className="w-28 rounded-lg border-2 border-ink bg-card px-2 py-1 text-xs" />
                <SubmitButton size="sm" variant="ghost">Taşı</SubmitButton>
              </ActionForm>
            </>
          )}
          {a.status === "ACCEPTED" && (
            <>
              <TeamsMessageButton action={participantTeamsAction.bind(null, eventId)} hidden={{ appId: a.id }} label="Teams mesajı" />
              {a.mail?.status === "FAILED" && <ActionForm action={resendAcceptanceAction.bind(null, eventId, a.id)}><SubmitButton size="sm" variant="outline">E-postayı yeniden gönder</SubmitButton></ActionForm>}
            </>
          )}
        </div>
      </Td>
    </tr>
  );
}
