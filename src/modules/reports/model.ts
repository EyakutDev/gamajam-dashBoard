import { formatMoney } from "@/lib/utils";

/**
 * Raporun ortak biçimi. Ekran, Excel, CSV ve PDF aynı nesneden üretilir; bir sayı çıktılar arasında farklı olamaz.
 */
export type Cell = string | number | null;
/** diff ve diffMoney: işaretli fark (+5, -3) */
export type Fmt = "text" | "int" | "pct" | "money" | "num" | "diff" | "diffMoney";
export type Col = { header: string; fmt: Fmt };
/** a: koyu kısım, b: ona eklenen açık kısım, max: ölçeğin sonu, mark: eşik ya da plan çizgisi */
export type Bar = { a: number; b?: number; max: number; mark?: number };
export type Row = { cells: Cell[]; bar?: Bar; strong?: boolean };
export type Section = { id: string; title: string; note?: string; cols: Col[]; rows: Row[]; total?: Cell[]; legend?: { a: string; b?: string; mark?: string }; /** Zaman serisi: ekranda sütun grafik de çizilir (ilk sütun tarih, ikinci sayı) */ timeline?: boolean; /** Geniş ekranda yan yana ikişer dizilir */ half?: boolean };
export type Stat = { label: string; value: string; hint?: string };
export type Report = { kind: ReportKind; title: string; eventName: string; filters: string[]; stats: Stat[]; sections: Section[] };

export const REPORTS = { basvuru: "Başvuru ve kabul", egitim: "Eğitim ve devam", hakedis: "Eğitmen hakedişleri", jam: "Teslim, jüri ve sonuçlar", butce: "Bütçe", karsilastirma: "Yıllar arası karşılaştırma" } as const;
export type ReportKind = keyof typeof REPORTS;
export const isReportKind = (k: string | undefined): k is ReportKind => !!k && Object.hasOwn(REPORTS, k);

const NF = [0, 1, 2].map((d) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: d }));
const nf = (d: 0 | 1 | 2) => NF[d];
export function formatCell(v: Cell, fmt: Fmt): string {
  if (v === null) return "—";
  if (typeof v === "string") return v;
  if (fmt === "diff" || fmt === "diffMoney") return `${v > 0 ? "+" : ""}${fmt === "diff" ? nf(2).format(v) : formatMoney(v)}`;
  if (fmt === "money") return formatMoney(v);
  if (fmt === "pct") return `%${nf(1).format(v)}`;
  return nf(fmt === "int" ? 0 : 2).format(v);
}
