import type { CertificateKind } from "@prisma/client";
import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { readSettings } from "@/modules/events/settings";
import { adminView } from "@/modules/certificates/service";
import { KIND_LABEL, KIND_VARS, KINDS } from "@/modules/certificates/logic";
import { issueEligibleAction, issueOneAction, revokeAction, saveCertificateTemplateAction } from "@/modules/certificates/actions";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

export const metadata = { title: "Sertifikalar" };
export const dynamic = "force-dynamic";

export default async function CertificatesAdmin({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ tur?: string; q?: string; s?: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const sp = await searchParams;
  const kind = KINDS.find((k) => k === sp.tur) as CertificateKind | undefined;
  const q = sp.q?.trim().slice(0, 60) || undefined;
  const page = Math.max(1, Math.floor(Number(sp.s)) || 1);
  const v = await adminView(eventId, { kind, q, page });
  const auto = readSettings(event.settings).certificates.autoIssue;
  const href = (p: number) => `?${new URLSearchParams({ ...(kind && { tur: kind }), ...(q && { q }), s: String(p) })}`;
  const perKind = KINDS.map((k) => [k, v.waiting.filter((c) => c.kind === k).length] as const).filter(([, n]) => n);

  return (
    <>
      <PageHeader eyebrow={event.name} title="Sertifikalar" description="Belgeler devam, teslim ve görev koşullarına göre düzenlenir. Her belge benzersiz numara ve QR ile herkese açık sayfadan doğrulanır." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Geçerli belge" value={v.counts.active} tone="pine" />
        <Stat label="Düzenlenmeyi bekleyen" value={v.waiting.length} />
        <Stat label="İptal edilen" value={v.counts.revoked} tone="accent" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Belge düzenle</CardTitle>
          {!v.ready ? (
            <p className="mt-2 text-sm">Belgeler, sonuçlar açıklandıktan sonra düzenlenir.{event.resultsAt ? ` Planlanan açıklama: ${formatDate(event.resultsAt, true)}.` : ""} Aşağıdaki sayılar şu anki duruma göredir.</p>
          ) : (
            <p className="mt-2 text-sm">{auto ? "Otomatik düzenleme açık: koşulu sağlayanların belgeleri birkaç dakika içinde kendiliğinden oluşur. Beklemeden şimdi de başlatabilirsiniz." : "Otomatik düzenleme kapalı; belgeleri buradan başlatın."}</p>
          )}
          {perKind.length > 0 && <p className="mt-3 flex flex-wrap gap-2">{perKind.map(([k, n]) => <Badge key={k}>{KIND_LABEL[k]}: {n}</Badge>)}</p>}
          {/* Form hep yerinde kalır: liste boşalınca kaldırılsa sonuç mesajı da kaybolurdu */}
          {v.ready && (
            <ActionForm action={issueEligibleAction.bind(null, eventId)} confirm={v.waiting.length ? `${v.waiting.length} belge düzenlenip sahiplerine bildirilsin mi?` : undefined} className="mt-4">
              <SubmitButton variant={v.waiting.length ? "accent" : "outline"}>{v.waiting.length ? `${v.waiting.length} belgeyi düzenle` : "Yeniden denetle"}</SubmitButton>
            </ActionForm>
          )}
          {v.ready && !v.waiting.length && <p className="mt-3 text-sm font-semibold text-pine">Koşulu sağlayan herkesin belgesi hazır.</p>}
        </Card>

        <Card>
          <CardTitle>Belge alamayanlar</CardTitle>
          {!v.exceptions.length ? <p className="mt-2 text-sm">Koşulu sağlamayan kimse yok.</p> : (
            <ul className="mt-2 flex max-h-96 flex-col gap-3 overflow-y-auto pr-1">
              {v.exceptions.map((c) => (
                <li key={c.key} className="border-b border-line pb-3 last:border-0">
                  <p className="font-semibold">{c.name} <span className="text-sm font-normal text-muted">· {KIND_LABEL[c.kind]}</span></p>
                  <p className="text-sm text-ink-soft">{c.blockers.join(" · ")}</p>
                  {v.ready && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-sm underline">Yine de belge ver</summary>
                      <ActionForm action={issueOneAction.bind(null, eventId)} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="key" value={c.key} />
                        <Field name="reason" label="Gerekçe" required className="flex-1 basis-48"><Input name="reason" minLength={5} maxLength={500} /></Field>
                        <SubmitButton size="sm">Belge ver</SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="mt-10" aria-labelledby="belgeler">
        <h2 id="belgeler" className="text-2xl font-extrabold">Düzenlenen belgeler</h2>
        <form key={`${q}|${kind}`} className="mt-3 flex flex-wrap items-end gap-3" role="search">
          <label className="flex flex-col gap-1 text-sm font-semibold">Ad ya da numara<input name="q" defaultValue={q} maxLength={60} className="rounded-[10px] border-2 border-ink bg-card px-3 py-2" /></label>
          <label className="flex flex-col gap-1 text-sm font-semibold">Tür
            <select name="tur" defaultValue={kind ?? ""} className="rounded-[10px] border-2 border-ink bg-card px-3 py-2">
              <option value="">Tümü</option>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <button type="submit" className={buttonClass("outline", "md")}>Filtrele</button>
          {(q || kind) && <Link href="?" className="py-2 text-sm underline">Temizle</Link>}
        </form>
        <div className="mt-4 flex flex-col gap-3">
          {!v.items.length && <EmptyState title={q || kind ? "Eşleşen belge yok" : "Henüz belge düzenlenmedi"} />}
          {v.items.map((c) => (
            <Card key={c.id} className="py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{c.holderName} <Badge>{KIND_LABEL[c.kind]}</Badge> {c.revokedAt ? <Badge tone="danger">İptal</Badge> : <Badge tone="pine">Geçerli</Badge>}</p>
                  <p className="font-mono text-xs text-ink-soft">{c.number} · {formatDate(c.issuedAt, true)}</p>
                  {c.revokedAt && <p className="mt-1 text-sm text-danger">{formatDate(c.revokedAt, true)}: {c.revokeReason}</p>}
                </div>
                <div className="flex gap-4 text-sm">
                  <a href={`/api/belge/${c.id}`} target="_blank" rel="noreferrer" className="underline">PDF</a>
                  <Link href={`/sertifika-dogrula?no=${c.number}`} className="underline">Doğrulama sayfası</Link>
                </div>
              </div>
              {!c.revokedAt && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-danger underline">İptal et</summary>
                  <ActionForm action={revokeAction.bind(null, eventId, c.id)} confirm={`${c.holderName} adına düzenlenen belge iptal edilsin mi? Bu numara bir daha geçerli olmaz.`} className="mt-2 flex flex-wrap items-end gap-2">
                    <Field name="reason" label="İptal gerekçesi" hint="Belge sahibine gösterilir" required className="flex-1 basis-60"><Input name="reason" minLength={5} maxLength={500} /></Field>
                    <SubmitButton size="sm" variant="danger">Belgeyi iptal et</SubmitButton>
                  </ActionForm>
                </details>
              )}
            </Card>
          ))}
        </div>
        <Pagination page={page} pageSize={v.pageSize} total={v.total} href={href} />
      </section>

      <section className="mt-10" aria-labelledby="sablonlar">
        <h2 id="sablonlar" className="text-2xl font-extrabold">Şablonlar</h2>
        <p className="mt-1 text-sm text-ink-soft">Değişiklik yalnızca bundan sonra düzenlenecek belgeleri etkiler.</p>
        <div className="mt-4 flex flex-col gap-3">
          {KINDS.map((k) => {
            const t = v.templates.get(k);
            return (
              <Card key={k} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-semibold">{KIND_LABEL[k]}: {t?.title ?? "şablon yok"}</p>
                  {t && <a href={`/api/belge/onizleme?etkinlik=${eventId}&tur=${k}`} target="_blank" rel="noreferrer" className="text-sm underline">Örnek PDF</a>}
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm underline">Düzenle</summary>
                  <ActionForm action={saveCertificateTemplateAction.bind(null, eventId)} className="mt-3 grid gap-4 sm:grid-cols-2">
                    <input type="hidden" name="kind" value={k} />
                    <Field name="title" label="Başlık" required><Input name="title" defaultValue={t?.title} maxLength={60} /></Field>
                    <Field name="signatory" label="İmza" hint="Ad ve unvan"><Input name="signatory" defaultValue={t?.signatory ?? ""} maxLength={120} /></Field>
                    <Field name="body" label="Metin" required hint={`Değişkenler: ${KIND_VARS[k].map((x) => `{{${x}}}`).join(" ")}`} className="sm:col-span-2"><Textarea name="body" defaultValue={t?.body} maxLength={500} /></Field>
                    <Field name="accent" label="Vurgu rengi"><Input name="accent" type="color" defaultValue={t?.accent ?? "#D2452E"} className="h-11 w-24 p-1" /></Field>
                    <div className="self-end"><SubmitButton size="sm">Şablonu kaydet</SubmitButton></div>
                  </ActionForm>
                </details>
              </Card>
            );
          })}
        </div>
      </section>
    </>
  );
}
