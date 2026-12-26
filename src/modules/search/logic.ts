/** Türkçe harf ayrımı yapmadan karşılaştırma: "isik" → "Işık", "BASVURU" → "Başvuru" */
export const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFKD").replace(/\p{M}/gu, "").trim();
export const words = (q: string) => q.split(/\s+/).filter(Boolean).slice(0, 5);
export const matches = (text: string, q: string) => words(fold(q)).every((w) => fold(text).includes(w));
/** ILIKE, i/İ ve ı/I çiftlerini bilmez; sözcüğün Türkçe büyük ve küçük biçimleri de aranır. % ve _ joker olmasın diye kaçırılır (Prisma bunu yapmaz). */
export const variants = (w: string) => [...new Set([w, w.toLocaleLowerCase("tr-TR"), w.toLocaleUpperCase("tr-TR")])].map((v) => v.replace(/[\\%_]/g, "\\$&"));
