import { PrismaClient, type Event } from "@prisma/client";
import { test as base, expect, type Page } from "@playwright/test";

export const db = new PrismaClient();
export const ROLLER = ["yonetici", "organizator", "egitmen", "asistan", "juri", "katilimci", "katilimci2", "ziyaretci"] as const;
export type Rol = (typeof ROLLER)[number];
export const oturum = (rol: Rol) => `test-results/oturum/${rol}.json`;
export const SIFRE = "Ornek12345!";

/** Örnek veride her aşamadan bir etkinlik vardır. */
export const etkinlik = (asama: "APPLICATION" | "TRAINING" | "JAM" | "JUDGING" | "ARCHIVED"): Promise<Event> =>
  db.event.findFirstOrThrow({ where: asama === "ARCHIVED" ? { status: "ARCHIVED" } : { status: "PUBLISHED", phase: asama } });

/**
 * Next.js 15.5'te uzun sayfalarda yaklaşık %1 görülen, sayfa verisi gelirken React'in başlamasından doğan uyuşmazlık.
 * React sayfayı kendisi onarır. Kalıcı bir uyuşmazlık gizlenmesin diye sayfalar.spec.ts yeniden açıp tekrarına bakar.
 */
export const ANLIK = /React error #418/;

/** Sayfada yakalanmamış hata ya da konsol hatası olursa test düşer. */
export const test = base.extend<{ hatalar: string[] }>({
  hatalar: [async ({ page }, use) => {
    const hatalar: string[] = [];
    page.on("pageerror", (e) => hatalar.push(e.message));
    page.on("console", (m) => m.type() === "error" && !/status of 40[34]/.test(m.text()) && hatalar.push(m.text()));
    await use(hatalar);
    expect(hatalar.filter((h) => !ANLIK.test(h))).toEqual([]);
  }, { auto: true }],
});
export { expect };

export const tasmaz = async (page: Page, ad: string) => expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${ad} yana taşıyor`).toBeLessThanOrEqual(0);
/** Sitenin kendi onay penceresi */
export const onayla = (page: Page) => page.locator("dialog[open] button", { hasText: "Onayla" }).click();
