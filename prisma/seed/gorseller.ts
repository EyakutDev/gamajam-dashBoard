import sharp from "sharp";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { rng } from "@/modules/jam/logic";

/** Örnek görseller kodla çizilir: gerçek kişi ya da telifli görsel içermez. */
const rects = (r: string[]) => r.join("");
const k = (x: number, y: number, w: number, h: number, f: string, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"${o < 1 ? ` opacity="${o}"` : ""}/>`;
const svg = (w: number, h: number, body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 8}" height="${h * 8}" shape-rendering="crispEdges">${body}</svg>`);

/** Piksel manzara: gökyüzü, güneş, tepeler, küçük bir kahraman. Oyun kapağı olarak kullanılır. */
export async function kapak(tohum: string, [zemin, koyu, ana, vurgu]: readonly string[]) {
  const r = rng(tohum), W = 160, H = 90, b: string[] = [k(0, 0, W, H, zemin)];
  for (let i = 0; i < 5; i++) b.push(k(0, i * 9, W, 9, vurgu, 0.32 - i * 0.06));
  const sx = 20 + Math.floor(r() * 100);
  for (const [dx, dy, w, h] of [[2, 0, 14, 18], [0, 2, 18, 14]]) b.push(k(sx + dx, 12 + dy, w, h, vurgu));
  for (const [renk, taban, oy] of [[ana, 48, 0.45], [ana, 60, 1], [koyu, 74, 1]] as const) {
    let y: number = taban;
    for (let x = 0; x < W; x += 4) { y = Math.max(taban - 12, Math.min(taban + 8, y + Math.floor(r() * 3 - 1) * 2)); b.push(k(x, y, 4, H - y, renk, oy)); }
  }
  const hx = 30 + Math.floor(r() * 90);
  b.push(k(hx, 54, 10, 10, zemin), k(hx, 54, 10, 3, vurgu), k(hx + 2, 59, 2, 2, koyu), k(hx + 6, 59, 2, 2, koyu), k(hx + 1, 64, 8, 7, vurgu), k(hx + 1, 71, 3, 3, koyu), k(hx + 6, 71, 3, 3, koyu));
  for (let i = 0; i < 16; i++) b.push(k(Math.floor(r() * 40) * 4, Math.floor(r() * 10) * 4, 1, 1, koyu, 0.5));
  return new Uint8Array(await sharp(svg(W, H, rects(b))).png({ compressionLevel: 9, palette: true }).toBuffer());
}

export type Sahne = "sinif" | "masa" | "sahne" | "gece" | "ikram";
/** Etkinlik karesi: kalabalık bir sınıf, çalışan takım, sahne… Figürler genel piksel karakterlerdir. */
export async function kare(tohum: string, sahne: Sahne) {
  const r = rng(tohum), W = 160, H = 107, b: string[] = [];
  const TEN = ["#f1c9a5", "#d9a47a", "#a8734c", "#7b4d30"], SAC = ["#2a211c", "#5b3a22", "#8a5a2b", "#c79a4b"], UST = ["#c4452b", "#2f6d5b", "#e0a429", "#3f6fa3", "#8b5a83", "#e07b4a"];
  const sec = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const kisi = (x: number, y: number) => b.push(k(x, y, 9, 4, sec(SAC)), k(x + 1, y + 3, 7, 7, sec(TEN)), k(x + 2, y + 6, 1, 1, "#1b2c25"), k(x + 6, y + 6, 1, 1, "#1b2c25"), k(x - 1, y + 10, 11, 11, sec(UST)));
  const duvar = { sinif: "#e9dfc3", masa: "#d8e3d6", sahne: "#3a2f3f", gece: "#22303f", ikram: "#f0e0c8" }[sahne], yer = { sinif: "#b98f5e", masa: "#a97f55", sahne: "#6b4a35", gece: "#2d2a33", ikram: "#c29a68" }[sahne];
  b.push(k(0, 0, W, H, duvar), k(0, 70, W, H - 70, yer));
  if (sahne === "sinif") b.push(k(38, 10, 84, 36, "#1b2c25"), k(40, 12, 80, 32, "#f7f2e2"), k(46, 18, 34, 3, "#c4452b"), k(46, 25, 48, 2, "#8b8f82"), k(46, 30, 42, 2, "#8b8f82"), k(100, 20, 14, 16, "#2f6d5b"));
  if (sahne === "sahne") b.push(k(30, 8, 100, 30, "#f2b134"), k(33, 11, 94, 24, "#c4452b"), k(20, 56, 120, 14, "#8a5f42"), k(72, 46, 16, 10, "#f2b134"), k(77, 40, 6, 6, "#f7d98b"));
  if (sahne === "gece") for (let i = 0; i < 4; i++) b.push(k(10 + i * 38, 8, 26, 26, "#101820"), k(12 + i * 38, 10, 10, 10, "#f2b134", 0.7), k(24 + i * 38, 22, 10, 10, "#f2b134", r() > 0.5 ? 0.7 : 0.15));
  if (sahne === "ikram") for (let i = 0; i < 7; i++) b.push(k(14 + i * 20, 50, 9, 8, sec(UST)), k(16 + i * 20, 47, 5, 3, "#f7f2e2"));
  if (sahne === "masa") b.push(k(12, 10, 30, 22, "#f2b134"), k(16, 14, 8, 6, "#c4452b"), k(28, 14, 8, 6, "#2f6d5b"), k(16, 23, 20, 2, "#1b2c25"), k(110, 8, 36, 30, "#bcd6e6"), k(127, 8, 2, 30, "#f7f2e2"));
  const sira = { sinif: [50, 58], masa: [44, 58], sahne: [34, 80], gece: [46, 58], ikram: [28, 74] }[sahne];
  for (const y of sira) for (let i = 0; i < 7; i++) if (r() > 0.2) kisi(8 + i * 21 + Math.floor(r() * 5), y);
  if (sahne !== "sahne" && sahne !== "ikram") for (let i = 0; i < 5; i++) b.push(k(8 + i * 30, 84, 26, 4, "#7a5637"), k(14 + i * 30, 75, 14, 9, "#26313a"), k(15 + i * 30, 76, 12, 7, sec(["#7fd1c0", "#f2b134", "#e07b4a"])));
  return new Uint8Array(await sharp(svg(W, H, rects(b))).jpeg({ quality: 90 }).toBuffer());
}

const ASCII: Record<string, string> = { ı: "i", İ: "I", ğ: "g", Ğ: "G", ü: "u", Ü: "U", ş: "s", Ş: "S", ö: "o", Ö: "O", ç: "c", Ç: "C" };
const duz = (s: string) => s.replace(/[ıİğĞüÜşŞöÖçÇ]/g, (c) => ASCII[c]);

/** Üzerinde sentetik olduğu yazan örnek transkript. */
export async function transkript(p: { ad: string; no: string; bolum: string; not: string }) {
  const doc = await PDFDocument.create(), page = doc.addPage([420, 300]);
  const [n, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  page.drawText("ORNEK TRANSKRIPT (sentetik veri, resmi belge degildir)", { x: 30, y: 255, size: 12, font: bold });
  [`Ad Soyad: ${p.ad}`, `Ogrenci no: ${p.no}`, `Bolum: ${p.bolum}`, `Genel not ortalamasi: ${p.not}`].forEach((t, i) => page.drawText(duz(t), { x: 30, y: 220 - i * 22, size: 11, font: n }));
  return new Uint8Array(await doc.save());
}
