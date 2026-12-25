import { z } from "zod";

/**
 * Elle yazılan tutarı "1250.50" biçimine çevirir. Kabul edilenler: 1250 · 1250,5 · 1250.50 · 1.250 · 1.250,50 · 1.250 ₺
 * Noktadan sonra tam üç hane varsa nokta binlik ayracıdır. Anlaşılamayan ya da negatif tutar null döner.
 */
export function parseMoney(v: string): string | null {
  const s = v.replace(/\s|₺|TL$/gi, "");
  const plain = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : /^\d+([.,]\d{1,2})?$/.test(s) ? s.replace(",", ".") : null;
  // Sütun Decimal(12,2): tam kısım en çok 9 hane tutulur ki toplamlar da sığsın
  return plain && plain.split(".")[0].replace(/^0+(?=\d)/, "").length <= 9 ? plain : null;
}

export const money = z.string({ message: "Tutar girin." }).transform((v, ctx) => {
  const m = parseMoney(v);
  if (m === null) ctx.addIssue({ code: "custom", message: "Tutarı 1250 ya da 1.250,50 biçiminde girin." });
  return m ?? "0";
});
export const positiveMoney = money.refine((v) => Number(v) > 0, "Tutar sıfırdan büyük olmalı.");

/** Form alanında gösterilecek değer: 1250.5 → "1250,50", 1250 → "1250" */
export const moneyInput = (v: { toString(): string } | null | undefined) => (v == null ? "" : Number(v.toString()).toFixed(2).replace(/\.00$/, "").replace(".", ","));
