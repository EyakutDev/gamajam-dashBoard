/**
 * Eşzamanlı başvuru, kabul ve teslim: çok kişi aynı anda gerçek yolu izler (dosya yükleme, dosya denetimi, form, kayıt).
 * Her istek kendi oturumuyla çalışır; başvuruların hepsi kampüs ağı gibi TEK IP'den gelir. Süreler .rapor/eszaman.json'a yazılır.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { zipSync } from "fflate";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  for (const k of ["RESEND_API_KEY", "SMTP_HOST", "S3_ENDPOINT", "GITHUB_TOKEN"]) delete process.env[k];
  return { istek: undefined as unknown as { getStore(): Map<string, string> | undefined }, ip: `10.${Math.floor(Math.random() * 250)}.${Date.now() % 250}.9` };
});
const istek = new AsyncLocalStorage<Map<string, string>>();
h.istek = istek;
vi.mock("next/headers", () => {
  const jar = () => h.istek.getStore() ?? new Map<string, string>();
  return {
    cookies: async () => { const j = jar(); return { get: (k: string) => (j.has(k) ? { name: k, value: j.get(k) } : undefined), set: (k: string, v: string) => void j.set(k, v), delete: (k: string) => void j.delete(k) }; },
    headers: async () => new Headers({ "x-forwarded-for": h.ip, "user-agent": "vitest" }),
  };
});

const ADAY = 100, KOTA = 15, TAKIM = 30, AYNI = 8;

describe.skipIf(!/_test(\?|$)/.test(process.env.DATABASE_URL ?? ""))("eşzamanlı kullanım", () => {
  let db: typeof import("@/lib/db")["db"];
  let session: typeof import("@/modules/auth/session"), files: typeof import("@/modules/files/service"), local: typeof import("@/app/api/files/local/route");
  let pub: typeof import("@/modules/applications/public"), sel: typeof import("@/modules/applications/selection"), games: typeof import("@/modules/jam/games");
  const tag = `es${Date.now().toString(36)}`, base = String(Date.now()).slice(-7), DOMAIN = "ogr.balikesir.edu.tr", gun = 864e5;
  const sonuc: { ad: string; ayniAnda: number; basarili: number; p50: number; p95: number; toplam: number }[] = [];
  let fac = "", dep = "", eventId = "";

  /** Kişi adına bir istek zinciri çalıştırır; oturum başka isteklerle karışmaz. */
  const adina = <T>(userId: string | null, is: () => Promise<T>) => istek.run(new Map(), async () => { if (userId) await session.createSession(userId); return is(); });
  const yukle = async (purpose: "TRANSCRIPT" | "GAME_BUILD", name: string, contentType: string, body: Uint8Array) => {
    const r = await files.requestUpload({ purpose, name, contentType, size: body.byteLength });
    const res = await local.PUT(new NextRequest(`http://localhost:3000${r.url}`, { method: "PUT", body: Buffer.from(body) }));
    if (res.status !== 200) throw new Error(`yükleme ${res.status}`);
    await files.finalizeUpload(r.fileId);
    return r.fileId;
  };
  async function aynıAnda<T>(ad: string, isler: (() => Promise<T>)[]) {
    const sure: number[] = [], bas = performance.now();
    const r = await Promise.allSettled(isler.map(async (f) => { const t = performance.now(); try { return await f(); } finally { sure.push(performance.now() - t); } }));
    const toplam = performance.now() - bas, y = (p: number) => Math.round(sure.sort((a, b) => a - b)[Math.ceil(sure.length * p) - 1]);
    const tamam = r.flatMap((x) => (x.status === "fulfilled" ? [x.value] : [])), red = r.flatMap((x) => (x.status === "rejected" ? [x.reason as Error & { code?: string }] : []));
    sonuc.push({ ad, ayniAnda: isler.length, basarili: tamam.length, p50: y(0.5), p95: y(0.95), toplam: Math.round(toplam) });
    return { tamam, red };
  }
  const kisi = (ad: string) => db.user.create({ data: { email: `${ad}.${tag}@${DOMAIN}`, firstName: ad, lastName: "Test", emailVerifiedAt: new Date() } });
  const no = (i: number) => `${base}${String(i).padStart(3, "0")}`;
  const form = (o: object) => ({ firstName: "Yeni", lastName: "Aday", phone: "0555 000 00 00", facultyId: fac, departmentId: dep, classYear: "2", gpa: "3,20", category: "PROGRAMMER", motivation: "Oyun yapmayı bir ekiple öğrenmek istiyorum.", experience: "Küçük denemeler", technologies: "C#", kvkk: "on", extra: {}, ...o });
  let pdf: Uint8Array;

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    [session, files, local, pub, sel, games] = await Promise.all([import("@/modules/auth/session"), import("@/modules/files/service"), import("@/app/api/files/local/route"), import("@/modules/applications/public"), import("@/modules/applications/selection"), import("@/modules/jam/games")]);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const d = await PDFDocument.create(); d.addPage(); pdf = await d.save();
    fac = (await db.faculty.create({ data: { name: `Fak ${tag}` } })).id;
    dep = (await db.department.create({ data: { facultyId: fac, name: "Bilgisayar" } })).id;
    const an = Date.now();
    eventId = (await db.event.create({ data: { slug: tag, name: "Eşzamanlı", year: 2099, description: "test", status: "PUBLISHED", phase: "APPLICATION", applicationStart: new Date(an - gun), applicationEnd: new Date(an + gun), jamStart: new Date(an - gun), jamEnd: new Date(an + gun), quotaProgrammer: KOTA, quotaDesigner: 0 } })).id;
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { slug: tag } });
    await db.user.deleteMany({ where: { OR: [{ email: { endsWith: `.${tag}@${DOMAIN}` } }, { email: { startsWith: base } }] } });
    await db.faculty.deleteMany({ where: { id: fac } });
    await db.$disconnect();
    mkdirSync(".rapor", { recursive: true });
    writeFileSync(".rapor/eszaman.json", JSON.stringify(sonuc, null, 1));
  });

  it(`${ADAY} aday aynı anda, aynı ağdan başvurur; hepsi kaydedilir`, async () => {
    const r = await aynıAnda("Başvuru (transkript yükleme + form)", Array.from({ length: ADAY }, (_, i) => () => adina(null, async () =>
      pub.submitApplication(tag, form({ email: `${no(i)}@${DOMAIN}`, studentNo: no(i), transcriptFileId: await yukle("TRANSCRIPT", "t.pdf", "application/pdf", pdf) })))));
    expect(r.red.map((e) => e.message)).toEqual([]);
    const kayit = await db.application.findMany({ where: { eventId }, select: { studentNo: true, transcriptFileId: true } });
    expect(new Set(kayit.map((a) => a.studentNo)).size).toBe(ADAY);
    expect(new Set(kayit.map((a) => a.transcriptFileId)).size).toBe(ADAY); // hiçbir transkript başkasının başvurusuna bağlanmadı
  }, 60_000);

  it("aynı öğrenci numarasıyla 20 istek aynı anda gelirse yalnızca biri kaydedilir", async () => {
    const r = await aynıAnda("Aynı kişiden 20 başvuru", Array.from({ length: 20 }, (_, i) => () => adina(null, async () =>
      pub.submitApplication(tag, form({ email: `${no(500 + i)}@${DOMAIN}`, studentNo: no(900), transcriptFileId: await yukle("TRANSCRIPT", "t.pdf", "application/pdf", pdf) })))));
    expect(r.tamam).toHaveLength(1);
    expect(new Set(r.red.map((e) => e.code))).toEqual(new Set(["CONFLICT"]));
  }, 60_000);

  it(`40 kabul aynı anda verilirse kontenjan (${KOTA}) aşılmaz`, async () => {
    const org = await kisi("org");
    await db.eventRoleAssignment.create({ data: { eventId, userId: org.id, role: "ORGANIZER" } });
    await db.application.updateMany({ where: { eventId }, data: { status: "SUBMITTED", emailVerifiedAt: new Date(), submittedAt: new Date() } });
    const adaylar = await db.application.findMany({ where: { eventId }, take: 40, select: { id: true } });
    const r = await aynıAnda("Kabul (hesap açma + davet)", adaylar.map((a) => () => adina(org.id, () => sel.acceptApplication(eventId, a.id))));
    expect(r.tamam).toHaveLength(KOTA);
    expect(r.red.every((e) => /kontenjanı dolu/.test(e.message))).toBe(true);
    expect(await db.application.count({ where: { eventId, status: "ACCEPTED" } })).toBe(KOTA);
  }, 60_000);

  it(`son dakikada ${TAKIM} takım aynı anda oyun teslim eder; hepsinin sürümü kaydedilir ve oynanır`, async () => {
    const zip = zipSync({ "index.html": new TextEncoder().encode("<!doctype html><title>oyun</title><canvas></canvas>"), "oyun.js": new TextEncoder().encode("// oyun\n".repeat(20_000)) });
    const takimlar = await Promise.all(Array.from({ length: TAKIM }, async (_, i) => {
      const u = await kisi(`uye${i}`), t = await db.team.create({ data: { eventId, name: `Takım ${i}`, slug: `t${i}`, members: { create: { eventId, userId: u.id, category: "PROGRAMMER" } } } });
      await db.eventRoleAssignment.create({ data: { eventId, userId: u.id, role: "PARTICIPANT" } });
      return { teamId: t.id, userId: u.id };
    }));
    const teslim = (x: (typeof takimlar)[number]) => () => adina(x.userId, async () => games.submitVersion(x.teamId, { html5: true, fileId: await yukle("GAME_BUILD", "oyun.zip", "application/zip", zip) }));
    const r = await aynıAnda("Oyun teslimi (ZIP yükleme + tarayıcıda oynatma hazırlığı)", takimlar.map(teslim));
    expect(r.red.map((e) => e.message)).toEqual([]);
    const surum = await db.gameSubmission.findMany({ where: { game: { eventId } }, select: { version: true, html5Prefix: true, game: { select: { teamId: true } } } });
    expect(surum).toHaveLength(TAKIM);
    expect(surum.every((s) => s.version === 1 && s.html5Prefix)).toBe(true);

    // Aynı takımın üyeleri aynı anda yükler: numaralar çakışmaz, atlanmaz, hiçbir yükleme kaybolmaz
    const tek = await aynıAnda(`Aynı takımdan ${AYNI} teslim`, Array.from({ length: AYNI }, () => teslim(takimlar[0])));
    expect(tek.red.map((e) => e.message)).toEqual([]);
    const hepsi = await db.gameSubmission.findMany({ where: { game: { teamId: takimlar[0].teamId } }, orderBy: { version: "asc" }, select: { version: true } });
    expect(hepsi.map((s) => s.version)).toEqual(Array.from({ length: AYNI + 1 }, (_, i) => i + 1));
  }, 90_000);
});
