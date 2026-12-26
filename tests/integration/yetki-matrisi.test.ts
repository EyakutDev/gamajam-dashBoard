/**
 * Yetki matrisi ölçülür, elle yazılmaz: sitedeki HER sunucu işlemi ve veri indirme adresi HER kimlikle gerçekten çağrılır.
 * Uygulama veritabanına salt okunur bağlanır; yetkisi olan çağrı yazma anında durur, hiçbir kayıt değişmez.
 * Sonuç docs/yetki-matrisi.md ile karşılaştırılır. Yetki değiştiyse belge şu komutla yenilenir: npm run docs:uret
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ISLEMLER, KISILER, argumanlar, cagir, kur, type Kisi, type Kurulum } from "./yetki-ortak";
import { BASLIK, ETIKET, HERKESE_ACIK, UCLAR } from "./yetki-etiketleri";

const h = vi.hoisted(() => {
  const url = process.env.DATABASE_URL ?? "";
  process.env.DATABASE_URL = `${url}${url.includes("?") ? "&" : "?"}options=-c%20default_transaction_read_only%3Don`;
  for (const k of ["RESEND_API_KEY", "SMTP_HOST", "S3_ENDPOINT", "GITHUB_TOKEN"]) delete process.env[k];
  return { url, jar: new Map<string, string>() };
});
vi.mock("next/headers", async () => (await import("./yetki-taklit")).basliklar(h.jar));
vi.mock("next/cache", async () => (await import("./yetki-taklit")).onbellek);
vi.mock("@/lib/rate-limit", async () => (await import("./yetki-taklit")).hizSiniri);
vi.mock("@/lib/action", async (asil) => (await import("./yetki-taklit")).eylem(await asil()));

const kisiler = Object.keys(KISILER) as Kisi[];
const giris = (k: Kurulum, kisi: Kisi) => { h.jar.clear(); if (kisi !== "anonim") h.jar.set("gj_session", k.oturum[kisi]!); };
const tablo = (ilk: string, satirlar: [string, boolean[]][]) =>
  [`| ${ilk} | ${Object.values(KISILER).join(" | ")} |`, `|---|${kisiler.map(() => ":-:").join("|")}|`, ...satirlar.map(([ad, izin]) => `| ${ad} | ${izin.map((x) => (x ? "✓" : "–")).join(" | ")} |`)].join("\n");

/** Panel sayfalarının istediği rol, sayfanın kendi kodundan okunur. */
function sayfalar(): [string, boolean[]][] {
  const kok = path.resolve(import.meta.dirname, "../../src/app/panel/e/[eventId]");
  const ROL: Partial<Record<Kisi, string>> = { katilimci: "PARTICIPANT", takim: "PARTICIPANT", juri: "JURY", asistan: "ASSISTANT", egitmen: "INSTRUCTOR", org: "ORGANIZER", admin: "ORGANIZER" };
  return (readdirSync(kok, { recursive: true }) as string[]).filter((f) => f.endsWith("page.tsx")).sort().map((f) => {
    const kod = readFileSync(path.join(kok, f), "utf8"), yol = f.replace(/\/?page\.tsx$/, "");
    const m = /requirePanelRole\(eventId((?:, "\w+")+)\)/.exec(kod);
    const roller = m ? [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]) : /requireTraining\(trainingId, "teach"\)/.test(kod) ? ["ORGANIZER", "INSTRUCTOR", "ASSISTANT"] : /resolveTeamId/.test(kod) ? ["ORGANIZER", "PARTICIPANT"] : /getTrainingDetail\(/.test(kod) ? ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "PARTICIPANT"] : /getPanelEvent\(/.test(kod) ? ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY", "PARTICIPANT"] : null;
    if (!roller) throw new Error(`${f}: sayfa rol denetimi yapmıyor`);
    return [`\`/${yol.replaceAll("[", "{").replaceAll("]", "}")}\``, kisiler.map((k) => roller.includes(ROL[k] ?? "-"))];
  });
}

