import "server-only";
import ExcelJS from "exceljs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate } from "@/lib/utils";
import { clean, font, wrap } from "@/modules/certificates/pdf";
import { toCsv } from "@/modules/export/format";
import { formatCell, type Report, type Section } from "./model";

/** Tek bölümün CSV'si: sayılar biçimsiz yazılır ki başka programda işlenebilsin. */
export const sectionCsv = (s: Section) => toCsv([...s.rows.map((r) => r.cells), ...(s.total ? [s.total] : [])], s.cols.map((c, i) => ({ header: c.header, value: (r) => r[i] })));

const NUM = { text: undefined, int: "#,##0", num: "#,##0.##", pct: "0.0\"%\"", money: "#,##0.00 \"₺\"", diff: "+#,##0.##;-#,##0.##;0", diffMoney: "+#,##0.00 \"₺\";-#,##0.00 \"₺\";0" } as const;
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** Her bölüm ayrı sayfada; ilk sayfa özet sayılar ve kullanılan süzgeçler. */
export async function reportXlsx(r: Report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Game Jam Platformu";
  const head = wb.addWorksheet("Özet");
  head.columns = [{ width: 32 }, { width: 24 }, { width: 48 }];
  head.addRow([safe(r.title)]).font = { bold: true, size: 14 };
  head.addRow([safe(r.eventName)]);
  head.addRow([`Süzgeç: ${r.filters.join(", ") || "yok"}`]);
  head.addRow([`Hazırlanma: ${formatDate(new Date(), true)}`]);
  head.addRow([]);
  for (const s of r.stats) head.addRow([s.label, s.value, s.hint ?? ""]);
  for (const s of r.sections) {
    const ws = wb.addWorksheet(s.title.replace(/[*?:\\/[\]]/g, " ").slice(0, 31));
    ws.columns = s.cols.map((c, i) => ({ header: c.header, width: Math.min(48, Math.max(12, c.header.length + 3, ...s.rows.map((row) => formatCell(row.cells[i], c.fmt).length + 2))), style: NUM[c.fmt] ? { numFmt: NUM[c.fmt] } : {} }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const row of s.rows) ws.addRow(row.cells.map((v) => (typeof v === "string" ? safe(v) : v)));
    if (s.total) ws.addRow(s.total).font = { bold: true };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const INK = rgb(0.106, 0.173, 0.145), SOFT = rgb(0.35, 0.41, 0.37), LINE = rgb(0.82, 0.8, 0.72), PINE = rgb(0.184, 0.38, 0.325), PINE_SOFT = rgb(0.525, 0.678, 0.612), TRACK = rgb(0.92, 0.9, 0.84);

/** A4 rapor. Geniş tablolu raporlar yatay basılır; tablo sayfaya sığmazsa başlığıyla birlikte sonraki sayfaya devam eder. */
export async function reportPdf(r: Report) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [body, bold] = await Promise.all(["certificate-body.ttf", "certificate-bold.ttf"].map(async (n) => doc.embedFont(await font(n), { subset: true })));
  doc.setTitle(clean(`${r.title} - ${r.eventName}`)); doc.setAuthor("Game Jam Platformu"); doc.setLanguage("tr-TR");
  const wide = r.sections.some((s) => s.cols.length > 6);
  const [W, H] = wide ? [841.89, 595.28] : [595.28, 841.89];
  const M = 40, BOTTOM = 48, inner = W - 2 * M;
  let page: PDFPage = doc.addPage([W, H]), y = H - M;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const text = (s: string, x: number, size: number, f: PDFFont = body, color = INK) => page.drawText(s, { x, y, size, font: f, color });

  y -= 14; text(clean(r.title), M, 20, bold);
  y -= 18; text(clean(r.eventName), M, 11, bold, SOFT);
  y -= 14; text(clean(`Hazırlanma: ${formatDate(new Date(), true)}${r.filters.length ? ` · Süzgeç: ${r.filters.join(", ")}` : ""}`), M, 9, body, SOFT);
  y -= 26;
  if (r.stats.length) {
    const w = inner / r.stats.length;
    r.stats.forEach((s, i) => {
      const x = M + i * w, cw = w - 12;
      page.drawText(clean(s.label), { x, y, size: 8, font: body, color: SOFT });
      let size = 15; while (size > 8 && bold.widthOfTextAtSize(clean(s.value), size) > cw) size--;
      page.drawText(clean(s.value), { x, y: y - 18, size, font: bold, color: INK });
      wrap(clean(s.hint ?? ""), body, 7.5, cw).slice(0, 2).forEach((l, k) => page.drawText(l, { x, y: y - 30 - k * 9, size: 7.5, font: body, color: SOFT }));
    });
    y -= 60;
  }

  for (const s of r.sections) {
    const size = 8.5, pad = 8, lh = 11;
    // Sütun genişliği içeriğe göre; sığmazsa metin sütunları daralır ve satır kayar
    const need = s.cols.map((c, i) => Math.max(bold.widthOfTextAtSize(clean(c.header), size), ...[...s.rows.map((x) => x.cells), ...(s.total ? [s.total] : [])].map((cells) => bold.widthOfTextAtSize(clean(formatCell(cells[i], c.fmt)), size))) + pad);
    const sum = need.reduce((a, b) => a + b, 0);
    const texts = s.cols.map((c, i) => (c.fmt === "text" ? need[i] : 0)), flex = texts.reduce((a, b) => a + b, 0);
    const widths = sum > inner ? need.map((w, i) => (texts[i] ? Math.max(60, w - (sum - inner) * (w / flex)) : w)) : need.map((w, i) => w + (inner - sum) * (i === 0 ? (need.length > 1 ? 0.5 : 1) : 0.5 / (need.length - 1)));
    const xs = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const total = widths.reduce((a, b) => a + b, 0);
    const row = (cells: Section["rows"][number]["cells"], f: PDFFont, color = INK, bar?: Section["rows"][number]["bar"], header = false) => {
      const show = (i: number) => (cells === s.total && cells[i] === null ? "" : formatCell(cells[i], s.cols[i].fmt));
      const lines = s.cols.map((c, i) => (c.fmt === "text" ? wrap(clean(header ? c.header : show(i)), f, size, widths[i] - pad) : [clean(header ? c.header : show(i))]));
      const h = Math.max(...lines.map((l) => l.length)) * lh + (bar ? 8 : 0) + 6;
      if (y - h < BOTTOM) { newPage(); if (!header) row([], bold, SOFT, undefined, true); }
      lines.forEach((l, i) => l.forEach((v, k) => page.drawText(v, { x: s.cols[i].fmt === "text" ? xs[i] : xs[i] + widths[i] - pad - f.widthOfTextAtSize(v, size), y: y - 9 - k * lh, size, font: f, color })));
      if (bar) {
        const w = widths[0] - pad, by = y - lines[0].length * lh - 5, k = w / (bar.max || 1);
        page.drawRectangle({ x: M, y: by, width: w, height: 4, color: TRACK });
        if (bar.a > 0) page.drawRectangle({ x: M, y: by, width: bar.a * k, height: 4, color: PINE });
        if (bar.b) page.drawRectangle({ x: M + bar.a * k + (bar.a ? 1 : 0), y: by, width: Math.max(0, bar.b * k - (bar.a ? 1 : 0)), height: 4, color: PINE_SOFT });
        if (bar.mark !== undefined && bar.mark < bar.max) page.drawRectangle({ x: M + bar.mark * k, y: by - 2, width: 1, height: 8, color: INK });
      }
      y -= h;
      page.drawLine({ start: { x: M, y: y + 1 }, end: { x: M + total, y: y + 1 }, thickness: header ? 1 : 0.5, color: header ? INK : LINE });
    };
    if (y < BOTTOM + 90) newPage();
    text(clean(s.title), M, 13, bold); y -= 12;
    const legend = s.legend && s.rows.length ? [`Koyu: ${s.legend.a}`, s.legend.b && `Açık: ${s.legend.b}`, s.legend.mark && `Çizgi: ${s.legend.mark}`].filter(Boolean).join(" · ") : "";
    for (const l of [s.note, legend].filter((x): x is string => !!x).flatMap((x) => wrap(clean(x), body, 8, inner))) { text(l, M, 8, body, SOFT); y -= 11; }
    y -= 2;
    if (!s.rows.length) { y -= 6; text("Kayıt yok.", M, 9, body, SOFT); y -= 26; continue; }
    row([], bold, SOFT, undefined, true);
    for (const x of s.rows) row(x.cells, x.strong ? bold : body, INK, x.bar);
    if (s.total) row(s.total, bold);
    y -= 24;
  }
  const pages = doc.getPages();
  pages.forEach((pg, i) => { const v = `${i + 1}/${pages.length}`; pg.drawText(clean(r.eventName), { x: M, y: 24, size: 8, font: body, color: SOFT }); pg.drawText(v, { x: W - M - body.widthOfTextAtSize(v, 8), y: 24, size: 8, font: body, color: SOFT }); });
  return doc.save();
}
