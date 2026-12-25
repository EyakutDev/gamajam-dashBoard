import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { degrees, PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { env } from "@/lib/env";

export type CertificatePdf = {
  number: string; holderName: string; title: string; body: string; signatory: string | null; accent: string;
  eventName: string; issuedAt: Date; stamp: string | null;
};

export const font = (name: string) => readFile(path.join(process.cwd(), "src/assets/fonts", name));
const INK = rgb(0.13, 0.13, 0.12), SOFT = rgb(0.36, 0.35, 0.33);

export function hexToRgb(hex: string) {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xd2452e;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Yazı tipinde bulunmayan karakterler (emoji vb.) PDF'i bozmasın. */
export const clean = (s: string) => s.replace(/[^\u0020-\u007E\u00A0-\u024F\u2010-\u2026\u20AC\u20BA\n]/gu, "").trim();

export function wrap(text: string, f: Pick<PDFFont, "widthOfTextAtSize">, size: number, max: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    for (let word of para.split(/\s+/)) {
      while (f.widthOfTextAtSize(word, size) > max && word.length > 1) { // satırdan uzun tek sözcük
        let n = word.length - 1;
        while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > max) n--;
        if (cur) { lines.push(cur); cur = ""; }
        lines.push(word.slice(0, n)); word = word.slice(n);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > max) { lines.push(cur); cur = word; } else cur = next;
    }
    lines.push(cur);
  }
  return lines;
}

/** Metni verilen genişliğe ve satır sayısına sığana kadar küçültür. */
function fit(text: string, f: PDFFont, size: number, min: number, max: number, maxLines: number) {
  let s = size, lines = wrap(text, f, s, max);
  while (s > min && lines.length > maxLines) { s -= 1; lines = wrap(text, f, s, max); }
  return { size: s, lines };
}

function drawQr(page: PDFPage, url: string, x: number, y: number, size: number) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  const cell = size / modules.size;
  for (let r = 0; r < modules.size; r++)
    for (let c = 0; c < modules.size; c++)
      if (modules.get(r, c)) page.drawRectangle({ x: x + c * cell, y: y + size - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
}

/** A4 yatay belge. QR, herkese açık doğrulama sayfasını belge numarasıyla açar. */
export async function renderCertificate(d: CertificatePdf) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [display, body, bold] = await Promise.all(["certificate-display.ttf", "certificate-body.ttf", "certificate-bold.ttf"].map(async (n) => doc.embedFont(await font(n), { subset: true })));
  const name = clean(d.holderName), title = clean(d.title), event = clean(d.eventName);
  doc.setTitle(`${title} - ${name}`); doc.setAuthor(event); doc.setSubject(d.number); doc.setLanguage("tr-TR"); doc.setCreationDate(d.issuedAt);

  const W = 841.89, H = 595.28, L = 84, R = W - 64;
  const page = doc.addPage([W, H]);
  const accent = hexToRgb(d.accent);
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.995, 0.98) });
  page.drawRectangle({ x: 0, y: 0, width: 36, height: H, color: accent });
  page.drawText(event, { x: L, y: H - 72, size: 13, font: bold, color: SOFT });

  const t = fit(title, display, 46, 26, R - L, 1);
  let y = H - 134;
  for (const line of t.lines) { page.drawText(line, { x: L, y, size: t.size, font: display, color: accent }); y -= t.size * 1.1; }

  y -= 30;
  const n = fit(name, display, 38, 20, R - L, 2);
  for (const line of n.lines) { page.drawText(line, { x: L, y, size: n.size, font: display, color: INK }); y -= n.size * 1.12; }
  page.drawRectangle({ x: L, y: y + n.size * 0.55, width: 120, height: 3, color: INK });

  y -= 14;
  const b = fit(clean(d.body), body, 16, 10, 600, Math.floor((y - 170) / 23));
  for (const line of b.lines) { page.drawText(line, { x: L, y, size: b.size, font: body, color: INK }); y -= b.size * 1.45; }

  const foot = 62;
  if (d.signatory) {
    const s = fit(clean(d.signatory), bold, 12, 8, 230, 2);
    page.drawLine({ start: { x: L, y: foot + 34 }, end: { x: L + 230, y: foot + 34 }, thickness: 1, color: INK });
    s.lines.forEach((line, i) => page.drawText(line, { x: L, y: foot + 18 - i * 14, size: s.size, font: bold, color: INK }));
  }
  const date = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" }).format(d.issuedAt);
  const mx = 372;
  page.drawText("Düzenlenme tarihi", { x: mx, y: foot + 62, size: 9, font: body, color: SOFT });
  page.drawText(date, { x: mx, y: foot + 47, size: 12, font: bold, color: INK });
  page.drawText("Belge numarası", { x: mx, y: foot + 22, size: 9, font: body, color: SOFT });
  page.drawText(d.number, { x: mx, y: foot + 7, size: 12, font: bold, color: INK });

  const url = `${env.APP_URL}/sertifika-dogrula?no=${d.number}`;
  drawQr(page, url, R - 92, foot, 92);
  const cap = "Doğrulamak için okutun";
  page.drawText(cap, { x: R - 92 + (92 - body.widthOfTextAtSize(cap, 8)) / 2, y: foot - 14, size: 8, font: body, color: SOFT });

  if (d.stamp) {
    const size = 92, w = display.widthOfTextAtSize(d.stamp, size), a = (24 * Math.PI) / 180;
    page.drawText(d.stamp, { x: W / 2 - (w / 2) * Math.cos(a) + 20, y: H / 2 - (w / 2) * Math.sin(a) - 20, size, font: display, color: rgb(0.76, 0.12, 0.1), opacity: 0.28, rotate: degrees(24) });
  }
  return doc.save();
}
