import { describe, expect, it } from "vitest";
import { moneyInput, parseMoney } from "@/lib/money";
import { costReport, placeTeams, type LedgerRow } from "@/modules/organization/logic";

describe("tutar okuma", () => {
  it.each([["1250", "1250"], ["1250,5", "1250.5"], ["1250.50", "1250.50"], ["1.250", "1250"], ["1.250,50", "1250.50"], ["12.345.678,90", "12345678.90"], [" 1.250 ₺ ", "1250"], ["0", "0"]])("%s → %s", (v, out) => expect(parseMoney(v)).toBe(out));
  it.each(["-5", "1,250.50", "12,345", "1.25.0", "abc", "", "1e5", "1234567890"])("%s reddedilir", (v) => expect(parseMoney(v)).toBeNull());
  it("form değeri yeniden okunduğunda aynı kalır", () => {
    for (const v of ["1250", "1250.5", "0.05", "999999999.99"]) expect(Number(parseMoney(moneyInput(v)))).toBe(Number(v));
  });
});

describe("maliyet raporu", () => {
  const cats = [
    { id: "s", name: "Sponsorluk", type: "INCOME" as const, source: "SPONSOR" as const, plannedCents: 100_000 },
    { id: "y", name: "Yemek", type: "EXPENSE" as const, source: "MEAL" as const, plannedCents: 50_000 },
    { id: "d", name: "Diğer", type: "EXPENSE" as const, source: null, plannedCents: 0 },
  ];
  const row = (categoryId: string, cents: number, status: LedgerRow["status"]): LedgerRow => ({ id: `${categoryId}${cents}${status}`, date: null, type: categoryId === "s" ? "INCOME" : "EXPENSE", categoryId, description: "", cents, status, origin: "MANUAL" });
  it("gerçekleşen ile bekleyeni ayırır, plan aşımını beklenenle birlikte bulur", () => {
    const r = costReport(cats, [row("s", 60_000, "ACTUAL"), row("s", 40_000, "PENDING"), row("y", 30_000, "ACTUAL"), row("y", 25_001, "PENDING"), row("d", 10, "ACTUAL")], 3);
    expect(r.income).toEqual({ planned: 100_000, actual: 60_000, pending: 40_000, remaining: 0 });
    expect(r.expense).toEqual({ planned: 50_000, actual: 30_010, pending: 25_001, remaining: -5_011 });
    expect(r.balance).toBe(29_990);
    expect(r.forecast).toBe(44_989);
    expect(r.perParticipant).toBe(18_337);
    expect(r.categories.map((c) => c.over)).toEqual([false, true, false]);
  });
  it("gelir planı aşılınca kalan eksiye düşmez", () => expect(costReport(cats, [row("s", 130_000, "ACTUAL")], 1).income.remaining).toBe(0));
  it("katılımcı yoksa kişi başı maliyet hesaplanmaz", () => expect(costReport(cats, [], 0).perParticipant).toBeNull());
});

describe("takım yerleştirme", () => {
  it("büyük takımı önce, sığdığı en dar alana koyar; sığmayanı bildirir", () => {
    const r = placeTeams([{ id: "a", size: 3 }, { id: "b", size: 5 }, { id: "c", size: 4 }, { id: "d", size: 9 }], [{ id: "x", free: 8 }, { id: "y", free: 4 }]);
    expect(r.left).toEqual(["d"]);
    expect(Object.fromEntries(r.placed.map((p) => [p.teamId, p.workspaceId]))).toEqual({ b: "x", c: "y", a: "x" });
  });
});
