/** Güvenlik önlemleri: giriş sınırı, hesap taraması, oturum, CSRF, başlıklar, SSRF, yapılandırma, kod taraması. Belgesi: docs/tehdit-analizi.md */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";
import { middleware } from "@/middleware";
import { eventSettingsSchema } from "@/modules/events/settings";

const h = vi.hoisted(() => {
  for (const k of ["RESEND_API_KEY", "SMTP_HOST", "S3_ENDPOINT"]) delete process.env[k];
  return { jar: new Map<string, string>(), opt: {} as Record<string, unknown>, ip: "" };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { name: k, value: h.jar.get(k) } : undefined), set: (k: string, v: string, o: object) => { h.jar.set(k, v); Object.assign(h.opt, o); }, delete: (k: string) => void h.jar.delete(k) }),
  headers: async () => new Headers({ "x-forwarded-for": h.ip, "user-agent": "vitest" }),
}));

const kok = path.resolve(import.meta.dirname, "../..");

describe.skipIf(!/_test(\?|$)/.test(process.env.DATABASE_URL ?? ""))("hesap güvenliği", () => {
  let db: typeof import("@/lib/db")["db"], auth: typeof import("@/modules/auth/service"), session: typeof import("@/modules/auth/session"), files: typeof import("@/modules/files/service");
  const tag = `gv${Date.now().toString(36)}`, SIFRE = "Dogru12345!", posta = (k: string) => `${k}.${tag}@example.com`;
  let id = "";
  const hata = (p: Promise<unknown>) => p.then(() => null, (e) => ({ code: e.code, message: e.message }));

  beforeAll(async () => {
    h.ip = `10.${Math.floor(Math.random() * 250)}.${Date.now() % 250}.3`;
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    ({ db } = await import("@/lib/db"));
    [auth, session, files] = await Promise.all([import("@/modules/auth/service"), import("@/modules/auth/session"), import("@/modules/files/service")]);
    const { hashPassword } = await import("@/lib/password");
    id = (await db.user.create({ data: { email: posta("kisi"), firstName: "Güvenlik", lastName: "Test", passwordHash: await hashPassword(SIFRE), emailVerifiedAt: new Date() } })).id;
  });
  afterAll(async () => {
    if (!db) return;
    await db.user.deleteMany({ where: { email: { endsWith: `${tag}@example.com` } } });
    await db.rateLimitBucket.deleteMany({ where: { OR: [{ key: { contains: tag } }, { key: { contains: h.ip } }] } });
    await db.$disconnect();
  });

  it("şifre ve oturum anahtarı düz yazılmaz; çerez betiklere kapalıdır", async () => {
    await auth.login({ email: posta("kisi"), password: SIFRE });
    const u = await db.user.findUniqueOrThrow({ where: { id }, include: { sessions: true } }), token = h.jar.get(session.SESSION_COOKIE)!;
    expect(u.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(u.sessions).toHaveLength(1);
    expect(u.sessions[0].id).not.toBe(token);
    expect(h.opt).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("şifre değişince diğer cihazlardaki oturumlar kapanır; pasif hesap ve süresi dolan oturum içeri giremez", async () => {
    const buCihaz = h.jar.get(session.SESSION_COOKIE)!;
    h.jar.clear(); await session.createSession(id); const baska = h.jar.get(session.SESSION_COOKIE)!;
    h.jar.set(session.SESSION_COOKIE, buCihaz);
    await auth.changePassword({ current: SIFRE, next: "Yeni123456!", confirm: "Yeni123456!" });
    h.jar.set(session.SESSION_COOKIE, baska);
    expect(await session.getSession()).toBeNull();
    h.jar.clear(); await session.createSession(id);
    expect(await session.getSession()).not.toBeNull();
    await db.user.update({ where: { id }, data: { isActive: false } });
    expect(await session.getSession()).toBeNull();
    await db.user.update({ where: { id }, data: { isActive: true } });
    await db.session.updateMany({ where: { userId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await session.getSession()).toBeNull();
    h.jar.clear();
  });

  it("kayıtlı olmayan e-posta, yanlış şifreyle aynı yanıtı alır; sıfırlama isteği de hesabın varlığını belli etmez", async () => {
    const yok = await hata(auth.login({ email: posta("yok"), password: "Yanlis12345!" })), yanlis = await hata(auth.login({ email: posta("kisi"), password: "Yanlis12345!" }));
    expect(yok).toEqual(yanlis);
    expect(await auth.requestPasswordReset(posta("yok"))).toEqual(await auth.requestPasswordReset(posta("kisi")));
    expect(await db.emailMessage.count({ where: { to: posta("yok") } })).toBe(0);
  });

  it("beş yanlış denemeden sonra doğru şifre bile 15 dakika kabul edilmez", async () => {
    for (let i = 0; i < 5; i++) await hata(auth.login({ email: posta("kisi"), password: `Yanlis1234${i}!` }));
    expect(await hata(auth.login({ email: posta("kisi"), password: "Yeni123456!" }))).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("dosya kotası dolunca yeni yükleme başlamaz", async () => {
    await session.createSession(id);
    await db.fileObject.create({ data: { key: `t/${tag}`, visibility: "PRIVATE", purpose: "MEDIA", originalName: "x", mimeType: "image/png", size: 299 * 1024 * 1024, ownerId: id, status: "READY" } });
    expect(await hata(files.requestUpload({ purpose: "MEDIA", name: "a.png", contentType: "image/png", size: 2 * 1024 * 1024 }))).toMatchObject({ message: expect.stringMatching(/kota/) });
    await db.fileObject.deleteMany({ where: { ownerId: id } });
  });
});

describe("web güvenliği", () => {
  it("CSRF: başka siteden, kökensiz ya da bozuk kökenle gelen yazma isteği reddedilir", () => {
    const sor = (origin: string | null, method = "POST", yol = "/api/files/local") => middleware(new NextRequest(`https://jam.example${yol}`, { method, headers: { host: "jam.example", ...(origin !== null && { origin }) } })).status;
    for (const o of ["https://kotu.example", "https://jam.example.kotu.example", "null", "bozuk", null]) expect(sor(o), String(o)).toBe(403);
    expect(sor("https://jam.example")).toBe(200);
    expect(sor(null, "GET")).toBe(200);
    expect(sor(null, "POST", "/api/cron")).toBe(200); // kendi gizli anahtarıyla doğrulanır
  });

  it("zamanlanmış işler anahtarsız ya da yanlış anahtarla çalışmaz", async () => {
    const { POST } = await import("@/app/api/cron/route");
    for (const a of [undefined, "Bearer yanlis", "Bearer "]) expect((await POST(new NextRequest("https://jam.example/api/cron", { method: "POST", headers: a ? { authorization: a } : {} }))).status).toBe(401);
  });

  it("güvenlik başlıkları bütün sayfalara eklenir", async () => {
    const [kural] = await nextConfig.headers!(), b = Object.fromEntries(kural.headers.map((x) => [x.key, x.value]));
    for (const p of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) expect(b["Content-Security-Policy"]).toContain(p);
    expect(b).toMatchObject({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin", "Cross-Origin-Opener-Policy": "same-origin" });
  });

  it("SSRF: Teams adresi yalnızca Microsoft alan adlarında olabilir", () => {
    const dene = (u: string) => eventSettingsSchema.safeParse({ integrations: { teamsWebhookUrl: u } }).success;
    for (const u of ["https://localhost/x", "http://169.254.169.254/latest", "https://webhook.office.com.kotu.example/x", "https://kotu.example/?webhook.office.com", "https://kotuwebhook-office.com/", "http://x.webhook.office.com/a"]) expect(dene(u), u).toBe(false);
    expect(dene("https://prod-12.westeurope.logic.azure.com/workflows/abc")).toBe(true);
  });

  it("üretimde varsayılan anahtarlarla uygulama açılmaz", () => {
    const ac = (env: object) => { try { execFileSync("npx", ["tsx", "-e", "import('./src/lib/env.ts')"], { cwd: kok, stdio: "pipe", env: { PATH: process.env.PATH, NODE_ENV: "production", DATABASE_URL: "x", ...env } }); return "açıldı"; } catch (e) { return String((e as { stderr: Buffer }).stderr); } };
    const iyi = { APP_SECRET: "x".repeat(40), CRON_SECRET: "y".repeat(20) };
    expect(ac({ ...iyi, APP_SECRET: undefined })).toMatch(/APP_SECRET/);
    expect(ac({ ...iyi, CRON_SECRET: undefined })).toMatch(/CRON_SECRET/);
    expect(ac(iyi)).toBe("açıldı");
  }, 30_000);

  it("kod taraması: parametresiz SQL yok, ham HTML yalnızca QR kodunda, istemciye giden gizli değişken yok", () => {
    const dosya = readdirSync(path.join(kok, "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f, s: readFileSync(path.join(kok, "src", f), "utf8") }));
    const gecen = (r: RegExp) => dosya.filter((d) => r.test(d.s)).map((d) => d.f).sort();
    expect(gecen(/(queryRaw|executeRaw)Unsafe|Prisma\.raw\(/)).toEqual([]);
    expect(gecen(/dangerouslySetInnerHTML/)).toEqual(["components/media/wall.tsx", "components/qr-rotator.tsx"]);
    expect(gecen(/NEXT_PUBLIC_/)).toEqual([]);
    expect(dosya.filter((d) => /^["']use client["']/.test(d.s) && /@\/lib\/(env|db|crypto)"/.test(d.s)).map((d) => d.f)).toEqual([]);
  });
});
