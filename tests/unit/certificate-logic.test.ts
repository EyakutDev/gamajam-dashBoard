import { describe, expect, it } from "vitest";
import { awardText, certificateNumber, normalizeNumber, NUMBER_RE, participantBlockers, unknownVars } from "@/modules/certificates/logic";
import { wrap } from "@/modules/certificates/pdf";

describe("belge numarası", () => {
  it("biçime uyar ve karıştırılan karakter içermez", () => {
    for (let i = 0; i < 300; i++) expect(certificateNumber(2026, (m) => Math.floor(Math.random() * m))).toMatch(NUMBER_RE);
  });
  it("elle yazım farklarını düzeltir, bozuk numarayı reddeder", () => {
    expect(normalizeNumber(" gj 2026 abcde-23456 ")).toBe("GJ-2026-ABCDE-23456");
    for (const bad of ["", "GJ-2026-ABCDE", "GJ-2026-ABCD0-23456", "' OR 1=1 --", "GJ-2026-ORNEK-ORNEK"]) expect(normalizeNumber(bad)).toBeNull();
  });
});

describe("koşullar ve metin", () => {
  const e = { attendanceOk: false, rate: 40, threshold: 70, submitted: false };
  it("yalnızca ayarda açık olan koşullar engeller", () => {
    expect(participantBlockers(e, { participantRequiresAttendance: true, participantRequiresSubmission: true })).toHaveLength(2);
    expect(participantBlockers(e, { participantRequiresAttendance: false, participantRequiresSubmission: true })).toEqual(["Kesinleşmiş oyun teslimi yok"]);
    expect(participantBlockers(e, { participantRequiresAttendance: false, participantRequiresSubmission: false })).toEqual([]);
  });
  it("belge türüne ait olmayan değişkeni yakalar", () => {
    expect(unknownVars("{{name}} {{award}} {{ gpa }}", "PARTICIPANT")).toEqual(["award", "gpa"]);
    expect(unknownVars("{{name}} {{award}}", "AWARD")).toEqual([]);
  });
  it("ödül derecesini yazar", () => {
    expect(awardText("En İyi Oyun", 1, 3)).toBe("“En İyi Oyun” kategorisinde birincilik ödülünü");
    expect(awardText("Halkın Favorisi", 1, 1)).toBe("“Halkın Favorisi” ödülünü");
  });
  it("satırlar genişliği aşmaz, uzun sözcük bölünür", () => {
    const f = { widthOfTextAtSize: (t: string) => t.length };
    const lines = wrap(`kısa metin ${"x".repeat(25)} son`, f, 1, 10);
    expect(lines.every((l) => l.length <= 10)).toBe(true);
    expect(lines.join("").replace(/ /g, "")).toBe(`kısametin${"x".repeat(25)}son`);
  });
});
