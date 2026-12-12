import { z } from "zod";

/**
 * Türkiye 2016'dan beri sabit UTC+3 kullanır. Formlardaki datetime-local değerleri bu saat diliminde
 * yorumlanır; sunucu (Vercel) UTC'de çalıştığı için kaymayı önler.
 */
const OFFSET_MIN = 180;

export function parseLocalDateTime(v: unknown): Date | null {
  if (v === "" || v == null) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) return new Date(`${s}${s.length === 16 ? ":00" : ""}+03:00`);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toLocalInput(d: Date | string | null | undefined) {
  if (!d) return "";
  return new Date(new Date(d).getTime() + OFFSET_MIN * 60000).toISOString().slice(0, 16);
}

/** Formdaki datetime-local alanı için Zod şeması (İstanbul saatiyle yorumlanır). */
export const localDate = z.preprocess((v) => parseLocalDateTime(v) ?? v, z.date({ message: "Geçerli bir tarih ve saat girin." }));
