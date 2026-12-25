import "server-only";
import ExcelJS from "exceljs";

export type Column<T> = { header: string; value: (row: T) => string | number | boolean | Date | null | undefined; width?: number };

/** CSV/Excel formül enjeksiyonuna karşı: =,+,-,@ ile başlayan hücreler metin olarak işaretlenir. */
function safeCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number") return String(v); // eksi sayı formül değildir
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function toCsv<T>(rows: T[], cols: Column<T>[]) {
  const esc = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [cols.map((c) => esc(c.header)).join(","), ...rows.map((r) => cols.map((c) => esc(safeCell(c.value(r)))).join(","))];
  return "﻿" + lines.join("\r\n"); // BOM: Excel Türkçe karakterleri doğru açar
}

export async function toXlsx<T>(sheet: string, rows: T[], cols: Column<T>[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Game Jam Platformu";
  const ws = wb.addWorksheet(sheet.slice(0, 31));
  ws.columns = cols.map((c) => ({ header: c.header, width: c.width ?? Math.max(12, c.header.length + 4) }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of rows) {
    ws.addRow(cols.map((c) => {
      const v = c.value(r);
      if (typeof v === "number" || v instanceof Date || typeof v === "boolean") return v;
      return safeCell(v);
    }));
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
