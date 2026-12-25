import { requirePanelRole } from "@/modules/panel/context";
import { isReportKind, REPORTS, type ReportKind } from "@/modules/reports/model";
import { FILTERS, filterSchema, getReport, reportOptions } from "@/modules/reports/service";
import { ReportSection } from "@/components/report-view";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { ExportLinks, SubNav } from "@/components/ui/sub-nav";
import { Select } from "@/components/ui/form";

export const metadata = { title: "Raporlar" };
const LISTS = [["applications", "Başvurular (kişisel veri içerir)"], ["attendance", "Yoklama"], ["payouts", "Hakedişler"], ["budget", "Gelir ve gider hareketleri"], ["sponsors", "Sponsorlar"], ["equipment", "Ekipman"], ["meals", "Yemek planı"], ["tasks", "Görevler"]] as const;
const INTRO: Record<ReportKind, string> = {
  basvuru: "Kim başvurdu, kim kabul edildi, hangi fakülte ve bölümden geldi.",
  egitim: "Eğitimlere katılım, devam şartının durumu ve eğitim saatleri.",
  hakedis: "Eğitmen ve yardımcı eğitmenlere hesaplanan ve ödenen tutarlar.",
  jam: "Takımların teslim durumu, jürinin ilerlemesi, sıralama ve ödüller.",
  butce: "Kategori bazında plan, gerçekleşen ve bekleyen tutarlar.",
  karsilastirma: "Bu etkinliğin önceki yıllara göre durumu.",
};

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { eventId } = await params;
  const raw = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => typeof v === "string" && v !== "")) as Record<string, string>;
  await requirePanelRole(eventId, "ORGANIZER");
  const kind = isReportKind(raw.r) ? raw.r : "basvuru";
  const f = filterSchema.parse(raw);
  const allowed = FILTERS[kind];
  const o = await reportOptions(eventId);
  // Fakülte değişince önceki fakülteden kalan bölüm seçimi düşer
  if (f.bolum && f.fakulte && o.departments.find((d) => d.id === f.bolum)?.facultyId !== f.fakulte) f.bolum = undefined;
  const r = await getReport(eventId, kind, f);
  const B = `/panel/e/${eventId}/raporlar`;
  const q = new URLSearchParams({ eventId, ...Object.fromEntries(allowed.filter((k) => f[k] !== undefined).map((k) => [k, String(f[k])])) });
  const file = (format: string, bolumId?: string) => `/api/report/${kind}?${q}&format=${format}${bolumId ? `&bolumId=${bolumId}` : ""}`;
  const pick = (name: string, label: string, value: unknown, options: [string | number, string][]) => (
    <label key={name} className="flex min-w-0 flex-col gap-1 text-sm font-semibold">{label}
      <Select name={name} id={`s-${name}`} defaultValue={value === undefined ? "" : String(value)} className="w-auto max-w-64 font-normal"><option value="">Tümü</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
    </label>
  );
  const departments = o.departments.filter((d) => !f.fakulte || d.facultyId === f.fakulte);

  return (
    <>
      <PageHeader eyebrow="Organizasyon" title="Raporlar ve istatistikler" description={INTRO[kind]} actions={<><a href={file("pdf")} className={buttonClass("primary", "sm")}>PDF</a><a href={file("xlsx")} className={buttonClass("outline", "sm")}>Excel</a></>} />
      <SubNav label="Raporlar" current={`${B}?r=${kind}`} items={Object.entries(REPORTS).map(([k, label]) => ({ href: `${B}?r=${k}`, label }))} />
      {allowed.length > 0 && (
        <form key={`${kind}${q}`} method="get" action={B} aria-label="Rapor süzgeçleri" className="mb-6 flex flex-wrap items-end gap-2">
          <input type="hidden" name="r" value={kind} />
          {allowed.includes("kategori") && pick("kategori", "Kategori", f.kategori, [["PROGRAMMER", "Programcı"], ["DESIGNER", "Tasarımcı"]])}
          {allowed.includes("fakulte") && pick("fakulte", "Fakülte", f.fakulte, o.faculties.map((x) => [x.id, x.name]))}
          {allowed.includes("bolum") && pick("bolum", "Bölüm", f.bolum, departments.map((x) => [x.id, x.name]))}
          {allowed.includes("sinif") && pick("sinif", "Sınıf", f.sinif, [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}. sınıf`]))}
          {allowed.includes("ilk") && pick("ilk", "İlk yıl", f.ilk, o.years.map((y) => [y, String(y)]))}
          {allowed.includes("son") && pick("son", "Son yıl", f.son, o.years.map((y) => [y, String(y)]))}
          <button className={buttonClass("outline")}>Süz</button>
          {r.filters.length > 0 && <ButtonLink href={`${B}?r=${kind}`} variant="ghost">Temizle</ButtonLink>}
        </form>
      )}
      {r.stats.length > 0 && <div className="mb-8 grid grid-cols-2 gap-3 xl:grid-cols-4">{r.stats.map((s) => <Stat key={s.label} label={s.label} value={<span className="break-words text-lg sm:text-2xl">{s.value}</span>} hint={s.hint} />)}</div>}
      <div className="grid gap-x-6 gap-y-8 xl:grid-cols-2">{r.sections.map((s) => <ReportSection key={s.id} s={s} csvHref={file("csv", s.id)} />)}</div>
      <Card className="mt-10">
        <CardTitle>Ham listeler</CardTitle>
        <p className="mt-1 text-sm text-ink-soft">Raporların dayandığı kayıtlar. Her indirme denetim kaydına yazılır.</p>
        <ul className="mt-3 grid gap-x-8 md:grid-cols-2">{LISTS.map(([k, l]) => <li key={k} className="flex flex-wrap items-center justify-between gap-2 border-b border-line text-sm"><span>{l}</span><ExportLinks kind={k} eventId={eventId} /></li>)}</ul>
      </Card>
    </>
  );
}
