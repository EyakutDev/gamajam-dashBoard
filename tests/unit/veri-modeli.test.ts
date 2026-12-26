/** docs/veri-modeli.md dosyasını prisma/schema.prisma'dan üretir. Şema değişip belge yenilenmezse test düşer: npm run docs:uret */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const kok = path.resolve(import.meta.dirname, "../..");
type Alan = { ad: string; tip: string; liste: boolean; bos: boolean; nitelik: string };
type Model = { ad: string; bolum: string; aciklama: string; alanlar: Alan[]; benzersiz: string[]; dizin: string[] };

function oku(sema: string) {
  const modeller: Model[] = [], enumlar = new Set<string>();
  let bolum = "", aciklama: string[] = [], m: Model | null = null, icerde = false;
  for (const satir of sema.split("\n")) {
    const s = satir.trim(), b = /^\/\/ ─+ (.+?) ─+$/.exec(s);
    if (b) { bolum = b[1]; aciklama = []; continue; }
    if (s.startsWith("///")) { if (!icerde) aciklama.push(s.slice(3).trim()); continue; }
    const bas = /^(model|enum) (\w+) \{/.exec(s);
    if (bas) {
      icerde = true;
      if (bas[1] === "enum") enumlar.add(bas[2]);
      else modeller.push((m = { ad: bas[2], bolum, aciklama: aciklama.join(" "), alanlar: [], benzersiz: [], dizin: [] }));
      aciklama = [];
      continue;
    }
    if (s === "}") { icerde = false; m = null; continue; }
    if (!m || !s || s.startsWith("//")) continue;
    const blok = /^@@(unique|index)\(\[([^\]]+)\]/.exec(s);
    if (blok) { (blok[1] === "unique" ? m.benzersiz : m.dizin).push(blok[2]); continue; }
    const f = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(s);
    if (!f) continue;
    m.alanlar.push({ ad: f[1], tip: f[2], liste: !!f[3], bos: !!f[4], nitelik: f[5].replace(/\s*\/\/.*$/, "") });
    if (/@unique/.test(f[5])) m.benzersiz.push(f[1]);
  }
  return { modeller, enumlar };
}

const { modeller, enumlar } = oku(readFileSync(path.join(kok, "prisma/schema.prisma"), "utf8"));
const adlar = new Set(modeller.map((m) => m.ad));
type Bag = { ust: string; alt: string; alan: string; bos: boolean; tek: boolean };
/** Yabancı anahtarı taşıyan taraf "alt"tır. */
const baglar: Bag[] = modeller.flatMap((m) => m.alanlar.flatMap((a) => {
  const fk = /@relation\([^)]*fields: \[(\w+)\]/.exec(a.nitelik)?.[1];
  return fk && adlar.has(a.tip) ? [{ ust: a.tip, alt: m.ad, alan: fk, bos: a.bos, tek: m.benzersiz.includes(fk) }] : [];
}));
const cizgi = (b: Bag) => `  ${b.ust} ${b.bos ? "|o" : "||"}--${b.tek ? "o|" : "o{"} ${b.alt} : ${b.alan}`;
const TIP: Record<string, string> = { String: "text", Int: "int", Boolean: "bool", DateTime: "tarih", Decimal: "para", Json: "json" };

function kutu(m: Model) {
  const fk = new Set(baglar.filter((b) => b.alt === m.ad).map((b) => b.alan));
  const satir = m.alanlar.filter((a) => !adlar.has(a.tip) && !["createdAt", "updatedAt"].includes(a.ad)).map((a) => {
    const isaret = [/@id\b/.test(a.nitelik) && "PK", fk.has(a.ad) && "FK", /@unique/.test(a.nitelik) && "UK"].filter(Boolean).join(",");
    const tip = a.tip === "Decimal" && !/12, 2/.test(a.nitelik) ? "sayi" : (TIP[a.tip] ?? a.tip);
    return `    ${tip}${a.liste ? "[]" : ""} ${a.ad}${isaret ? ` ${isaret}` : ""}`;
  });
  return `  ${m.ad} {\n${satir.join("\n")}\n  }`;
}

const GENEL = ["Event", "User", "EventRoleAssignment", "Application", "ParticipationInvite", "Training", "Attendance", "Payout", "Team", "TeamMember", "Game", "GameSubmission", "JuryEvaluation", "Award", "PublicVote", "Certificate"];
const mermaid = (satirlar: string[]) => `\`\`\`mermaid\nerDiagram\n${satirlar.join("\n")}\n\`\`\``;

it("docs/veri-modeli.md şemayla aynıdır", async () => {
  expect(modeller.length).toBeGreaterThan(60);
  const bolumler = [...new Set(modeller.map((m) => m.bolum))].map((bolum) => {
    const ic = modeller.filter((m) => m.bolum === bolum), icAd = new Set(ic.map((m) => m.ad));
    const cizilen = baglar.filter((b) => icAd.has(b.alt) && (icAd.has(b.ust) || !["Event", "User"].includes(b.ust)));
    const bagli = (ust: string) => [...new Set(baglar.filter((b) => b.ust === ust && icAd.has(b.alt) && !icAd.has(ust)).map((b) => `\`${b.alt}\``))].join(", ");
    const not = [bagli("Event") && `**Etkinliğe bağlı:** ${bagli("Event")}`, bagli("User") && `**Kişiye bağlı:** ${bagli("User")}`].filter(Boolean).join("  \n");
    const liste = ic.map((m) => `| \`${m.ad}\` | ${m.aciklama || "–"} | ${m.benzersiz.map((x) => `\`${x}\``).join("<br>") || "–"} | ${m.dizin.map((x) => `\`${x}\``).join("<br>") || "–"} |`);
    return `### ${bolum}\n\n${mermaid([...cizilen.map(cizgi), ...ic.map(kutu)])}\n\n${not}${not ? "\n\n" : ""}| Tablo | Açıklama | Benzersiz | Dizin |\n|---|---|---|---|\n${liste.join("\n")}`;
  });
  const md = `${readFileSync(path.join(import.meta.dirname, "veri-modeli.giris.md"), "utf8").trim()}

## Genel görünüm

Ana tablolar ve aralarındaki bağlar. \`||\` zorunlu tek, \`|o\` isteğe bağlı tek, \`o{\` sıfır ya da çok demektir; çizginin üzerinde yabancı anahtar yazar.

${mermaid(baglar.filter((b) => GENEL.includes(b.ust) && GENEL.includes(b.alt)).map(cizgi))}

## Bölüm bölüm tablolar

Toplam ${modeller.length} tablo, ${enumlar.size} sabit değer listesi (enum), ${baglar.length} yabancı anahtar. \`createdAt\` ve \`updatedAt\` alanları çizilmedi.

${bolumler.join("\n\n")}
`;
  await expect(md).toMatchFileSnapshot("../../docs/veri-modeli.md");
});
