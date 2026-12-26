/** Belgeler kodla uyuşuyor mu? Bağlantılar, dosya yolları, komutlar, API adresleri, ortam değişkenleri ve menü adları denetlenir. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({}));
vi.mock("@/modules/authz/policy", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

const kok = path.resolve(import.meta.dirname, "../.."), oku = (f: string) => readFileSync(path.join(kok, f), "utf8");
const belgeler = ["README.md", "CHANGELOG.md", ...readdirSync(path.join(kok, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];
/** GitHub'ın başlık bağlantısı: küçük harf, noktalama silinir, boşluk tire olur */
const capa = (b: string) => b.toLowerCase().replace(/[`*]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
const capalar = (f: string) => oku(f).replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => /^#{1,6} /.test(l)).map((l) => capa(l.replace(/^#+ /, "")));

describe("belgeler kodla uyumlu", () => {
  it("belgeler arası bağlantılar ve başlık çapaları var", () => {
    const kirik: string[] = [];
    for (const b of belgeler) for (const [, hedef] of oku(b).replace(/```[\s\S]*?```/g, "").matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|\.\.\/\.\.\/)/.test(hedef)) continue;
      const [dosya, c] = hedef.split("#"), f = dosya ? path.join(path.dirname(b), decodeURIComponent(dosya)) : b;
      if (!existsSync(path.join(kok, f))) kirik.push(`${b} → ${hedef}`);
      else if (c && !capalar(f).includes(decodeURIComponent(c))) kirik.push(`${b} → ${hedef} (başlık yok)`);
    }
    expect(kirik).toEqual([]);
  });

  it("anılan dosyalar ve npm komutları var", () => {
    const komutlar = Object.keys(JSON.parse(oku("package.json")).scripts), testler = readdirSync(path.join(kok, "tests"), { recursive: true, encoding: "utf8" }).map((f) => path.basename(f)), eksik: string[] = [];
    for (const b of belgeler) {
      const s = oku(b);
      for (const [, f] of s.matchAll(/`((?:src|public|scripts|prisma|tests|docs|docker|\.github)\/[\w()[\]./-]+)`/g)) if (!existsSync(path.join(kok, f))) eksik.push(`${b}: ${f}`);
      for (const [, f] of s.matchAll(/`([\w-]+\.(?:test|spec)\.ts)`/g)) if (!testler.includes(f)) eksik.push(`${b}: ${f}`);
      for (const [, k] of s.matchAll(/npm run ([\w:-]+)/g)) if (!komutlar.includes(k)) eksik.push(`${b}: npm run ${k}`);
    }
    expect(eksik).toEqual([]);
  });

  it("her API adresi api.md içinde, belgedeki her adres de kodda var", () => {
    const kod: string[] = [];
    for (const f of readdirSync(path.join(kok, "src/app"), { recursive: true, encoding: "utf8" })) if (f.endsWith("route.ts")) {
      const s = oku(`src/app/${f}`), yol = `/${path.dirname(f).replace(/\([^)]*\)\//g, "")}`;
      for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) if (new RegExp(`export (async function|const) ${m}\\b`).test(s)) kod.push(`${m} ${yol}`);
    }
    const belge = [...oku("docs/api.md").matchAll(/`((?:GET|POST|PUT|PATCH|DELETE) \/[^`]+)`/g)].map((m) => m[1]);
    expect([...new Set([...belge, "GET /api/cron"])].sort()).toEqual(kod.sort()); // cron'un GET'i metinde anlatılır
  });

  it("ortam değişkenlerinin hepsi kurulum.md'de ve .env.example'da", () => {
    const sema = [...oku("src/lib/env.ts").matchAll(/^ {2}([A-Z][A-Z0-9_]+): z\./gm)].map((m) => m[1]).filter((k) => k !== "NODE_ENV");
    expect(sema.length).toBeGreaterThan(15);
    for (const f of ["docs/kurulum.md", ".env.example"]) expect(sema.filter((k) => !new RegExp(`\\b${k}\\b`).test(oku(f))), f).toEqual([]);
  });

  it("kullanım kılavuzu organizatör menüsündeki her sayfayı anlatır", async () => {
    const { buildMenu } = await import("@/modules/panel/context"), s = oku("docs/kullanim.md");
    expect(buildMenu("x", ["ORGANIZER", "PARTICIPANT", "INSTRUCTOR", "JURY"]).map((m) => m.label).filter((l) => !s.includes(l))).toEqual([]);
  });

  it("hız sınırı tablosu koddaki sayılarla aynı", () => {
    const kod = (readdirSync(path.join(kok, "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.ts$/.test(f)).map((f) => oku(`src/${f}`)).join("\n")), s = oku("docs/tehdit-analizi.md");
    const satir = (ad: string) => s.split("\n").find((l) => l.startsWith(`| ${ad}`)) ?? "";
    for (const [ad, onek, metin] of [["Giriş", "login:acct:", "5 / 15 dk"], ["Giriş", "login:ip:", "30 / 15 dk"], ["Şifre sıfırlama", "reset:acct:", "3 / saat"], ["Şifre sıfırlama", "reset:ip:", "10 / saat"], ["Başvuru gönderme", "apply:email:", "3 / saat"], ["Başvuru gönderme", "apply:ip:", "300 / saat"], ["Dosya yükleme", "upload:user:", "120 / saat"], ["Dosya yükleme", "upload:anon:", "600 / saat"], ["QR yoklama", "checkin:user:", "20 / 10 dk"], ["QR yoklama", "checkin:ip:", "120 / 10 dk"], ["Halk oyu", "vote:u:", "5 / dk"], ["Halk oyu", "vote:ip:", "40 / saat"], ["Oyun teslimi", "submit:", "30 / saat"], ["Belge doğrulama", "cert-verify:", "40 / 10 dk"], ["Hızlı arama", "search:u:", "240 / dk"], ["Hızlı arama", "search:ip:", "600 / dk"]] as const) {
      const m = new RegExp(`enforce\\(\`${onek}[^\`]*\`, (\\d+), ([\\d* ]+)`).exec(kod), sn = m![2].split("*").reduce((a, x) => a * Number(x), 1);
      const [n, sure] = metin.split(" / "), beklenen = sure === "saat" ? 3600 : sure === "dk" ? 60 : parseInt(sure) * 60;
      expect([Number(m![1]), sn], onek).toEqual([Number(n), beklenen]);
      expect(satir(ad), ad).toContain(metin);
    }
  });
});
