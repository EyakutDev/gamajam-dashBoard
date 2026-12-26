import { describe, expect, it } from "vitest";
import { calendarWeeks } from "@/modules/camp/logic";
import { matches, variants } from "@/modules/search/logic";

describe("hızlı arama eşleşmesi", () => {
  it("Türkçe harfler ve büyük-küçük harf fark etmez, sözcük sırası önemsizdir", () => {
    for (const [t, q] of [["Işık Yılmaz", "isik"], ["İstanbul", "ISTANBUL"], ["Başvurular", "basvuru"], ["Bütçe ve sponsor", "sponsor butce"], ["Görev dağılımı", "GÖREV DAĞILIMI"]]) expect(matches(t, q), `${t} / ${q}`).toBe(true);
    expect(matches("Takımlar", "takvim")).toBe(false);
  });
  it("veritabanı aramasına i/İ ve ı/I biçimleri de gider", () => {
    expect(variants("ışık")).toContain("IŞIK");
    expect(variants("irem")).toContain("İREM");
  });
});

describe("takvim haftaları", () => {
  const t = (iso: string) => ({ startsAt: new Date(iso) });
  it("pazartesiden başlar, boş haftayı atlar, günü Türkiye saatine göre bulur", () => {
    // 3 Ocak 2027 22:30 UTC = 4 Ocak Pazartesi 01:30 (Türkiye)
    const w = calendarWeeks([t("2027-01-20T10:00:00Z"), t("2027-01-03T22:30:00Z"), t("2027-01-10T08:00:00Z")]);
    expect(w.map((x) => [x[0].date, x[6].date])).toEqual([["2027-01-04", "2027-01-10"], ["2027-01-18", "2027-01-24"]]);
    expect(w[0].map((d) => d.items.length)).toEqual([1, 0, 0, 0, 0, 0, 1]);
    expect(calendarWeeks([])).toEqual([]);
  });
});
