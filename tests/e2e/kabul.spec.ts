/** Kabul testlerinin tarayıcıdan geçen yüzü. Servis düzeyindeki tam karşılıkları tests/integration altındadır. */
import { strToU8, zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { db, etkinlik, expect, onayla, oturum, tasmaz, test } from "./ortak";

const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); return Buffer.from(await d.save()); };

test("KT-01 KT-19: başvuru doldurulur, sahte PDF reddedilir, e-posta doğrulanır, ikinci başvuru engellenir", async ({ page, context }) => {
  const e = await etkinlik("APPLICATION"), no = "202199001", mail = `${no}@ogr.balikesir.edu.tr`;
  await context.addCookies([{ name: "gj_view", value: "classic", url: "http://localhost:3000" }]);
  const doldur = async () => {
    await page.goto(`/etkinlik/${e.slug}/basvuru`);
    for (const [k, v] of [["firstName", "Şule"], ["lastName", "Işık"], ["email", mail], ["studentNo", no], ["phone", "0555 000 00 00"], ["gpa", "3,20"], ["githubUsername", "https://github.com/octocat"], ["motivation", "Bir oyunu baştan sona bir ekiple bitirmek istiyorum."]]) await page.fill(`#${k}`, v);
    await page.locator("input[value=DESIGNER]").check();
    await page.selectOption("#facultyId", { index: 1 });
    await page.selectOption("#departmentId", { index: 1 });
    await page.selectOption("#classYear", "3");
    await page.check("input[name=kvkk]");
  };
  await doldur();
  await page.setInputFiles("input[type=file]", { name: "transkript.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ zararlı ".repeat(30)) });
  await expect(page.getByText(/içerik türü izinli değil/)).toBeVisible();
  await page.setInputFiles("input[type=file]", { name: "transkript.pdf", mimeType: "application/pdf", buffer: await pdf() });
  await expect(page.getByText("✓ Yüklendi")).toBeVisible();
  await page.getByRole("button", { name: "Başvurumu gönder" }).click();
  await expect.poll(() => db.application.count({ where: { studentNo: no } })).toBe(1);

  const ileti = { where: { to: mail, templateKey: "application.verify" } };
  await expect.poll(() => db.emailMessage.count(ileti)).toBe(1); // başvurudan hemen sonra yazılır
  const m = await db.emailMessage.findFirstOrThrow(ileti);
  await page.goto(/\/basvuru\/dogrula\?token=[\w-]+/.exec(m.text)![0]);
  await page.locator("main button[type=submit]").first().click();
  await expect.poll(async () => (await db.application.findFirstOrThrow({ where: { studentNo: no } })).status).toBe("SUBMITTED");

  await doldur();
  await page.setInputFiles("input[type=file]", { name: "transkript.pdf", mimeType: "application/pdf", buffer: await pdf() });
  await expect(page.getByText("✓ Yüklendi")).toBeVisible();
  await page.getByRole("button", { name: "Başvurumu gönder" }).click();
  await expect(page.getByText(/zaten başvuru yapılmış/)).toBeVisible();
  expect(await db.application.count({ where: { studentNo: no } })).toBe(1);
});

