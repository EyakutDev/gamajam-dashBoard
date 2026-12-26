/** Hızlı arama, takvim görünümü, ekip bölümü ve yüklenebilir uygulama. */
import { expect, etkinlik, oturum, tasmaz, test } from "./ortak";

test.describe("organizatör", () => {
  test.use({ storageState: oturum("organizator") });
  test("Ctrl+K ile aday bulunur; klavyeyle gezilip açılır", async ({ page }) => {
    const e = await etkinlik("APPLICATION");
    await page.goto(`/panel/e/${e.id}`);
    await expect(page.getByRole("button", { name: /^Ara/ })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Control+k");
    const kutu = page.getByRole("combobox", { name: /ara/ });
    await expect(kutu).toBeFocused();
    await expect(page.getByRole("option", { name: "Bütçe ve sponsor" })).toBeVisible();
    await kutu.fill("kriter");
    await expect(page.getByRole("option").first()).toContainText("Kriterler");
    await kutu.press("ArrowDown"); await kutu.press("ArrowUp"); await kutu.press("Enter");
    await expect(page).toHaveURL(/\/kriterler$/);
    await page.keyboard.press("Control+k"); await expect(kutu).toBeFocused();
    await page.keyboard.press("Escape"); await expect(kutu).toBeHidden();
  });
  test("eğitim programı takvim olarak görünür", async ({ page }) => {
    const e = await etkinlik("TRAINING");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/panel/e/${e.id}/egitimler?gorunum=takvim`);
      await expect(page.getByRole("table", { name: "Eğitim takvimi" }).getByRole("link").first()).toBeVisible();
      await tasmaz(page, `takvim ${width}`);
    }
  });
});

test("ziyaretçi telefonda oyun arar; etkinlik sayfasında ekip görünür", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const e = await etkinlik("TRAINING");
  await page.goto(`/etkinlik/${e.slug}`);
  await expect(page.getByRole("heading", { name: "Ekip" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /^Ara/ }).click();
  await page.getByRole("combobox", { name: /ara/ }).fill("arşiv");
  await tasmaz(page, "arama penceresi");
  await page.getByRole("option", { name: "Arşiv", exact: true }).click();
  await expect(page).toHaveURL(/\/arsiv$/);
});

test.describe("çevrimdışı", () => {
  test.use({ storageState: oturum("katilimci") });
  test("bağlantı kesilince Türkçe sayfa çıkar; kişisel sayfalar tarayıcıda saklanmaz", async ({ page, context, hatalar }) => {
    await page.goto("/panel");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.waitForLoadState("networkidle");
    const saklanan = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
    expect(saklanan).toContain("/cevrimdisi.html");
    expect(saklanan.filter((p) => !/^\/(_next\/static\/|cevrimdisi\.html$|icon)/.test(p))).toEqual([]);
    await context.setOffline(true);
    await page.goto("/panel");
    await expect(page.getByRole("heading", { name: "Bağlantı yok" })).toBeVisible();
    await context.setOffline(false);
    await page.getByRole("link", { name: "Yeniden dene" }).click();
    await expect(page.getByRole("heading", { name: /Merhaba/ })).toBeVisible();
    hatalar.length = 0; // bağlantı kesikken tarayıcının yazdığı ağ hataları beklenir
  });
});

test("uygulama bildirimi ve simgeleri geçerli", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m).toMatchObject({ display: "standalone", lang: "tr" });
  for (const i of m.icons) expect((await request.get(i.src)).status(), i.src).toBe(200);
});
