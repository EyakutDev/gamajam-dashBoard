import { describe, expect, it } from "vitest";
import { compositionIssues, findHtml5Root, planTeams, rankGames, submissionState, themeRevealed, votingOpen, weightedTotal, type Person } from "@/modules/jam/logic";

const people = (p: number, d: number): Person[] => [
  ...Array.from({ length: p }, (_, i) => ({ id: `p${i}`, category: "PROGRAMMER" as const, score: 50 + i })),
  ...Array.from({ length: d }, (_, i) => ({ id: `d${i}`, category: "DESIGNER" as const, score: 40 + i })),
];
const rule = { teamCount: 8, programmersPerTeam: 2, designersPerTeam: 1 };

describe("takım oluşturma", () => {
  it("16 programcı + 8 tasarımcı → 8 takım, her biri 2P+1T", () => {
    const r = planTeams(people(16, 8), rule, "tohum");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.teams).toHaveLength(8);
    for (const t of r.teams) expect(compositionIssues(t.members, rule)).toEqual([]);
    expect(new Set(r.teams.flatMap((t) => t.members.map((m) => m.id))).size).toBe(24);
  });
  it("yetersiz tasarımcıda takım üretmez (kabul testi 10)", () => {
    const r = planTeams(people(16, 7), rule, "tohum");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/8 tasarımcı gerekli, 7 var \(1 eksik\)/);
  });
  it("aynı tohum aynı sonucu, farklı tohum farklı sonucu verir", () => {
    const ids = (s: string) => { const r = planTeams(people(16, 8), rule, s); return r.ok ? r.teams.map((t) => t.members.map((m) => m.id).sort().join()) : []; };
    expect(ids("a")).toEqual(ids("a"));
    expect(ids("a")).not.toEqual(ids("b"));
  });
  it("puanlar dengeli dağıtılır (yılan sırası)", () => {
    const r = planTeams(people(16, 8), rule, "denge");
    if (!r.ok) throw new Error();
    const sums = r.teams.map((t) => t.members.filter((m) => m.category === "PROGRAMMER").reduce((a, m) => a + (m.score ?? 0), 0));
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThanOrEqual(1);
  });
  it("fazla kişi takımlara dağıtılır ve uyarılır", () => {
    const r = planTeams(people(18, 8), rule, "x");
    if (!r.ok) throw new Error();
    const sizes = r.teams.map((t) => t.members.length).sort();
    expect(Math.max(...sizes) - Math.min(...sizes)).toBe(1);
    expect(r.warnings[0]).toMatch(/2 fazla programcı/);
  });
});

describe("zaman kuralları", () => {
  const w = { jamStart: new Date("2027-03-01T09:00:00Z"), jamEnd: new Date("2027-03-03T09:00:00Z") };
  it("tema açıklama anından önce okunamaz", () => {
    expect(themeRevealed(Date.parse("2027-03-01T08:59:59Z"), w.jamStart)).toBe(false);
    expect(themeRevealed(Date.parse("2027-03-01T09:00:00Z"), w.jamStart)).toBe(true);
  });
  it("teslim penceresi (kabul testi 13)", () => {
    expect(submissionState(Date.parse("2027-03-02T00:00:00Z"), w)).toBe("OPEN");
    expect(submissionState(Date.parse("2027-03-03T09:00:01Z"), w)).toBe("CLOSED");
    expect(submissionState(Date.parse("2027-02-28T00:00:00Z"), w)).toBe("NOT_STARTED");
    expect(submissionState(Date.now(), { jamStart: null, jamEnd: null })).toBe("NOT_SET");
  });
  it("oylama penceresi", () => {
    const v = { enabled: true, startsAt: "2027-03-03T10:00:00.000Z", endsAt: "2027-03-04T10:00:00.000Z" };
    expect(votingOpen(Date.parse("2027-03-03T12:00:00Z"), v)).toBe(true);
    expect(votingOpen(Date.parse("2027-03-05T12:00:00Z"), v)).toBe(false);
    expect(votingOpen(Date.parse("2027-03-03T12:00:00Z"), { ...v, enabled: false })).toBe(false);
  });
});

describe("jüri puanı ve sıralama", () => {
  const crit = [
    { id: "eglence", weight: 0.5, minScore: 1, maxScore: 10, order: 0 },
    { id: "tema", weight: 0.3, minScore: 0, maxScore: 5, order: 1 },
    { id: "sanat", weight: 0.2, minScore: 0, maxScore: 10, order: 2 },
  ];
  it("ağırlıklı ve normalize toplam", () => {
    expect(weightedTotal(crit, { eglence: 10, tema: 5, sanat: 10 })).toBe(100);
    expect(weightedTotal(crit, { eglence: 1, tema: 0, sanat: 0 })).toBe(0);
    expect(weightedTotal(crit, { eglence: 10, tema: 0, sanat: 5 })).toBe(60);
  });
  it("eksik ya da aralık dışı puan reddedilir", () => {
    expect(() => weightedTotal(crit, { eglence: 10, tema: 5 })).toThrow(/Eksik/);
    expect(() => weightedTotal(crit, { eglence: 11, tema: 5, sanat: 1 })).toThrow(/aralık/);
    expect(() => weightedTotal(crit, { eglence: 5.5, tema: 5, sanat: 1 })).toThrow(/aralık/);
  });
  it("ortalama, eşitlik kuralı ve paylaşılan sıra", () => {
    const r = rankGames([
      { gameId: "a", totals: [80, 90], firstCriterionAvg: 7, votes: 3, finalizedAt: 2 },
      { gameId: "b", totals: [85], firstCriterionAvg: 9, votes: 1, finalizedAt: 1 },
      { gameId: "c", totals: [85], firstCriterionAvg: 8, votes: 9, finalizedAt: 3 },
      { gameId: "d", totals: [], firstCriterionAvg: 0, votes: 0, finalizedAt: null },
    ], "FIRST_CRITERION");
    // b ve a 85 puan: ilk kriterde b (9) önde; c de 85, ilk kriter 8 → b, c, a
    expect(r.map((x) => x.gameId)).toEqual(["b", "c", "a"]);
    expect(r.map((x) => x.place)).toEqual([1, 2, 3]);
    const byVotes = rankGames([
      { gameId: "a", totals: [85], firstCriterionAvg: 7, votes: 3, finalizedAt: 2 },
      { gameId: "b", totals: [85], firstCriterionAvg: 9, votes: 3, finalizedAt: 1 },
    ], "PUBLIC_VOTES");
    expect(byVotes.map((x) => [x.place, x.tie])).toEqual([[1, true], [1, true]]);
  });
});

describe("HTML5 arşivi", () => {
  it("index.html kökte ya da tek klasörde bulunur", () => {
    expect(findHtml5Root(["index.html", "game.js"])).toBe("");
    expect(findHtml5Root(["build/index.html", "build/a.js"])).toBe("build/");
    expect(findHtml5Root(["a/index.html", "b/x.js"])).toBeNull();
    expect(findHtml5Root(["game.exe"])).toBeNull();
  });
});