test.describe("katılımcı", () => {
  test.use({ storageState: oturum("katilimci") });

  test("KT-06 KT-07 KT-18: organizatör sayfaları, başkasının başvurusu, ücretler ve yabancı etkinlik kapalıdır", async ({ page }) => {
    const [kendi, yabanci] = [await etkinlik("TRAINING"), await etkinlik("JUDGING")];
    const app = await db.application.findFirstOrThrow({ where: { eventId: kendi.id, email: { not: "katilimci@example.com" } } });
    for (const u of ["basvurular", `basvurular/${app.id}`, "hakedis", "egitmen/hakedis", "butce", "raporlar", "denetim", "juri"]) expect((await page.goto(`/panel/e/${kendi.id}/${u}`))!.status(), u).toBe(404);
    expect((await page.goto(`/panel/e/${yabanci.id}`))!.status()).toBe(404);
    for (const k of ["applications", "payouts", "budget"]) expect([400, 403, 404], k).toContain((await page.request.get(`/api/export/${k}?event=${kendi.id}`)).status());
    const f = await db.fileObject.findUniqueOrThrow({ where: { id: app.transcriptFileId! } });
    expect((await page.request.get(`/api/files/public/${f.key}`)).status()).toBe(404);
    expect((await page.request.get(`/api/files/local?v=PRIVATE&key=${encodeURIComponent(f.key)}&exp=${Date.now() + 1e6}&sig=0`)).status()).toBe(process.env.S3_ENDPOINT ? 404 : 403); // S3 varken bu uç kapalıdır
  });

  test("KT-11: açıklanmamış tema hiçbir sayfanın içinde geçmez", async ({ page }) => {
    const e = await etkinlik("TRAINING"), t = await db.jamTheme.findUniqueOrThrow({ where: { eventId: e.id } });
    expect(t.revealAt!.getTime()).toBeGreaterThan(Date.now());
    for (const u of [`/panel/e/${e.id}/katilimci`, `/panel/e/${e.id}/takim`, `/panel/e/${e.id}/duyuru-panosu`, `/etkinlik/${e.slug}`, "/"]) {
      const html = await (await page.request.get(u)).text();
      expect(html, u).not.toContain(t.title);
      expect(html, u).not.toContain(t.description!.slice(0, 20));
    }
  });

  test("oyun teslim edilir ve kesinleştirilir", async ({ page }) => {
    const e = await etkinlik("JAM");
    await page.goto(`/panel/e/${e.id}/takim/oyun`);
    await page.fill("#title", "Ters Merdiven");
    await page.fill("#description", "Merdivenden indikçe yükseldiğin kısa bir bulmaca oyunu.");
    await page.getByRole("button", { name: "Bilgileri kaydet" }).click();
    await expect.poll(() => db.game.count({ where: { eventId: e.id, title: "Ters Merdiven" } })).toBe(1);
    const zip = Buffer.from(zipSync({ "index.html": strToU8("<!doctype html><title>Ters Merdiven</title><canvas></canvas>") }));
    await page.locator("form").filter({ hasText: "Yeni sürüm teslim et" }).locator("input[type=file]").setInputFiles({ name: "oyun.zip", mimeType: "application/zip", buffer: zip });
    await expect(page.getByText("✓ Yüklendi")).toBeVisible();
    await page.check("input[name=html5]");
    await page.getByRole("button", { name: "Yeni sürüm teslim et" }).click();
    await expect(page.getByRole("button", { name: "Kesinleştir" })).toBeVisible();
    await page.getByRole("button", { name: "Kesinleştir" }).click();
    await onayla(page);
    await expect.poll(async () => (await db.game.findFirstOrThrow({ where: { title: "Ters Merdiven" } })).finalSubmissionId).not.toBeNull();
    expect((await db.gameSubmission.findFirstOrThrow({ where: { game: { title: "Ters Merdiven" } } })).isHtml5).toBe(true);
  });

  test("KT-13: süresi dolan etkinlikte teslim formu yoktur", async ({ page }) => {
    const e = await etkinlik("ARCHIVED");
    await page.goto(`/panel/e/${e.id}/takim/oyun`);
    await expect(page.getByText(/Teslim süresi doldu/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Yeni sürüm teslim et" })).toHaveCount(0);
  });

  test("kendi belgesini PDF olarak indirir, başkasınınkini indiremez", async ({ page }) => {
    const e = await etkinlik("ARCHIVED"), ben = await db.user.findUniqueOrThrow({ where: { email: "katilimci@example.com" } });
    const [benim, baskasi] = await Promise.all([db.certificate.findFirstOrThrow({ where: { eventId: e.id, userId: ben.id } }), db.certificate.findFirstOrThrow({ where: { eventId: e.id, userId: { not: ben.id } } })]);
    const r = await page.request.get(`/api/belge/${benim.id}`);
    expect((await r.body()).subarray(0, 5).toString()).toBe("%PDF-");
    expect([403, 404]).toContain((await page.request.get(`/api/belge/${baskasi.id}`)).status());
  });
});

test("KT-22: iptal edilen belge doğrulama sayfasında geçersiz görünür", async ({ page }) => {
  const [iptal, gecerli] = await Promise.all([{ not: null }, null].map((revokedAt) => db.certificate.findFirstOrThrow({ where: { revokedAt } })));
  await page.goto(`/sertifika-dogrula?no=${iptal.number}`);
  await expect(page.getByRole("heading", { name: "Bu belge iptal edilmiş" })).toBeVisible();
  await page.goto(`/sertifika-dogrula?no=${gecerli.number}`);
  await expect(page.getByRole("heading", { name: "Bu belge geçerli" })).toBeVisible();
});

test("KT-23: oyun tarayıcıda çalışır ama siteye, çereze ve depolamaya erişemez", async ({ page, hatalar }) => {
  const g = await db.game.findFirstOrThrow({ where: { event: { status: "ARCHIVED" } } });
  await page.goto(`/oyun/${g.slug}`);
  await page.getByRole("button", { name: /Tarayıcıda oyna/ }).click();
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts allow-pointer-lock");
  await expect(page.frameLocator("iframe").locator("canvas")).toBeVisible();
  const frame = page.frames().find((f) => f.url().includes("/games/"))!;
  expect(new URL(frame.url()).origin).not.toBe(new URL(page.url()).origin);
  const r = await frame.evaluate(async () => {
    const dene = async (f: () => unknown) => { try { return `AÇIK: ${await f()}`; } catch { return "kapalı"; } };
    const c = document.querySelector("canvas")!, px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    return {
      cizim: new Set(new Uint32Array(px.buffer)).size > 2, koken: self.origin,
      cerez: await dene(() => document.cookie), depo: await dene(() => localStorage.length), ust: await dene(() => window.parent.document.title),
      yonlendirme: await dene(() => { window.top!.location.href = "about:blank"; }), api: await dene(() => fetch("http://localhost:3000/panel", { credentials: "include" }).then((x) => x.text())), pencere: String(window.open("about:blank")),
    };
  });
  expect(r).toEqual({ cizim: true, koken: "null", cerez: "kapalı", depo: "kapalı", ust: "kapalı", yonlendirme: "kapalı", api: "kapalı", pencere: "null" });
  await expect(page).toHaveURL(new RegExp(`/oyun/${g.slug}`));
  // Tarayıcının engelleme iletileri beklenen sonuçtur
  expect(hatalar.every((h) => /sandbox|Content Security Policy|blocked by CORS|net::ERR_FAILED/.test(h))).toBe(true);
  hatalar.length = 0;
});

test.describe("ziyaretçi", () => {
  test.use({ storageState: oturum("ziyaretci") });
  test("KT-24: halk oylamasında tek oy verilir", async ({ page }) => {
    const e = await etkinlik("JUDGING"), [a, b] = await db.game.findMany({ where: { eventId: e.id, isPublished: true }, take: 2 });
    await page.goto(`/oyun/${a.slug}`);
    await page.getByRole("button", { name: /Bu oyuna oy ver/ }).click();
    await onayla(page);
    await expect(page.getByText(/için kullandınız/)).toBeVisible();
    await page.goto(`/oyun/${b.slug}`);
    await expect(page.getByRole("button", { name: /Bu oyuna oy ver/ })).toHaveCount(0);
    expect(await db.publicVote.count({ where: { eventId: e.id, user: { email: "ziyaretci@example.com" } } })).toBe(1);
  });
});

test.describe("jüri", () => {
  test.use({ storageState: oturum("juri") });
  test("KT-14: jüri puanını onaylar, sonra değiştiremez", async ({ page }) => {
    const e = await etkinlik("JUDGING"), ben = await db.user.findUniqueOrThrow({ where: { email: "juri@example.com" } });
    const g = await db.game.findFirstOrThrow({ where: { eventId: e.id, isPublished: true, evaluations: { none: { juryId: ben.id } } } });
    await page.goto(`/panel/e/${e.id}/juri-paneli/${g.id}`);
    for (const i of await page.locator("input[name^='score.']").all()) await i.fill("8");
    await page.fill("textarea[name=feedback]", "Atmosfer çok güçlü, bulmacalar biraz kısa kalmış.");
    await page.getByRole("button", { name: "Onayla ve kilitle" }).click();
    await expect(page.getByText("Onaylandı · kilitli")).toBeVisible();
    await expect(page.locator("input[name^='score.']").first()).toBeDisabled();
    await tasmaz(page, "jüri paneli");
  });
});

test.describe("organizatör", () => {
  test.use({ storageState: oturum("organizator") });
  test("KT-17: hakediş süresi gerekçeyle düzeltilir ve geçmişte görünür", async ({ page }) => {
    const e = await etkinlik("TRAINING"), p = await db.payout.findFirstOrThrow({ where: { eventId: e.id, status: "PENDING" } });
    await page.goto(`/panel/e/${e.id}/hakedis`);
    const satir = page.locator("tr").filter({ has: page.getByRole("button", { name: "Onayla", exact: true }) }).first();
    await satir.getByText("Düzelt", { exact: true }).click();
    await satir.locator("input[name=minutes]").fill("45");
    await satir.locator("input[name=reason]").fill("Ders erken bitti");
    await satir.getByRole("button", { name: "Kaydet" }).click();
    await expect.poll(() => db.payoutAdjustment.count({ where: { payout: { eventId: e.id }, newMinutes: 45, reason: "Ders erken bitti" } })).toBe(1);
    expect(p.approvedMinutes).not.toBe(45);
    await page.goto(`/panel/e/${e.id}/denetim`);
    await expect(page.getByText(/Ders erken bitti/).first()).toBeVisible();
  });
});
