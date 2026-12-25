import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { moneyInput } from "@/lib/money";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { getBudget, lira } from "@/modules/organization/budget";
import { TYPE_LABEL } from "@/modules/organization/defaults";
import { createCategoryAction, createDefaultCategoriesAction, deleteCategoryAction, deleteItemAction, saveItemAction, savePlanAction } from "@/modules/organization/actions";
import { CategoryTable, PlanLegend } from "@/components/budget-report";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { ExportLinks, SubNav } from "@/components/ui/sub-nav";
import { Table, Td, Th } from "@/components/ui/table";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Bütçe" };
const SIZE = 25;
const ORIGIN = { SPONSOR: ["Sponsor", "butce/sponsorlar"], PAYOUT: ["Hakediş", "hakedis"], MEAL: ["Yemek planı", "kaynaklar/ikram"] } as const;

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ k?: string; d?: string; s?: string }> }) {
  const { eventId } = await params;
  const q = await searchParams;
  await requirePanelRole(eventId, "ORGANIZER");
  const { report: r, rows, missingRates, inKindCents } = await getBudget(eventId);
  const B = `/panel/e/${eventId}`;
  const nav = <SubNav label="Bütçe sayfaları" current={`${B}/butce`} items={[{ href: `${B}/butce`, label: "Bütçe ve maliyet" }, { href: `${B}/butce/sponsorlar`, label: "Sponsorlar" }]} />;
  if (!r.categories.length)
    return (
      <>
        <PageHeader eyebrow="Organizasyon" title="Bütçe" />
        {nav}
        <EmptyState title="Bütçe kategorisi yok" action={<ActionForm action={createDefaultCategoriesAction.bind(null, eventId)}><SubmitButton variant="accent">Varsayılan kategorileri oluştur</SubmitButton></ActionForm>}>
          Sponsorluk, eğitmen ücretleri, yemek gibi kategorilerle başlayın; adlarını ve planı sonra değiştirebilirsiniz.
        </EmptyState>
      </>
    );

  const income = r.categories.filter((c) => c.type === "INCOME"), expense = r.categories.filter((c) => c.type === "EXPENSE");
  const manual = r.categories.filter((c) => !c.source);
  const name = new Map(r.categories.map((c) => [c.id, c.name]));
  const cat = r.categories.find((c) => c.id === q.k)?.id;
  const status = q.d === "bekleyen" ? "PENDING" : q.d === "gerceklesen" ? "ACTUAL" : undefined;
  const list = rows.filter((x) => (!cat || x.categoryId === cat) && (!status || x.status === status));
  const page = Math.min(Math.max(1, Number(q.s) || 1), Math.max(1, Math.ceil(list.length / SIZE)));
  const href = (p: number) => `${B}/butce?${new URLSearchParams({ ...(cat && { k: cat }), ...(q.d && status && { d: q.d }), s: String(p) })}#hareketler`;
  const categoryOptions = (["INCOME", "EXPENSE"] as const).map((t) => <optgroup key={t} label={TYPE_LABEL[t]}>{manual.filter((c) => c.type === t).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>);

  return (
    <>
      <PageHeader
        eyebrow="Organizasyon"
        title="Bütçe ve maliyet"
        description="Hakedişler, yemek planı ve sponsor tahsilatları buraya kendiliğinden yansır; elle yalnızca diğer gelir ve giderler girilir."
        actions={<ExportLinks kind="budget-report" eventId={eventId} label="Maliyet raporu" />}
      />
      {nav}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Gelir" value={<span className="text-2xl">{lira(r.income.actual)}</span>} hint={r.income.pending ? `${lira(r.income.pending)} bekleniyor` : "Bekleyen yok"} />
        <Stat label="Gider" value={<span className="text-2xl">{lira(r.expense.actual)}</span>} hint={r.expense.pending ? `${lira(r.expense.pending)} bekleniyor` : "Bekleyen yok"} />
        <Stat label="Bakiye" value={<span className="text-2xl">{lira(r.balance)}</span>} hint={`${r.forecast < 0 ? "⚠ " : ""}Bekleyenler eklenince ${lira(r.forecast)}`} tone={r.balance < 0 ? "accent" : "pine"} />
        <Stat label="Katılımcı başına maliyet" value={<span className="text-2xl">{r.perParticipant === null ? "—" : lira(r.perParticipant)}</span>} hint={`${r.participants} katılımcı, bekleyenler dahil`} />
      </div>
      {(missingRates.length > 0 || inKindCents > 0) && (
        <ul className="mb-6 flex flex-col gap-1 text-sm text-ink-soft">
          {missingRates.length > 0 && <li>⚠ {missingRates.length} eğitim görevinin tarifesi yok, maliyeti hesaba katılmadı. <Link href={`${B}/hakedis`} className="font-semibold underline">Tarife ekle</Link></li>}
          {inKindCents > 0 && <li>Ayni desteklerin tahmini değeri {lira(inKindCents)}; nakit olmadığı için gelire eklenmez.</li>}
        </ul>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-extrabold">Giderler</h2><PlanLegend /></div>
      <CategoryTable caption="Gider kategorileri, plan ve gerçekleşen" rows={expense} total={r.expense} leftLabel="Plandan kalan" />
      <h2 className="mb-3 mt-8 text-2xl font-extrabold">Gelirler</h2>
      <CategoryTable caption="Gelir kategorileri, plan ve gerçekleşen" rows={income} total={r.income} leftLabel="Plana kalan" />

      <Card className="mt-6">
        <details>
          <summary className="cursor-pointer text-lg font-extrabold">Planı ve kategorileri düzenle</summary>
          <ActionForm action={savePlanAction.bind(null, eventId)} scope="plan" className="mt-4">
            <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
              {([["Gider", expense], ["Gelir", income]] as const).map(([t, cs]) => (
                <fieldset key={t} className="flex min-w-0 flex-col gap-3">
                  <legend className="mb-2 font-bold">{t}</legend>
                  {cs.map((c) => (
                    <div key={c.id} className="grid grid-cols-[1fr_120px] gap-2">
                      <Field name={`name_${c.id}`} label={<span className="sr-only">{c.name} kategorisinin adı</span>}><Input name={`name_${c.id}`} defaultValue={c.name} maxLength={60} /></Field>
                      <Field name={`plan_${c.id}`} label={<span className="sr-only">{c.name} planı (₺)</span>}><Input name={`plan_${c.id}`} defaultValue={moneyInput(c.plannedCents / 100)} inputMode="decimal" className="text-right font-mono" /></Field>
                    </div>
                  ))}
                </fieldset>
              ))}
            </div>
            <div className="mt-4"><SubmitButton>Planı kaydet</SubmitButton></div>
          </ActionForm>
          <div className="mt-6 grid gap-6 border-t border-line pt-5 lg:grid-cols-2">
            <div>
              <h3 className="font-bold">Kategori ekle</h3>
              <ActionForm action={createCategoryAction.bind(null, eventId)} scope="kat" resetOnSuccess className="mt-2 grid gap-3 sm:grid-cols-3 sm:items-end">
                <Field name="type" label="Tür"><Select name="type" defaultValue="EXPENSE"><option value="EXPENSE">Gider</option><option value="INCOME">Gelir</option></Select></Field>
                <Field name="name" label="Ad" required><Input name="name" maxLength={60} /></Field>
                <Field name="planned" label="Plan (₺)"><Input name="planned" inputMode="decimal" placeholder="0" /></Field>
                <div><SubmitButton size="sm" variant="outline">Ekle</SubmitButton></div>
              </ActionForm>
            </div>
            <div>
              <h3 className="font-bold">Kategori sil</h3>
              <p className="mt-1 text-xs text-ink-soft">Kaydı olan ve otomatik gelen kategoriler silinemez.</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {manual.filter((c) => !c.actual).map((c) => (
                  <li key={c.id}><ActionForm action={deleteCategoryAction.bind(null, eventId, c.id)} confirm={`“${c.name}” kategorisi silinsin mi?`}><SubmitButton size="sm" variant="ghost">{c.name} ✕</SubmitButton></ActionForm></li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      </Card>

      <div id="hareketler" className="mb-3 mt-10 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-extrabold">Hareketler</h2>
        <ExportLinks kind="budget" eventId={eventId} />
      </div>
      <Card className="mb-4">
        <CardTitle as="h3">Gelir ya da gider ekle</CardTitle>
        <ActionForm action={saveItemAction.bind(null, eventId, null)} scope="yeni" resetOnSuccess className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_1.6fr_.8fr_.9fr_.9fr_auto] xl:items-end">
          <Field name="categoryId" label="Kategori" required><Select name="categoryId" defaultValue=""><option value="" disabled>Seçin</option>{categoryOptions}</Select></Field>
          <Field name="description" label="Açıklama" required><Input name="description" maxLength={200} placeholder="Katılımcı yaka kartı baskısı" /></Field>
          <Field name="amount" label="Tutar (₺)" required><Input name="amount" inputMode="decimal" placeholder="1.250,50" /></Field>
          <Field name="date" label="Tarih" required><Input name="date" type="date" defaultValue={toLocalInput(new Date()).slice(0, 10)} /></Field>
          <Field name="documentNo" label="Belge no"><Input name="documentNo" maxLength={60} placeholder="Fatura, fiş" /></Field>
          <SubmitButton>Ekle</SubmitButton>
        </ActionForm>
      </Card>
      <form key={`${cat}|${status}`} method="get" action={`${B}/butce#hareketler`} className="mb-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">Kategori
          <Select name="k" id="f-k" defaultValue={cat ?? ""} className="w-auto"><option value="">Tümü</option>{r.categories.map((c) => <option key={c.id} value={c.id}>{TYPE_LABEL[c.type]}: {c.name}</option>)}</Select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">Durum
          <Select name="d" id="f-d" defaultValue={status ? q.d : ""} className="w-auto"><option value="">Tümü</option><option value="gerceklesen">Gerçekleşen</option><option value="bekleyen">Bekleyen</option></Select>
        </label>
        <button className={buttonClass("outline")}>Süz</button>
      </form>
      {list.length === 0 ? <EmptyState title="Kayıt yok">{rows.length ? "Bu süzgece uyan hareket bulunamadı." : "Yukarıdan ilk gelir ya da gideri ekleyin."}</EmptyState> : (
        <Table caption="Gelir ve gider hareketleri">
          <thead><tr><Th>Tarih</Th><Th>Açıklama</Th><Th>Kategori</Th><Th className="text-right">Tutar</Th><Th>Durum</Th><Th>İşlem</Th></tr></thead>
          <tbody>
            {list.slice((page - 1) * SIZE, page * SIZE).map((x) => (
              <tr key={x.id}>
                <Td className="whitespace-nowrap">{x.date ? formatDate(x.date) : "—"}</Td>
                <Td className="min-w-52">{x.description}{x.documentNo && <span className="block font-mono text-xs text-muted">{x.documentNo}</span>}</Td>
                <Td>{name.get(x.categoryId)}</Td>
                <Td className="whitespace-nowrap text-right font-mono font-bold">{x.type === "INCOME" ? "+" : "−"}{lira(x.cents)}</Td>
                <Td><Badge tone={x.status === "ACTUAL" ? "pine" : "kraft"}>{x.note ?? (x.status === "ACTUAL" ? "Gerçekleşti" : "Bekliyor")}</Badge></Td>
                <Td>
                  {x.origin === "MANUAL" ? (
                    <div className="flex flex-wrap items-start gap-3">
                      <details>
                        <summary className="cursor-pointer underline">Düzenle</summary>
                        <ActionForm action={saveItemAction.bind(null, eventId, x.id)} scope={x.id} className="mt-2 flex w-56 flex-col gap-2">
                          <Field name="categoryId" label="Kategori"><Select name="categoryId" defaultValue={x.categoryId}>{categoryOptions}</Select></Field>
                          <Field name="description" label="Açıklama"><Input name="description" defaultValue={x.description} maxLength={200} /></Field>
                          <Field name="amount" label="Tutar (₺)"><Input name="amount" inputMode="decimal" defaultValue={moneyInput(x.cents / 100)} /></Field>
                          <Field name="date" label="Tarih"><Input name="date" type="date" defaultValue={toLocalInput(x.date).slice(0, 10)} /></Field>
                          <Field name="documentNo" label="Belge no"><Input name="documentNo" defaultValue={x.documentNo ?? ""} maxLength={60} /></Field>
                          <SubmitButton size="sm" variant="outline">Kaydet</SubmitButton>
                        </ActionForm>
                      </details>
                      <ActionForm action={deleteItemAction.bind(null, eventId, x.id)} confirm={`“${x.description}” kaydı silinsin mi?`}><button type="submit" className="text-danger underline">Sil</button></ActionForm>
                    </div>
                  ) : <Link href={`${B}/${ORIGIN[x.origin][1]}`} className="underline">{ORIGIN[x.origin][0]} →</Link>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={SIZE} total={list.length} href={href} />
    </>
  );
}
