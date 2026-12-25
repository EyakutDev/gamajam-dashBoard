import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { changes, idsIn } from "@/modules/audit/diff";
import { ACTIONS, actionDef, EXPORT_KINDS } from "@/modules/audit/labels";

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });
const none = new Map<string, string>();

describe("denetim kaydı", () => {
  it("kodda kaydedilen her işlemin Türkçe karşılığı vardır, kullanılmayan karşılık yoktur", () => {
    const used = new Set<string>(["payout.approved", "payout.paid"]);
    for (const f of files("src")) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/audit\(\{[\s\S]*?action: ([^,]+),/g)) for (const a of m[1].matchAll(/"([a-z][\w.]*)"/g)) used.add(a[1]);
    }
    expect(used.size).toBeGreaterThan(100);
    expect([...used].filter((a) => !Object.hasOwn(ACTIONS, a))).toEqual([]);
    expect(Object.keys(ACTIONS).filter((a) => !used.has(a))).toEqual([]);
  });
  it("her dışa aktarma türünün adı vardır", () => {
    const s = readFileSync("src/modules/export/registry.ts", "utf8");
    const kinds = [...s.matchAll(/^ {2}(?:async (\w+)|"([\w-]+)": async|async "([\w-]+)")\(/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
    expect(kinds.length).toBeGreaterThanOrEqual(8);
    expect(kinds.filter((k) => !EXPORT_KINDS.includes(k))).toEqual([]);
  });
  it("yalnızca gerçekten değişen alanlar, okunur adla", () => {
    expect(changes({ name: "A", amount: "100", location: null, year: 2026 }, { name: "B", amount: "100.00", location: "" }, none)).toEqual([{ field: "Ad", from: "A", to: "B" }]);
    expect(changes({ attendance: { threshold: 75, warnBelow: 85 } }, { attendance: { threshold: 80, warnBelow: 85 } }, none)).toEqual([{ field: "Devam › Geçme eşiği (%)", from: "75", to: "80" }]);
  });
  it("silinen kaydın eski değeri, eklenenin yeni değeri görünür", () => {
    expect(changes({ title: "X", status: "TODO" }, null, none)).toEqual([{ field: "Başlık", from: "X", to: null }, { field: "Durum", from: "Yapılacak", to: null }]);
    expect(changes(null, { isActive: false }, none)).toEqual([{ field: "Açık", from: null, to: "Hayır" }]);
  });
  it("kimlikler ada çevrilir, tarih ve diziler okunur yazılır", () => {
    const id = "c".padEnd(25, "a"), gone = "c".padEnd(25, "b");
    expect(idsIn({ [id]: { teamId: gone }, x: ["y"] })).toEqual([id, gone]);
    expect(changes({ teamId: gone }, { teamId: id }, new Map([[id, "Takım Kibrit"]]))).toEqual([{ field: "Takım", from: "Silinmiş kayıt", to: "Takım Kibrit" }]);
    expect(changes(null, { jamStart: "2026-03-01T21:00:00.000Z", audience: ["JURY", "PARTICIPANT"] }, none).map((c) => c.to)).toEqual(["2 Mar 2026 00:00", "Jüri, Katılımcı"]);
  });
  it("tanınmayan işlem ekranı bozmaz", () => expect(actionDef("constructor").label).toBe("constructor"));
});
