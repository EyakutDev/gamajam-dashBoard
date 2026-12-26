import { ROLLER, SIFRE, expect, oturum, test } from "./ortak";

for (const rol of ROLLER)
  test(`giriş: ${rol}`, async ({ page }) => {
    await page.goto("/giris");
    await page.fill("#email", `${rol}@example.com`);
    await page.fill("#password", SIFRE);
    await page.press("#password", "Enter");
    await page.waitForURL(/\/panel/);
    const c = (await page.context().cookies()).find((x) => x.name === "__Host-gj_session")!;
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
    await page.context().storageState({ path: oturum(rol) });
  });
