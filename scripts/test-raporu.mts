/**
 * Bütün testleri çalıştırır ve docs/test-raporu.md dosyasını sonuçlardan yazar: npm run test:rapor
 * Gerekenler: docker compose up -d --wait (PostgreSQL ve S3 deposu). Tarayıcı yolu gerekiyorsa PW_CHROMIUM.
 * --yaz: testleri yeniden çalıştırmaz, .rapor klasöründeki son sonuçlardan raporu yazar.
 */
import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://gamejam:gamejam@localhost:5432/gamejam_test";
if (!/_test(\?|$)/.test(TEST_DB)) throw new Error("TEST_DATABASE_URL adı _test ile bitmeli.");
const kosul = (komut: string, env: Record<string, string> = {}) => {
  console.log(`\n▶ ${komut}`);
  try { execSync(komut, { stdio: "inherit", env: { ...process.env, ...env } }); return true; } catch { return false; }
};
const birlikte = (komut: string, env: Record<string, string> = {}) => new Promise<boolean>((bitti) => spawn(komut, { shell: true, stdio: "inherit", env: { ...process.env, ...env } }).on("close", (k) => bitti(k === 0)));
const cikti = (komut: string) => { try { return execSync(komut, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch (e) { return String((e as { stdout?: Buffer }).stdout ?? "").trim(); } };

if (!process.argv.includes("--yaz")) {
  rmSync(".rapor", { recursive: true, force: true });
  mkdirSync(".rapor", { recursive: true });
  const t = { DATABASE_URL: TEST_DB, DIRECT_URL: TEST_DB, S3_TEST_ENDPOINT: process.env.S3_TEST_ENDPOINT ?? "http://localhost:9000" };
  if (!kosul("npx prisma migrate deploy", t)) throw new Error("Test veritabanı kurulamadı.");
  if (!kosul("npx prisma generate")) throw new Error("Prisma istemcisi üretilemedi.");
  // Birbirine bağlı olmayan denetimler aynı anda; tarayıcı ve yük testi, ölçüm bozulmasın diye sonra ve tek başına.
  // Derleme, tip denetiminin okuduğu .next/types klasörünü yazdığı için onu bekler.
  const [[tsc, derleme], lint] = await Promise.all([
    birlikte("npx tsc --noEmit").then(async (ok) => [ok, await birlikte("npx next build")]),
    birlikte("npx eslint src tests scripts prisma --max-warnings 0"),
    birlikte("npx vitest run --reporter=default --reporter=json --outputFile.json=.rapor/vitest.json", t),
  ]);
  writeFileSync(".rapor/durum.json", JSON.stringify({ tsc, lint, tarih: new Date().toISOString() }));
  if (!derleme) throw new Error("Derleme başarısız.");
  kosul("npx playwright test --trace off --reporter=list,json", { PLAYWRIGHT_JSON_OUTPUT_FILE: ".rapor/playwright.json" });
  kosul("npx tsx tests/performans/yuk.ts");
  writeFileSync(".rapor/audit.json", cikti("npm audit --json"));
}

/* ── Sonuçlar ── */
type T = { ad: string; dosya: string; gecti: boolean; atlandi: boolean; ms: number; tur: "Birim" | "Entegrasyon" | "Tarayıcı" };
const json = (f: string) => { if (!existsSync(`.rapor/${f}`)) throw new Error(`.rapor/${f} yok; --yaz olmadan çalıştırın.`); return JSON.parse(readFileSync(`.rapor/${f}`, "utf8")); };
const kok = process.cwd(), durum = json("durum.json"), yuk = json("yuk.json"), es = json("eszaman.json"), denetim = json("audit.json");

type VT = { testResults: { name: string; assertionResults: { title: string; status: string; duration?: number }[] }[] };
const testler: T[] = (json("vitest.json") as VT).testResults.flatMap((f) => f.assertionResults.map((a) => ({
  ad: a.title, dosya: path.relative(kok, f.name), gecti: a.status === "passed", atlandi: a.status === "skipped" || a.status === "pending", ms: a.duration ?? 0,
  tur: f.name.includes("/unit/") ? "Birim" as const : "Entegrasyon" as const,
})));
type S = { title: string; file: string; suites?: S[]; specs?: { title: string; file: string; ok: boolean; tests: { status: string; results: { duration: number }[] }[] }[] };
const gez = (s: S): T[] => [...(s.specs ?? []).map((x) => ({ ad: x.title, dosya: `tests/e2e/${x.file}`, gecti: x.ok, atlandi: x.tests.every((t) => t.status === "skipped"), ms: x.tests.at(-1)?.results.at(-1)?.duration ?? 0, tur: "Tarayıcı" as const })), ...(s.suites ?? []).flatMap(gez)];
testler.push(...(json("playwright.json").suites as S[]).flatMap(gez));

const isaret = (t: Pick<T, "gecti" | "atlandi">) => (t.atlandi ? "Atlandı" : t.gecti ? "Geçti" : "**KALDI**");
const sn = (ms: number) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`);
const say = (l: T[]) => `${l.filter((x) => x.gecti && !x.atlandi).length}/${l.length}`;
const link = (d: string) => `[${path.basename(d)}](../${d})`;
const kacis = (s: string) => s.replaceAll("|", "\\|");
const tablo = (bas: string[], satir: (string | number)[][]) => `| ${bas.join(" | ")} |\n|${bas.map(() => "---").join("|")}|\n${satir.map((s) => `| ${s.map((x) => kacis(String(x))).join(" | ")} |`).join("\n")}`;

const KT = [
  "Mükerrer başvuru engellenir", "Son kontenjan için eş zamanlı iki kabul kotayı aşmaz", "Önceki ret tanınır", "E-posta hatasında kabul korunur ve yeniden gönderilir", "Geçici kimlik bilgisi yeniden kullanılamaz", "Başkasının transkriptine erişilemez",
  "Yetkisiz etkinliğe erişilemez", "Süresi dolmuş QR reddedilir", "Mükerrer yoklama reddedilir", "Yetersiz tasarımcıda tutarsız takım üretilmez", "Yarışma teması erken okunamaz", "Ayrılan üyenin yetkileri güncellenir",
  "Süre sonrası teslim engellenir", "Başka jürinin puanı değiştirilemez", "Hatalı ağırlıklar reddedilir", "Onaylı hakediş korunur", "Süre düzeltmesi denetlenir", "Başkasının ücreti okunamaz",
  "Zararlı ya da izinsiz dosya reddedilir", "Yeni görsel tema eskiyi etkilemez", "GitHub kesintisinde sistem çalışır", "İptal edilen belge geçersizdir", "HTML5 oyun izoledir", "Eş zamanlı oylar tutarlı kalır",
];
const kt = KT.map((ad, i) => {
  const no = String(i + 1).padStart(2, "0"), l = testler.filter((t) => t.ad.includes(`KT-${no}`));
  return { no, ad, l, gecti: l.length > 0 && l.every((x) => x.gecti && !x.atlandi) };
});
const dosyalar = [...new Set(testler.map((t) => t.dosya))].map((d) => ({ d, l: testler.filter((t) => t.dosya === d) }));
const tur = (t: T["tur"]) => testler.filter((x) => x.tur === t);
const zafiyet = denetim.metadata?.vulnerabilities ?? {};
const kalan = testler.filter((t) => !t.gecti && !t.atlandi), atlanan = testler.filter((t) => t.atlandi);
const yavas = yuk.olcumler.filter((x: { hata: number; p95: number }) => x.hata || x.p95 > yuk.sinir);
const basarili = !kalan.length && !atlanan.length && kt.every((k) => k.gecti) && durum.tsc && durum.lint && !zafiyet.total && !yavas.length;
const tarih = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" }).format(new Date(durum.tarih));

const md = `# Test raporu

> Bu dosya elle yazılmaz: \`npm run test:rapor\` bütün testleri çalıştırır ve sonuçları buraya yazar.
> Son çalıştırma: ${tarih}, commit \`${cikti("git rev-parse --short HEAD")}\`.

## Özet

**${basarili ? "Bütün testler geçti." : `Dikkat: ${kalan.length} test kaldı, ${atlanan.length} test atlandı.`}**

${tablo(["Denetim", "Sonuç"], [
  ["Kritik kabul testleri (şartname 26)", `${kt.filter((k) => k.gecti).length}/24`],
  ["Birim testleri", say(tur("Birim"))],
  ["Entegrasyon testleri (gerçek PostgreSQL)", say(tur("Entegrasyon"))],
  ["Tarayıcı testleri (gerçek derleme, Chromium)", say(tur("Tarayıcı"))],
  [`Yük testi: ${yuk.olcumler.length} sayfa, aynı anda ${yuk.es} istek, sınır %95 için ${yuk.sinir} ms`, yavas.length ? `${yavas.length} sayfa sınırı aştı` : "Hepsi sınırın altında, hatalı istek yok"],
  ["TypeScript ve ESLint", durum.tsc && durum.lint ? "Hatasız" : "**HATALI**"],
  ["Bağımlılık taraması (npm audit)", zafiyet.total === undefined ? "Çalıştırılamadı" : zafiyet.total ? `**${zafiyet.total} açık**` : `Bilinen açık yok (${denetim.metadata.dependencies.total} paket)`],
])}

## Nasıl tekrarlanır?

\`\`\`bash
docker compose up -d --wait        # PostgreSQL, S3 deposu ve test veritabanları
npm ci && npx playwright install chromium
npm run test:rapor
\`\`\`

Testler yalnızca adı \`_test\` ya da \`_e2e\` ile biten veritabanlarında çalışır; başka bir veritabanına yanlışlıkla dokunamaz.
Yük testi dışındaki testler her gönderimde GitHub Actions üzerinde de koşar; tarayıcı testleri orada iki kez çalışır:
dosyalar diskteyken ve üretimdeki gibi S3 deposundayken (\`.github/workflows/ci.yml\`).

**Ortam:** Node ${process.version}, PostgreSQL ${yuk.postgres}, ${os.cpus().length} çekirdek, ${Math.round(os.totalmem() / 2 ** 30)} GB bellek, ${os.type()}.

## Kritik kabul testleri

${tablo(["No", "Beklenen davranış", "Sonuç", "Testler"], kt.map((k) => [`KT-${k.no}`, k.ad, k.gecti ? "Geçti" : "**KALDI**", [...new Set(k.l.map((t) => link(t.dosya)))].join(", ") || "yok"]))}

Testlerin tam adları aşağıdaki dosya listesindedir. Bir KT hem servis düzeyinde hem tarayıcıda sınanıyorsa ikisi de geçmelidir.

## Eşzamanlılık

Aynı anda başlatılan istekler. Ölçülen süre bir kişinin bütün işinin süresidir (dosya yükleme, dosya denetimi, kayıt).

${tablo(["Senaryo", "Aynı anda", "Kabul edilen", "Ortanca", "%95'i", "Hepsinin bitişi"], es.map((x: { ad: string; ayniAnda: number; basarili: number; p50: number; p95: number; toplam: number }) => [x.ad, x.ayniAnda, x.basarili, sn(x.p50), sn(x.p95), sn(x.toplam)]))}

"Aynı kişiden 20 başvuru" satırında 1, "Kabul" satırında kontenjan kadar (15) istek kabul edilmesi **beklenen** sonuçtur.
Diğer satırlarda hiçbir istek kaybolmamalıdır. Kaynak: ${link("tests/integration/eszaman.test.ts")}.

## Performans

Gerçek derleme (\`next start\`, tek süreç), örnek veri + ${yuk.basvuru.toLocaleString("tr-TR")} başvuru + ${yuk.denetim.toLocaleString("tr-TR")} denetim kaydı.
Her sayfa ${yuk.istek} kez, aynı anda ${yuk.es} istekle istendi. Yük üreten program, sunucu ve veritabanı aynı makinede çalıştı; ağ gecikmesi dahil değildir.

${tablo(["Sayfa", "Kim", "Ortanca", "%95'i", "%99'u", "Saniyede istek", "Boyut", "Hata"], yuk.olcumler.map((x: { ad: string; kisi: string; p50: number; p95: number; p99: number; saniyede: number; kb: number; hata: number }) => [x.ad, x.kisi, `${x.p50} ms`, `${x.p95} ms`, `${x.p99} ms`, x.saniyede, `${x.kb} KB`, x.hata]))}

${yuk.basvuru.toLocaleString("tr-TR")}+ başvurunun Excel dosyası ${sn(yuk.excelMs)} içinde hazırlandı. Boyutlar sıkıştırılmamış HTML'dir.

${readFileSync("scripts/test-raporu.bulgular.md", "utf8").trim()}

## Bütün testler

${dosyalar.map(({ d, l }) => `<details><summary>${path.basename(d)} (${l[0].tur}): ${say(l)}</summary>\n\n${tablo(["Test", "Sonuç", "Süre"], l.map((t) => [t.ad, isaret(t), sn(t.ms)]))}\n\n</details>`).join("\n")}
`;
writeFileSync("docs/test-raporu.md", md);
console.log(`\ndocs/test-raporu.md yazıldı. ${basarili ? "Bütün testler geçti." : `Kalan: ${kalan.map((t) => t.ad).join("; ") || "-"}`}`);
process.exitCode = basarili ? 0 : 1;