describe.skipIf(!/_test(\?|$)/.test(h.url))("yetki matrisi", () => {
  let db: PrismaClient, k: Kurulum;
  const izin = new Map<string, boolean[]>();
  beforeAll(async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("ağ kapalı"); });
    for (const m of ["error", "warn"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
    db = new PrismaClient({ datasourceUrl: h.url });
    k = await kur(db, `ym${Date.now().toString(36)}`);
    for (const i of ISLEMLER) {
      const m = await import(`../../src/modules/${i.modul}/actions.ts`), s: boolean[] = [];
      for (const kisi of kisiler) {
        giris(k, kisi);
        if (kisi !== "anonim") await db.fileObject.update({ where: { id: k.ids.ekranId }, data: { ownerId: k.u[kisi] } }); // herkes kendi yüklediği görseli dener
        s.push(!(await cagir(m[i.ad], argumanlar(i, k))).red);
      }
      izin.set(i.anahtar, s);
    }
  }, 90_000);
  afterAll(async () => { await k?.temizle(); await db?.$disconnect(); });

  it("her sunucu işleminin açıklaması vardır; silinen işlemin açıklaması da silinir", () => {
    expect(Object.keys(ETIKET).sort()).toEqual(ISLEMLER.map((i) => i.anahtar).sort());
  });

  it("girişsiz ziyaretçi yalnızca herkese açık listedeki işlemleri çağırabilir", () => {
    expect([...izin].filter(([, s]) => s[kisiler.indexOf("anonim")]).map(([a]) => a).sort()).toEqual([...HERKESE_ACIK.girissiz].sort());
  });

  it("etkinlikte görevi olmayan hesap ve başka etkinliğin organizatörü yalnızca kişisel işlemleri çağırabilir", () => {
    const beklenen = [...HERKESE_ACIK.girissiz, ...HERKESE_ACIK.girisli].sort();
    for (const kisi of ["uye", "disOrg"] as const) expect([...izin].filter(([, s]) => s[kisiler.indexOf(kisi)]).map(([a]) => a).sort(), kisi).toEqual(beklenen);
  });

  it("yönetici, atanmadığı etkinlikte jüri ya da katılımcı yerine geçemez", () => {
    for (const a of ["jam.saveEvaluationAction", "jam.saveCreativeAction", "camp.checkInAction", "camp.feedbackAction"]) expect(izin.get(a)![kisiler.indexOf("admin")], a).toBe(false);
  });

  it("docs/yetki-matrisi.md ölçülen matrisle aynıdır", async () => {
    const uclar: [string, boolean[]][] = [];
    for (const u of UCLAR) {
      const s: boolean[] = [];
      for (const kisi of kisiler) {
        giris(k, kisi);
        const [yol, params] = u.istek(k), ac = new AbortController();
        const r = (await ((await u.yukle()).GET as (...a: unknown[]) => Promise<Response>)(new NextRequest(`http://localhost:3000${yol}`, { signal: ac.signal }), { params: Promise.resolve(params) }));
        ac.abort();
        s.push(![401, 403, 404].includes(r.status));
      }
      uclar.push([u.ad, s]);
    }
    const bolumler = Object.entries(BASLIK).map(([m, baslik]) => `### ${baslik}\n\n${tablo("İşlem", ISLEMLER.filter((i) => i.modul === m).map((i) => [ETIKET[i.anahtar], izin.get(i.anahtar)!]))}`);
    const md = `${readFileSync(path.resolve(import.meta.dirname, "yetki-matrisi.giris.md"), "utf8").trim()}

## Sunucu işlemleri (${ISLEMLER.length})

${bolumler.join("\n\n")}

## Veri indirme adresleri

${tablo("Adres", uclar)}

## Panel sayfaları

Yollar \`/panel/e/{eventId}\` altındadır. Yetkisi olmayan kişiye 404 döner; sayfanın varlığı da belli olmaz.

${tablo("Sayfa", sayfalar())}
`;
    await expect(md).toMatchFileSnapshot("../../docs/yetki-matrisi.md");
  }, 60_000);
});
