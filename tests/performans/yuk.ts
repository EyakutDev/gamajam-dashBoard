/**
 * Yük testi: npm run build && npm run test:performans
 * "_e2e" veritabanını örnek veriyle kurar, bir etkinliğe 1.000 başvuru, sisteme 10.000 denetim kaydı ekler; gerçek derlemeyi
 * ayrı portta açar ve sayfaları aynı anda çok kullanıcıyla ister. Sonuç: .rapor/yuk.json. Sınırı aşan sayfa varsa hata kodu döner.
 */
import { execSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { performance } from "node:perf_hooks";
import { PrismaClient } from "@prisma/client";

const DB = process.env.E2E_DATABASE_URL ?? "postgresql://gamejam:gamejam@localhost:5432/gamejam_e2e";
if (!/_e2e(\?|$)/.test(DB)) throw new Error("E2E_DATABASE_URL adı _e2e ile bitmeli; test bu veritabanını boşaltır.");
const PORT = 3100;
Object.assign(process.env, { DATABASE_URL: DB, DIRECT_URL: DB, LOCAL_STORAGE_DIR: ".storage-e2e", APP_URL: `http://localhost:${PORT}`, GAMES_ORIGIN: `http://127.0.0.1:${PORT}`, S3_ENDPOINT: "", SMTP_HOST: "", RESEND_API_KEY: "", GITHUB_TOKEN: "" });

const BASVURU = 1000, DENETIM = 10_000;
/** Aynı anda açık istek ve sayfa başına toplam istek */
const ES = 20, ISTEK = 300;
/** Kabul sınırı: isteklerin %95'i bu sürede (ms) bitmeli, hiçbiri hata vermemeli */
const SINIR = 1000;

type Kisi = "ziyaretçi" | "organizatör" | "katılımcı" | "jüri";
type Olcum = { ad: string; yol: string; kisi: Kisi; istek: number; hata: number; p50: number; p95: number; p99: number; enUzun: number; saniyede: number; kb: number };

const agent = new http.Agent({ keepAlive: true, maxSockets: ES });
const iste = (yol: string, cerez?: string) =>
  new Promise<{ kod: number; ms: number; bayt: number }>((tamam) => {
    const t = performance.now();
    http.get({ host: "127.0.0.1", port: PORT, path: yol, agent, headers: { host: `localhost:${PORT}`, ...(cerez && { cookie: `__Host-gj_session=${cerez}` }) } }, (r) => {
      let bayt = 0;
      r.on("data", (d: Buffer) => (bayt += d.length));
      r.on("end", () => tamam({ kod: r.statusCode ?? 0, ms: performance.now() - t, bayt }));
      r.on("error", () => tamam({ kod: 0, ms: performance.now() - t, bayt }));
    }).on("error", () => tamam({ kod: 0, ms: performance.now() - t, bayt: 0 }));
  });

async function olc(ad: string, yol: string, kisi: Kisi, cerez?: string): Promise<Olcum> {
  const ilk = await iste(yol, cerez); // ilk istek modülleri yükler, ölçüme girmez
  if (ilk.kod !== 200) throw new Error(`${ad} (${yol}) ${ilk.kod} döndü`);
  const s: Awaited<ReturnType<typeof iste>>[] = [], bas = performance.now();
  let n = 0;
  await Promise.all(Array.from({ length: ES }, async () => { while (n++ < ISTEK) s.push(await iste(yol, cerez)); }));
  const sure = performance.now() - bas, ms = s.map((x) => x.ms).sort((a, b) => a - b);
  const y = (p: number) => Math.round(ms[Math.min(ms.length - 1, Math.ceil(ms.length * p) - 1)]);
  return { ad, yol, kisi, istek: s.length, hata: s.filter((x) => x.kod !== 200).length, p50: y(0.5), p95: y(0.95), p99: y(0.99), enUzun: y(1), saniyede: Math.round(s.length / (sure / 1000)), kb: Math.round(ilk.bayt / 1024) };
}

(async () => {
  execSync("npx tsx tests/e2e/veritabani.ts", { stdio: "ignore" });
  const db = new PrismaClient();
  const et = (w: object) => db.event.findFirstOrThrow({ where: w });
  const [basvuru, jam, juri, arsiv] = await Promise.all([et({ status: "PUBLISHED", phase: "APPLICATION" }), et({ status: "PUBLISHED", phase: "JAM" }), et({ status: "PUBLISHED", phase: "JUDGING" }), et({ status: "ARCHIVED" })]);
  const bolum = await db.department.findFirstOrThrow(), an = new Date();
  await db.application.createMany({
    data: Array.from({ length: BASVURU }, (_, i) => ({
      eventId: basvuru.id, email: `yuk${i}@example.com`, emailVerifiedAt: an, firstName: "Yük", lastName: `Testi ${i}`, studentNo: `99${String(i).padStart(8, "0")}`, phone: "5550000000",
      facultyId: bolum.facultyId, departmentId: bolum.id, classYear: 1 + (i % 4), gpa: 2 + (i % 200) / 100, category: i % 2 ? "DESIGNER" as const : "PROGRAMMER" as const, status: "SUBMITTED" as const, submittedAt: an, motivation: "Yük testi için üretilmiş sentetik başvuru.",
    })),
  });
  const org = await db.user.findUniqueOrThrow({ where: { email: "organizator@example.com" } });
  await db.auditLog.createMany({ data: Array.from({ length: DENETIM }, (_, i) => ({ actorId: org.id, eventId: basvuru.id, action: "application.review", entityType: "Application", entityId: `yuk${i}` })) });
  await db.$executeRawUnsafe("ANALYZE");

  const gir = async (rol: string) => {
    const token = randomBytes(32).toString("hex"), u = await db.user.findUniqueOrThrow({ where: { email: `${rol}@example.com` } });
    await db.session.create({ data: { id: createHash("sha256").update(token).digest("hex"), userId: u.id, expiresAt: new Date(Date.now() + 864e5) } });
    return token;
  };
  const [o, k, j] = [await gir("organizator"), await gir("katilimci"), await gir("juri")];
  const oyun = await db.game.findFirstOrThrow({ where: { isPublished: true } });
  const surum = await db.$queryRaw<{ server_version: string }[]>`SHOW server_version`;

  const srv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
  try {
    for (let i = 0; (await iste("/giris")).kod !== 200; i++) { if (i > 100) throw new Error("Sunucu açılmadı. Önce: npm run build"); await new Promise((r) => setTimeout(r, 200)); }
    const P = (id: string, y = "") => `/panel/e/${id}${y}`;
    const liste: [string, string, Kisi, string?][] = [
      ["Ana sayfa", "/", "ziyaretçi"],
      ["Etkinlik sayfası", `/etkinlik/${basvuru.slug}`, "ziyaretçi"],
      ["Başvuru formu", `/etkinlik/${basvuru.slug}/basvuru`, "ziyaretçi"],
      ["Oyun galerisi", "/oyunlar", "ziyaretçi"],
      ["Oyun sayfası", `/oyun/${oyun.slug}`, "ziyaretçi"],
      ["Arşiv sayfası", `/arsiv/${arsiv.slug}`, "ziyaretçi"],
      ["Katılımcı özeti", P(jam.id, "/katilimci"), "katılımcı", k],
      ["Takım çalışma alanı", P(jam.id, "/takim"), "katılımcı", k],
      ["Jüri paneli", P(juri.id, "/juri-paneli"), "jüri", j],
      ["Organizatör özeti", P(basvuru.id), "organizatör", o],
      ["Başvuru listesi", P(basvuru.id, "/basvurular"), "organizatör", o],
      ["Başvuru araması", P(basvuru.id, "/basvurular?q=Testi+99"), "organizatör", o],
      ["Başvuru raporu", P(basvuru.id, "/raporlar?r=basvuru"), "organizatör", o],
      ["Denetim kaydı", P(basvuru.id, "/denetim"), "organizatör", o],
    ];
    const olcumler: Olcum[] = [];
    for (const [ad, yol, kisi, c] of liste) {
      const r = await olc(ad, yol, kisi, c);
      olcumler.push(r);
      console.log(`${r.ad.padEnd(22)} p50 ${String(r.p50).padStart(4)} ms   p95 ${String(r.p95).padStart(4)} ms   ${String(r.saniyede).padStart(4)}/sn   ${r.kb} KB${r.hata ? `   ${r.hata} HATA` : ""}`);
    }
    // Tek seferlik ağır iş: 1.000+ satırlık Excel
    const t = await iste(`/api/export/applications?eventId=${basvuru.id}`, o);
    if (t.kod !== 200) throw new Error(`Excel ${t.kod} döndü`);
    console.log(`Excel (${BASVURU}+ başvuru) ${Math.round(t.ms)} ms`);
    mkdirSync(".rapor", { recursive: true });
    writeFileSync(".rapor/yuk.json", JSON.stringify({ es: ES, istek: ISTEK, sinir: SINIR, basvuru: BASVURU, denetim: DENETIM, postgres: surum[0].server_version.split(" ")[0], excelMs: Math.round(t.ms), olcumler }, null, 1));
    const kotu = olcumler.filter((x) => x.hata || x.p95 > SINIR);
    if (kotu.length) { console.error(`Sınırı aşan: ${kotu.map((x) => x.ad).join(", ")}`); process.exitCode = 1; }
  } finally { srv.kill(); agent.destroy(); await db.$disconnect(); }
})().catch((e) => { console.error(e); process.exit(1); });
