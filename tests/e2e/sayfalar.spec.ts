/** Her rolün menüsündeki bütün sayfalar masaüstünde ve telefonda açılır, taşmaz, hata vermez. */
import { ANLIK, expect, etkinlik, oturum, tasmaz, test, type Rol } from "./ortak";

const GEZI: [Rol, Parameters<typeof etkinlik>[0]][] = [
  ["organizator", "APPLICATION"], ["organizator", "TRAINING"], ["organizator", "JAM"], ["organizator", "JUDGING"], ["organizator", "ARCHIVED"],
  ["egitmen", "TRAINING"], ["asistan", "TRAINING"], ["juri", "JUDGING"], ["katilimci", "TRAINING"], ["katilimci", "JAM"], ["katilimci", "ARCHIVED"],
];
for (const [rol, asama] of GEZI)
  test.describe(() => {
    test.use({ storageState: oturum(rol) });
    test(`${rol} menüsü: ${asama}`, async ({ page, hatalar }) => {
      test.slow();
      const e = await etkinlik(asama);
      await page.goto(`/panel/e/${e.id}`);
      const links = await page.locator(`nav a[href^="/panel"], aside a[href^="/panel"]`).evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute("href")!))]);
      expect(links.length).toBeGreaterThan(rol === "organizator" ? 20 : 3);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        for (const l of links) {
          const r = await page.goto(l);
          expect(r!.status(), l).toBe(200);
          await expect(page.locator("h1").first(), l).toBeVisible();
          await tasmaz(page, `${l} (${width})`);
          for (let i = 0; i < 2 && hatalar.some((h) => ANLIK.test(h)); i++) {
            hatalar.splice(0, Infinity, ...hatalar.filter((h) => !ANLIK.test(h)));
            await page.reload();
          }
          expect(hatalar, l).toEqual([]);
        }
      }
    });
  });

test("genel sayfalar girişsiz açılır", async ({ page }) => {
  const [a, b, c] = await Promise.all([etkinlik("ARCHIVED"), etkinlik("APPLICATION"), etkinlik("JUDGING")]);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const u of ["/", "/etkinlikler", "/oyunlar", "/arsiv", `/arsiv/${a.slug}`, `/etkinlik/${b.slug}`, `/etkinlik/${c.slug}`, `/etkinlik/${b.slug}/basvuru`, "/sertifika-dogrula", "/gizlilik", "/giris"]) {
      expect((await page.goto(u))!.status(), u).toBe(200);
      await tasmaz(page, `${u} (${width})`);
    }
  }
});

test("olmayan adres Türkçe sayfa gösterir", async ({ page }) => {
  expect((await page.goto("/boyle-bir-sayfa-yok"))!.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Bu yol bir yere çıkmıyor" })).toBeVisible();
});
