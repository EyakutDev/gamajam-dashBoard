import Link from "next/link";
import { formatMoney, formatTime } from "@/lib/utils";
import { moneyInput } from "@/lib/money";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { listMeals } from "@/modules/organization/meals";
import { MEAL_LABEL, mealLabel } from "@/modules/organization/defaults";
import { deleteMealAction, saveMealAction } from "@/modules/organization/actions";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExportLinks, SubNav } from "@/components/ui/sub-nav";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Yemek ve ikram" };
type Meal = Awaited<ReturnType<typeof listMeals>>["items"][number];
const day = (d: Date) => d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "long", day: "numeric", month: "long" });

function MealFields({ m, people }: { m?: Meal; people: number }) {
  return (
    <>
      <Field name="date" label="Tarih ve saat" required><Input name="date" type="datetime-local" defaultValue={toLocalInput(m?.date)} /></Field>
      <Field name="mealType" label="Öğün"><Select name="mealType" defaultValue={m?.mealType ?? "LUNCH"}>{Object.entries(MEAL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field name="description" label="Menü" required><Input name="description" defaultValue={m?.description} maxLength={300} placeholder="Etli ve vejetaryen pide, ayran" /></Field>
      <Field name="location" label="Yer"><Input name="location" defaultValue={m?.location ?? ""} maxLength={120} placeholder="Mühendislik kantini" /></Field>
      <Field name="headcount" label="Kişi sayısı" required hint={`Etkinlikte ${people} kişi var`}><Input name="headcount" type="number" min={1} max={5000} defaultValue={m?.headcount ?? (people || "")} /></Field>
      <Field name="cost" label="Toplam maliyet (₺)" hint="Bütçeye kendiliğinden yansır"><Input name="cost" inputMode="decimal" defaultValue={moneyInput(m?.cost)} /></Field>
      <div className="flex items-end"><Checkbox name="isConfirmed" label="Sipariş ve maliyet kesinleşti" defaultChecked={m?.isConfirmed} /></div>
    </>
  );
}

export default async function MealsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const { items, people } = await listMeals(eventId);
  const B = `/panel/e/${eventId}`;
  const days = [...new Set(items.map((m) => day(m.date)))];
  return (
    <>
      <PageHeader eyebrow="Organizasyon" title="Yemek ve ikram" description="Katılımcılar gün, menü ve yeri program sayfasında görür; kişi sayısı ve maliyet yalnızca burada." actions={<ExportLinks kind="meals" eventId={eventId} />} />
      <SubNav label="Kaynak sayfaları" current={`${B}/kaynaklar/ikram`} items={[{ href: `${B}/kaynaklar`, label: "Alan ve ekipman" }, { href: `${B}/kaynaklar/ikram`, label: "Yemek ve ikram" }]} />
      <Card className="mb-6">
        <CardTitle>Öğün ekle</CardTitle>
        <ActionForm action={saveMealAction.bind(null, eventId, null)} scope="yeni" resetOnSuccess className="mt-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MealFields people={people} /></div>
          <div className="mt-3"><SubmitButton variant="accent">Ekle</SubmitButton></div>
        </ActionForm>
      </Card>
      {!items.length && <EmptyState title="Plan boş">Eğitim günleri ve jam için öğle yemeği, akşam yemeği ve ikramları ekleyin.</EmptyState>}
      {days.map((d) => (
        <section key={d} className="mb-6">
          <h2 className="mb-2 font-mono text-sm font-bold uppercase tracking-wider text-muted">{d}</h2>
          <Table caption={`${d} yemek planı`}>
            <thead><tr><Th>Saat</Th><Th>Öğün</Th><Th>Kişi</Th><Th className="text-right">Maliyet</Th><Th>Durum</Th><Th>İşlem</Th></tr></thead>
            <tbody>
              {items.filter((m) => day(m.date) === d).map((m) => (
                <tr key={m.id}>
                  <Td className="font-mono">{formatTime(m.date)}</Td>
                  <Td className="min-w-52"><strong>{mealLabel(m.mealType)}</strong><div>{m.description}</div>{m.location && <div className="text-xs text-muted">{m.location}</div>}</Td>
                  <Td className="font-mono">{m.headcount}{m.headcount < people && <span className="block text-xs text-kraft">{people - m.headcount} kişi eksik</span>}</Td>
                  <Td className="whitespace-nowrap text-right font-mono">{m.cost ? <>{formatMoney(m.cost)}<span className="block text-xs text-muted">{formatMoney(Number(m.cost) / m.headcount)}/kişi</span></> : "—"}</Td>
                  <Td><Badge tone={m.isConfirmed ? "pine" : "kraft"}>{m.isConfirmed ? "Kesinleşti" : "Planlandı"}</Badge></Td>
                  <Td>
                    <div className="flex flex-wrap items-start gap-3">
                      <details><summary className="cursor-pointer underline">Düzenle</summary>
                        <ActionForm action={saveMealAction.bind(null, eventId, m.id)} scope={m.id} className="mt-2 flex w-60 flex-col gap-2"><MealFields m={m} people={people} /><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></ActionForm>
                      </details>
                      <ActionForm action={deleteMealAction.bind(null, eventId, m.id)} confirm={`${mealLabel(m.mealType)} (${m.description}) silinsin mi?`}><button type="submit" className="text-danger underline">Sil</button></ActionForm>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ))}
      {items.length > 0 && <Link href={`${B}/butce`} className="font-semibold underline">Bütçedeki etkisini gör →</Link>}
    </>
  );
}
