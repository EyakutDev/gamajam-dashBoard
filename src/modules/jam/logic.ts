/**
 * Jam modülünün saf iş kuralları: takım dağıtımı, teslim penceresi, tema görünürlüğü, jüri puanı ve sıralama.
 * Veritabanından bağımsızdır; tests/unit/jam-logic.test.ts ile test edilir.
 */
import { createHash } from "node:crypto";

export type Cat = "PROGRAMMER" | "DESIGNER";
export type Person = { id: string; category: Cat; score?: number | null };
export type TeamRule = { teamCount: number; programmersPerTeam: number; designersPerTeam: number };
export type PlannedTeam = { index: number; members: Person[] };
export type Plan =
  | { ok: true; teams: PlannedTeam[]; warnings: string[] }
  | { ok: false; error: string };

/* ── Tohumlu rastgelelik: aynı tohum aynı sonucu verir (ön izleme = uygulanan sonuç) ── */
export function rng(seed: string) {
  let h = createHash("sha256").update(seed).digest().readUInt32LE(0);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CAT_LABEL: Record<Cat, string> = { PROGRAMMER: "programcı", DESIGNER: "tasarımcı" };

/**
 * Dengeli ve rastgele takım dağıtımı.
 * - Kural: her takımda en az `programmersPerTeam` programcı ve `designersPerTeam` tasarımcı.
 * - Eksik kişi varsa takım ÜRETİLMEZ (kabul testi 10): kısmi/tutarsız takım yerine açıklayıcı hata.
 * - Fazla kişi takımlara birer birer dağıtılır (takım büyüklükleri en fazla 1 farklı) ve uyarı olarak raporlanır.
 * - Denge: her kategori kendi içinde puana göre "yılan" sırasıyla dağıtılır; eşit puanlılar ve takım sırası
 *   tohumla karıştırılır. Puanı olmayanlar ortalama puanla değerlendirilir.
 */
export function planTeams(people: Person[], rule: TeamRule, seed: string): Plan {
  const { teamCount: n, programmersPerTeam: pp, designersPerTeam: dp } = rule;
  if (n < 1) return { ok: false, error: "Takım sayısı en az 1 olmalı." };
  if (pp + dp < 1) return { ok: false, error: "Takım başına en az bir kişi olmalı." };
  const by: Record<Cat, Person[]> = { PROGRAMMER: [], DESIGNER: [] };
  for (const p of people) by[p.category].push(p);
  const need: Record<Cat, number> = { PROGRAMMER: n * pp, DESIGNER: n * dp };
  const short = (Object.keys(need) as Cat[]).filter((c) => by[c].length < need[c]);
  if (short.length)
    return {
      ok: false,
      error: short.map((c) => `${n} takım için ${need[c]} ${CAT_LABEL[c]} gerekli, ${by[c].length} var (${need[c] - by[c].length} eksik)`).join("; ") +
        ". Takım sayısını ya da takım başına kişi sayısını düşürün veya yedek listeden kabul yapın.",
    };

  const rand = rng(seed);
  const teams: PlannedTeam[] = Array.from({ length: n }, (_, index) => ({ index, members: [] }));
  const warnings: string[] = [];
  // Takımların "seçim sırası" her kategori için yeniden karıştırılır; böylece hep aynı takım ilk seçmez.
  for (const cat of ["PROGRAMMER", "DESIGNER"] as Cat[]) {
    const list = by[cat];
    if (!list.length) continue;
    const known = list.filter((p) => p.score != null).map((p) => p.score!);
    const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
    const keyed = shuffle(list, rand).map((p) => ({ p, s: p.score ?? avg }));
    keyed.sort((a, b) => b.s - a.s); // kararlı sıralama: eşitler karıştırılmış sırada kalır
    const order = shuffle(teams.map((t) => t.index), rand);
    keyed.forEach(({ p }, i) => {
      const round = Math.floor(i / n);
      const pos = i % n;
      const idx = order[round % 2 === 0 ? pos : n - 1 - pos];
      teams[idx].members.push(p);
    });
    const extra = list.length - need[cat];
    if (extra > 0) warnings.push(`${extra} fazla ${CAT_LABEL[cat]} var; ${extra} takımda ${CAT_LABEL[cat]} sayısı 1 fazla olacak.`);
  }
  return { ok: true, teams, warnings };
}

/** Kurala aykırı takımları listeler (manuel değişiklik sonrası uyarı için). */
export function compositionIssues(members: { category: Cat }[], rule: TeamRule) {
  const p = members.filter((m) => m.category === "PROGRAMMER").length;
  const d = members.filter((m) => m.category === "DESIGNER").length;
  const out: string[] = [];
  if (p < rule.programmersPerTeam) out.push(`${rule.programmersPerTeam - p} programcı eksik`);
  if (d < rule.designersPerTeam) out.push(`${rule.designersPerTeam - d} tasarımcı eksik`);
  return out;
}

/* ── Zaman kuralları ── */
export type JamWindow = { jamStart: Date | null; jamEnd: Date | null };

/** Tema yalnızca revealAt anından sonra okunabilir (kabul testi 11). */
export const themeRevealed = (now: number, revealAt: Date) => now >= revealAt.getTime();

export function submissionState(now: number, w: JamWindow): "NOT_SET" | "NOT_STARTED" | "OPEN" | "CLOSED" {
  if (!w.jamStart || !w.jamEnd) return "NOT_SET";
  if (now < w.jamStart.getTime()) return "NOT_STARTED";
  if (now > w.jamEnd.getTime()) return "CLOSED";
  return "OPEN";
}

export function votingOpen(now: number, v: { enabled: boolean; startsAt: string | null; endsAt: string | null }) {
  if (!v.enabled) return false;
  if (v.startsAt && now < Date.parse(v.startsAt)) return false;
  if (v.endsAt && now > Date.parse(v.endsAt)) return false;
  return true;
}

/* ── Jüri puanı ── */
export type CriterionLike = { id: string; weight: number; minScore: number; maxScore: number; order: number };

/**
 * Ağırlıklı toplam, 0–100 ölçeğinde: her kriter kendi aralığında normalize edilir, ağırlıkla çarpılır.
 * Eksik ya da aralık dışı puan hata verir (yarım değerlendirme onaylanamaz).
 */
export function weightedTotal(criteria: CriterionLike[], scores: Record<string, number>) {
  let total = 0;
  for (const c of criteria) {
    const s = scores[c.id];
    if (s === undefined || Number.isNaN(s)) throw new Error(`Eksik puan: ${c.id}`);
    if (!Number.isInteger(s) || s < c.minScore || s > c.maxScore) throw new Error(`Puan aralık dışında: ${c.id}`);
    total += c.weight * ((s - c.minScore) / (c.maxScore - c.minScore));
  }
  return Math.round(total * 100 * 1000) / 1000;
}

export type GameResult = { gameId: string; totals: number[]; firstCriterionAvg: number; votes: number; finalizedAt: number | null };
export type Ranked = { gameId: string; score: number; place: number; tie: boolean };

/**
 * Nihai sıralama: onaylanmış değerlendirmelerin ortalaması. Eşitlikte yapılandırılmış kural uygulanır
 * (ilk kriter ortalaması / halk oyu / erken kesinleştirme); kural da eşitse aynı sıra paylaşılır.
 */
export function rankGames(results: GameResult[], tieBreak: "FIRST_CRITERION" | "PUBLIC_VOTES" | "EARLIEST_FINAL"): Ranked[] {
  const scored = results
    .filter((r) => r.totals.length > 0)
    .map((r) => ({ ...r, score: Math.round((r.totals.reduce((a, b) => a + b, 0) / r.totals.length) * 1000) / 1000 }));
  const tb = (r: (typeof scored)[number]) =>
    tieBreak === "FIRST_CRITERION" ? r.firstCriterionAvg : tieBreak === "PUBLIC_VOTES" ? r.votes : -(r.finalizedAt ?? Number.MAX_SAFE_INTEGER);
  scored.sort((a, b) => b.score - a.score || tb(b) - tb(a));
  const out: Ranked[] = [];
  scored.forEach((r, i) => {
    const prev = i > 0 ? scored[i - 1] : null;
    const same = prev && prev.score === r.score && tb(prev) === tb(r);
    const place = same ? out[i - 1].place : i + 1;
    if (same) out[i - 1].tie = true;
    out.push({ gameId: r.gameId, score: r.score, place, tie: !!same });
  });
  return out;
}

/** HTML5 oyun arşivinde index.html'in yeri: kökte ya da tek bir üst klasörde. */
export function findHtml5Root(paths: string[]): string | null {
  const norm = paths.map((p) => p.replace(/\\/g, "/"));
  if (norm.includes("index.html")) return "";
  const tops = new Set(norm.map((p) => p.split("/")[0]));
  if (tops.size === 1) {
    const top = [...tops][0];
    if (norm.includes(`${top}/index.html`)) return `${top}/`;
  }
  return null;
}

export function slugify(s: string) {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ö/g, "o").replace(/ç/g, "c")
    .normalize("NFKD").replace(/[^\w\s-]/g, "")
    .trim().replace(/[\s_-]+/g, "-").slice(0, 60) || "oyun";
}

export const TEAM_NAMES = [
  "Fener", "Pusula", "Mürekkep", "Pikselhane", "Kıvılcım", "Çark", "Kalem Ucu", "Sarmal", "Kaleydoskop", "Rüzgârgülü",
  "Zemberek", "Fırça", "Origami", "Mandal", "Pervane", "Yaprak", "Tebeşir", "Kum Saati", "Mıknatıs", "Uçurtma",
  "Kertenkele", "Baykuş", "Kibrit", "Bulut",
];
