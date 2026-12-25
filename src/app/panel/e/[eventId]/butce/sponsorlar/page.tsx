import { formatDate, formatMoney } from "@/lib/utils";
import { moneyInput } from "@/lib/money";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { SPONSOR_LABEL } from "@/modules/events/labels";
import { listSponsors } from "@/modules/organization/sponsors";
import { collectCashAction, deleteItemAction, deleteSponsorAction, saveSponsorAction } from "@/modules/organization/actions";
import { FileUpload } from "@/components/file-upload";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExportLinks, SubNav } from "@/components/ui/sub-nav";

export const metadata = { title: "Sponsorlar" };
type Sponsor = Awaited<ReturnType<typeof listSponsors>>[number];

function SponsorFields({ eventId, s }: { eventId: string; s?: Sponsor }) {
  return (
    <>
      <Field name="name" label="Ad" required><Input name="name" defaultValue={s?.name} maxLength={100} /></Field>
      <Field name="category" label="Kategori"><Select name="category" defaultValue={s?.category ?? "SUPPORTER"}>{Object.entries(SPONSOR_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field name="url" label="Bağlantı"><Input name="url" type="url" defaultValue={s?.url ?? ""} placeholder="https://" /></Field>
      <Field name="cashAmount" label="Nakdi destek taahhüdü (₺)" hint="Yalnızca organizatörler görür"><Input name="cashAmount" inputMode="decimal" defaultValue={moneyInput(s?.cashAmount)} placeholder="25.000" /></Field>
      <Field name="inKindDescription" label="Ayni destek"><Input name="inKindDescription" defaultValue={s?.inKindDescription ?? ""} maxLength={300} placeholder="10 grafik tablet, hediye çekleri" /></Field>
      <Field name="inKindValue" label="Ayni desteğin tahmini değeri (₺)"><Input name="inKindValue" inputMode="decimal" defaultValue={moneyInput(s?.inKindValue)} /></Field>
      <Field name="order" label="Kategori içindeki sırası"><Input name="order" type="number" min={0} max={999} defaultValue={s?.order ?? 0} /></Field>
      <FileUpload name="logoFileId" purpose="EVENT_ASSET" accept="image/png,image/jpeg,image/webp" label={s?.logoUrl ? "Logoyu değiştir" : "Logo"} hint="PNG, JPG ya da WebP; en çok 5 MB" eventId={eventId} />
      {s?.logoUrl && <Checkbox name="removeLogo" label="Mevcut logoyu kaldır" />}
    </>
  );
}

export default async function SponsorsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const list = await listSponsors(eventId);
  const B = `/panel/e/${eventId}`;
  const locked = event.status === "ARCHIVED";
  return (
    <>
      <PageHeader eyebrow="Organizasyon" title="Sponsorlar" description="Ad, logo, kategori ve bağlantı etkinlik sayfasında görünür. Tutarlar ve ayni destek yalnızca organizatörlere açıktır." actions={<ExportLinks kind="sponsors" eventId={eventId} />} />
      <SubNav label="Bütçe sayfaları" current={`${B}/butce/sponsorlar`} items={[{ href: `${B}/butce`, label: "Bütçe ve maliyet" }, { href: `${B}/butce/sponsorlar`, label: "Sponsorlar" }]} />
      {locked && <p className="mb-4 text-sm text-ink-soft">Etkinlik arşivde: sponsor bilgileri kilitli, kalan taahhütlerin tahsilatı girilebilir.</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {!list.length && <EmptyState title="Henüz sponsor yok">Eklediğiniz sponsorlar etkinlik sayfasındaki sponsorlar bölümünde yayımlanır.</EmptyState>}
          {list.map((s) => (
            <Card key={s.id}>
              <div className="flex flex-wrap items-start gap-4">
                {s.logoUrl
                  ? <img src={s.logoUrl} alt="" className="h-14 w-28 rounded-[8px] border border-line bg-white object-contain p-1" />
                  : <span aria-hidden="true" className="flex h-14 w-28 items-center justify-center rounded-[8px] border-2 border-dashed border-line-strong text-xs text-muted">Logo yok</span>}
                <div className="min-w-0 flex-1">
                  <CardTitle className="break-words">{s.name}</CardTitle>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone={s.category === "MAIN" ? "highlight" : "neutral"}>{SPONSOR_LABEL[s.category]}</Badge>
                    {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline">{s.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>}
                  </div>
                </div>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">Nakdi destek</dt>
                  <dd>{s.cashAmount ? <>{formatMoney(s.cashAmount)} taahhüt, {formatMoney(s.collected)} tahsil edildi{s.remaining.gt(0) ? <>, <strong>{formatMoney(s.remaining)} kaldı</strong></> : " ✓"}</> : "Yok"}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Ayni destek</dt>
                  <dd>{s.inKindDescription ?? "Yok"}{s.inKindValue && ` (tahmini ${formatMoney(s.inKindValue)})`}</dd>
                </div>
              </dl>
              {s.budgetItems.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-sm">
                  {s.budgetItems.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-x-3">
                      <span>{formatDate(i.date)}</span><strong className="font-mono">{formatMoney(i.amount)}</strong>{i.documentNo && <span className="font-mono text-xs text-muted">{i.documentNo}</span>}
                      <ActionForm action={deleteItemAction.bind(null, eventId, i.id)} confirm={`${formatMoney(i.amount)} tutarındaki tahsilat silinsin mi?`}><button type="submit" className="text-danger underline">Sil</button></ActionForm>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-col gap-3">
                {s.remaining.gt(0) && (
                  <details>
                    <summary className="cursor-pointer font-semibold underline">Tahsilat gir</summary>
                    <ActionForm action={collectCashAction.bind(null, eventId, s.id)} scope={`t-${s.id}`} resetOnSuccess className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                      <Field name="amount" label="Tutar (₺)"><Input name="amount" inputMode="decimal" defaultValue={moneyInput(s.remaining)} /></Field>
                      <Field name="date" label="Tarih"><Input name="date" type="date" defaultValue={toLocalInput(new Date()).slice(0, 10)} /></Field>
                      <Field name="documentNo" label="Dekont no"><Input name="documentNo" maxLength={60} /></Field>
                      <SubmitButton variant="pine">Kaydet</SubmitButton>
                    </ActionForm>
                  </details>
                )}
                {!locked && (
                  <>
                    <details>
                      <summary className="cursor-pointer font-semibold underline">Düzenle</summary>
                      <ActionForm action={saveSponsorAction.bind(null, eventId, s.id)} scope={s.id} className="mt-3">
                        <div className="grid gap-3 sm:grid-cols-2"><SponsorFields eventId={eventId} s={s} /></div>
                        <div className="mt-3"><SubmitButton variant="outline">Kaydet</SubmitButton></div>
                      </ActionForm>
                    </details>
                    <ActionForm action={deleteSponsorAction.bind(null, eventId, s.id)} confirm={`“${s.name}” silinsin mi? Etkinlik sayfasından da kalkar.`}><button type="submit" className="text-sm text-danger underline">Sponsoru sil</button></ActionForm>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
        {!locked && (
          <Card className="self-start">
            <CardTitle>Sponsor ekle</CardTitle>
            <ActionForm action={saveSponsorAction.bind(null, eventId, null)} scope="yeni" resetOnSuccess className="mt-4 flex flex-col gap-3">
              <SponsorFields eventId={eventId} />
              <SubmitButton variant="accent">Ekle</SubmitButton>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}
