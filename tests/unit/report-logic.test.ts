import { describe, expect, it } from "vitest";
import { average, groupOutcomes, outcome, percent, timeline } from "@/modules/reports/logic";
import { formatCell } from "@/modules/reports/model";

describe("rapor hesapları", () => {
  const a = (status: string, invite: string | null = null, k = "x") => ({ status, invite, k });
  it("daveti reddeden de kabul edilmiş sayılır, onaylayan ayrı gösterilir", () => {
    expect(outcome("T", [a("ACCEPTED", "CONFIRMED"), a("ACCEPTED", "PENDING"), a("WITHDRAWN", "DECLINED"), a("WITHDRAWN"), a("REJECTED"), a("WAITLISTED")])).toEqual({ label: "T", applied: 6, accepted: 3, confirmed: 1, waitlisted: 1, rejected: 1, rate: 50 });
  });
  it("gruplar toplamı korur; sayıya ya da ada göre sıralanır", () => {
    const rows = [a("SUBMITTED", null, "2. sınıf"), a("SUBMITTED", null, "10. sınıf"), a("SUBMITTED", null, "10. sınıf")];
    expect(groupOutcomes(rows, (r) => r.k).map((r) => r.label)).toEqual(["10. sınıf", "2. sınıf"]);
    expect(groupOutcomes(rows, (r) => r.k, "label").map((r) => r.label)).toEqual(["2. sınıf", "10. sınıf"]);
  });
  it("gün İstanbul saatine göre ayrılır, boş günler sıfır yazılır", () => {
    const t = timeline([new Date("2026-03-01T20:59:00Z"), new Date("2026-03-01T21:00:00Z"), new Date("2026-03-04T10:00:00Z")]);
    expect(t.map((x) => x.n)).toEqual([1, 1, 0, 1]);
    expect(t[1].start.toISOString()).toBe("2026-03-01T21:00:00.000Z");
  });
  it("uzun aralık haftalık toplanır ve hiçbir kayıt kaybolmaz", () => {
    const t = timeline(Array.from({ length: 100 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i, 12))));
    expect(t[0].weekly).toBe(true);
    expect(t.reduce((s, x) => s + x.n, 0)).toBe(100);
  });
  it("boş veride bölme hatası olmaz", () => { expect(percent(0, 0)).toBeNull(); expect(average([])).toBeNull(); expect(timeline([])).toEqual([]); expect(outcome("", []).rate).toBeNull(); });
  it("hücre biçimi", () => { expect(formatCell(20.1, "pct")).toBe("%20,1"); expect(formatCell(2.5, "diff")).toBe("+2,5"); expect(formatCell(-2.5, "diff")).toBe("-2,5"); expect(formatCell(null, "int")).toBe("—"); expect(formatCell(1250, "int")).toBe("1.250"); });
});
