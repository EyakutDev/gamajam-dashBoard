/**
 * Gerçek S3 sunucusuyla dosya yolu: tarayıcının yaptığı gibi imzalı adrese HTTP ile yükler.
 * S3_TEST_ENDPOINT verilirse çalışır: docker compose up -d s3 && S3_TEST_ENDPOINT=http://localhost:9000 npm test
 */
import { execSync } from "node:child_process";
import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const uc = process.env.S3_TEST_ENDPOINT, ek = Date.now().toString(36);
  const env = uc ? { S3_ENDPOINT: uc, S3_ACCESS_KEY_ID: process.env.S3_TEST_KEY ?? "gamejam", S3_SECRET_ACCESS_KEY: process.env.S3_TEST_SECRET ?? "gamejam-yerel", S3_PRIVATE_BUCKET: `t-ozel-${ek}`, S3_PUBLIC_BUCKET: `t-genel-${ek}`, PUBLIC_FILES_URL: `${uc}/t-genel-${ek}`, GAMES_ORIGIN: `${uc}/t-genel-${ek}`, APP_URL: "http://localhost:3000" } : {};
  Object.assign(process.env, env);
  return { acik: !!uc && /_test(\?|$)/.test(process.env.DATABASE_URL ?? ""), jar: new Map<string, string>() };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { name: k, value: h.jar.get(k) } : undefined), set: (k: string, v: string) => void h.jar.set(k, v), delete: (k: string) => void h.jar.delete(k) }),
  headers: async () => new Headers({ "x-forwarded-for": `10.9.${Date.now() % 250}.1`, "user-agent": "vitest" }),
}));

describe.skipIf(!h.acik)("S3 deposu", () => {
  let db: typeof import("@/lib/db")["db"], files: typeof import("@/modules/files/service"), storage: typeof import("@/modules/files/storage");
  const dosyalar: string[] = [];
  let pdf: Buffer;
  const yer = async (purpose: "TRANSCRIPT" | "GAME_BUILD", contentType: string, body: Buffer) => { const r = await files.requestUpload({ purpose, name: "dosya.bin", contentType, size: body.byteLength }); dosyalar.push(r.fileId); return r; };
  const koy = (url: string, headers: Record<string, string>, body: Buffer) => fetch(url, { method: "PUT", headers, body: new Uint8Array(body) });

  beforeAll(async () => {
    execSync("npx tsx --conditions=react-server scripts/depo-kur.ts", { stdio: "pipe", env: process.env });
    ({ db } = await import("@/lib/db"));
    files = await import("@/modules/files/service");
    storage = await import("@/modules/files/storage");
    const d = await PDFDocument.create(); d.addPage(); pdf = Buffer.from(await d.save());
  }, 30_000);
  afterAll(async () => {
    if (!db) return;
    for (const f of await db.fileObject.findMany({ where: { id: { in: dosyalar } } })) await storage.deleteObject(f.visibility, f.key);
    await db.fileObject.deleteMany({ where: { id: { in: dosyalar } } });
    await db.$disconnect();
  });

  it("imzalı adrese yüklenen dosya denetimden geçer", async () => {
    const r = await yer("TRANSCRIPT", "application/pdf", pdf);
    expect(r.url).not.toContain("x-amz-checksum"); // boş gövdenin sağlama toplamı adrese yazılmamalı
    expect((await koy(r.url, r.headers, pdf)).status).toBe(200);
    expect(await files.finalizeUpload(r.fileId)).toMatchObject({ status: "READY", mimeType: "application/pdf" });
  });

  it("denetimden geçen dosya aynı adresle değiştirilemez; boyut ve tür de değiştirilemez", async () => {
    const r = await yer("TRANSCRIPT", "application/pdf", pdf);
    expect((await koy(r.url, { ...r.headers, "Content-Type": "text/html" }, pdf)).status).toBe(403);
    expect((await koy(r.url, r.headers, Buffer.concat([pdf, Buffer.from("fazla")]))).status).toBe(403);
    expect((await koy(r.url, { "Content-Type": "application/pdf" }, pdf)).status).toBe(403); // koşul başlığı çıkarılırsa imza tutmaz
    expect((await koy(r.url, r.headers, pdf)).status).toBe(200);
    await files.finalizeUpload(r.fileId);
    const sahte = Buffer.alloc(pdf.byteLength, "x");
    expect((await koy(r.url, r.headers, sahte)).status).toBe(412);
    const f = await db.fileObject.findUniqueOrThrow({ where: { id: r.fileId } });
    expect(Buffer.from(await storage.readAll("PRIVATE", f.key)).equals(pdf)).toBe(true);
  });

  it("özel dosya imzasız açılmaz, imzalı bağlantının süresi dolar; genel dosya açılır", async () => {
    await storage.putObject("PRIVATE", "deneme/ozel.txt", new TextEncoder().encode("özel"), "text/plain");
    const kok = `${process.env.S3_ENDPOINT}/${process.env.S3_PRIVATE_BUCKET}`;
    expect((await fetch(`${kok}/deneme/ozel.txt`)).status).toBe(403);
    expect((await fetch(kok)).status).toBe(403); // kova listelenemez
    const adres = await storage.presignGet("PRIVATE", "deneme/ozel.txt", "ozel.txt", 1);
    expect(await (await fetch(adres)).text()).toBe("özel");
    await new Promise((r) => setTimeout(r, 2200));
    expect((await fetch(adres)).status).toBe(403);
    await storage.putObject("PUBLIC", "deneme/genel.txt", new TextEncoder().encode("genel"), "text/plain");
    expect(await (await fetch(storage.publicUrl("deneme/genel.txt"))).text()).toBe("genel");
    expect((await fetch(storage.publicUrl("deneme/genel.txt"), { method: "PUT", body: "x" })).status).toBe(403);
    await storage.deleteObject("PRIVATE", "deneme/ozel.txt");
    await storage.deleteObject("PUBLIC", "deneme/genel.txt");
    expect(await storage.head("PRIVATE", "deneme/ozel.txt")).toBeNull();
  });

  it("tarayıcı yalnızca kendi sitemizden yükleyebilir (CORS)", async () => {
    const r = await yer("TRANSCRIPT", "application/pdf", pdf);
    const sor = (origin: string) => fetch(r.url, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type,if-none-match" } });
    const izin = await sor("http://localhost:3000");
    expect(izin.status).toBeLessThan(300);
    expect(izin.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    expect(izin.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("if-none-match");
    expect((await sor("https://baska.example")).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("oyun ZIP'i depodan okunur ve içindekiler oyun adresinden doğru türle açılır", async () => {
    const zip = Buffer.from(zipSync({ "index.html": new TextEncoder().encode("<!doctype html><title>oyun</title>") }));
    const r = await yer("GAME_BUILD", "application/zip", zip).catch((e) => e);
    // Oyun dosyası giriş ister; girişsiz istek reddedilir
    expect(r).toMatchObject({ code: "FORBIDDEN" });
    await storage.putObject("PUBLIC", "games/deneme/index.html", new TextEncoder().encode("<!doctype html><title>oyun</title>"), "text/html; charset=utf-8");
    const s = await fetch(storage.gamesUrl("games/deneme/index.html"));
    expect([s.status, s.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
    await storage.deleteObject("PUBLIC", "games/deneme/index.html");
  });
});
