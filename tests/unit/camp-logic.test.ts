import { describe, expect, it } from "vitest";
import {
  attendanceSummary, buildIcs, checkInOpen, payoutAmountCents, resolveRate, signQr, statusForCheckIn, toCents, verifyQr, fromCents, type RateCardLike,
} from "@/modules/camp/logic";

const SECRET = "test-secret-test-secret-test-secret";

describe("tarife önceliği: kişi+eğitim > kişi > eğitim > rol", () => {
  const q = { userId: "u1", trainingId: "t1", role: "INSTRUCTOR" as const };
  const card = (id: string, p: Partial<RateCardLike>): RateCardLike => ({ id, role: "INSTRUCTOR", userId: null, trainingId: null, hourlyRate: "100", isActive: true, ...p });

  it("yalnızca rol varsayılanı varsa onu kullanır", () => {
    expect(resolveRate([card("rol", {})], q)?.id).toBe("rol");
  });
  it("eğitime özel tarife rol varsayılanını ezer", () => {
    expect(resolveRate([card("rol", {}), card("egitim", { trainingId: "t1" })], q)?.id).toBe("egitim");
  });
  it("kişiye özel tarife eğitime özeli ezer", () => {
    expect(resolveRate([card("kisi", { userId: "u1" }), card("egitim", { trainingId: "t1" }), card("rol", {})], q)?.id).toBe("kisi");
  });
  it("kişi+eğitim en yüksek önceliktir, sıra fark etmez", () => {
    const cards = [card("ke", { userId: "u1", trainingId: "t1" }), card("kisi", { userId: "u1" }), card("egitim", { trainingId: "t1" }), card("rol", {})];
    expect(resolveRate(cards, q)?.id).toBe("ke");
    expect(resolveRate([...cards].reverse(), q)?.id).toBe("ke");
  });
  it("başka kişi/eğitim/rol ve pasif tarifeler eşleşmez", () => {
    const cards = [card("baska-kisi", { userId: "u2" }), card("baska-egitim", { trainingId: "t2" }), card("asistan", { role: "ASSISTANT" }), card("pasif", { isActive: false })];
    expect(resolveRate(cards, q)).toBeNull();
  });
});

describe("hakediş tutarı", () => {
  it("dakika × saatlik ücret / 60, kuruş hassasiyetinde", () => {
    expect(payoutAmountCents(90, "800")).toBe(120000); // 1,5 saat × 800 = 1200,00
    expect(fromCents(payoutAmountCents(50, "333.33"))).toBe("277.78");
    expect(payoutAmountCents(0, "500")).toBe(0);
  });
  it("kayan nokta hatası yapmaz", () => {
    expect(toCents("0.1") + toCents("0.2")).toBe(30);
    expect(toCents("1250,5")).toBe(125050);
  });
  it("geçersiz süre ve tutarı reddeder", () => {
    expect(() => payoutAmountCents(-5, "100")).toThrow();
    expect(() => payoutAmountCents(1.5, "100")).toThrow();
    expect(() => toCents("abc")).toThrow();
  });
});

describe("QR yoklama anahtarı", () => {
  const t0 = Date.UTC(2027, 1, 3, 10, 0, 0);
  it("geçerli pencere içinde doğrulanır", () => {
    const tok = signQr("cktraining1", t0, 60, SECRET);
    expect(verifyQr(tok, t0 + 10_000, 60, SECRET)).toEqual({ ok: true, trainingId: "cktraining1" });
  });
  it("bir önceki pencere tolere edilir, daha eskisi reddedilir (süresi dolmuş)", () => {
    const tok = signQr("cktraining1", t0, 60, SECRET);
    expect(verifyQr(tok, t0 + 65_000, 60, SECRET).ok).toBe(true);
    expect(verifyQr(tok, t0 + 125_000, 60, SECRET)).toEqual({ ok: false, reason: "expired" });
  });
  it("gelecekteki pencere kabul edilmez", () => {
    const tok = signQr("cktraining1", t0 + 120_000, 60, SECRET);
    expect(verifyQr(tok, t0, 60, SECRET)).toEqual({ ok: false, reason: "expired" });
  });
  it("değiştirilmiş eğitim kimliği ya da imza reddedilir", () => {
    const tok = signQr("cktraining1", t0, 60, SECRET);
    const [, w, s] = tok.split(".");
    expect(verifyQr(`cktraining2.${w}.${s}`, t0, 60, SECRET)).toEqual({ ok: false, reason: "invalid" });
    expect(verifyQr(`cktraining1.${w}.${s.slice(0, -1)}x`, t0, 60, SECRET).ok).toBe(false);
    expect(verifyQr(tok, t0, 60, "baska-sir-baska-sir-baska-sir-123").ok).toBe(false);
    expect(verifyQr("bozuk", t0, 60, SECRET)).toEqual({ ok: false, reason: "invalid" });
  });
  it("yoklama penceresi başlangıçtan 15 dk önce açılır, bitişte kapanır; iptalde kapalı", () => {
    const t = { startsAt: new Date(t0), endsAt: new Date(t0 + 2 * 3600e3), status: "SCHEDULED" };
    expect(checkInOpen(t0 - 16 * 60e3, t)).toBe(false);
    expect(checkInOpen(t0 - 10 * 60e3, t)).toBe(true);
    expect(checkInOpen(t0 + 2 * 3600e3 + 1, t)).toBe(false);
    expect(checkInOpen(t0, { ...t, status: "CANCELLED" })).toBe(false);
  });
  it("geç kalma eşiği sonrası LATE", () => {
    expect(statusForCheckIn(t0 + 14 * 60e3, new Date(t0), 15)).toBe("PRESENT");
    expect(statusForCheckIn(t0 + 16 * 60e3, new Date(t0), 15)).toBe("LATE");
  });
});

describe("devam oranı", () => {
  const now = Date.UTC(2027, 1, 20);
  const day = (d: number) => new Date(Date.UTC(2027, 1, d, 10));
  const trainings = [1, 2, 3, 4].map((d) => ({ id: `t${d}`, startsAt: day(d), status: "COMPLETED" }));
  const rules = { threshold: 75, warnBelow: 85, lateWeight: 0.5, excusedCountsAsPresent: true };

  it("kaydı olmayan geçmiş eğitim devamsızlık sayılır; geç kalma ağırlıklı", () => {
    const s = attendanceSummary(trainings, [{ trainingId: "t1", status: "PRESENT" }, { trainingId: "t2", status: "LATE" }, { trainingId: "t3", status: "PRESENT" }], rules, now);
    expect(s.rate).toBe(62.5);
    expect(s.counts.ABSENT).toBe(1);
    expect(s.eligible).toBe(false);
    expect(s.state).toBe("BELOW");
  });
  it("iptal edilen ve henüz yapılmamış eğitimler hesaba girmez", () => {
    const ts = [...trainings, { id: "iptal", startsAt: day(5), status: "CANCELLED" }, { id: "gelecek", startsAt: day(28), status: "SCHEDULED" }];
    const recs = ["t1", "t2", "t3", "t4"].map((id) => ({ trainingId: id, status: "PRESENT" as const }));
    expect(attendanceSummary(ts, recs, rules, now)).toMatchObject({ rate: 100, held: 4, eligible: true, state: "OK" });
  });
  it("mazeret ayarı: katılım sayılır ya da paydadan düşülür", () => {
    const recs = [{ trainingId: "t1", status: "EXCUSED" as const }, { trainingId: "t2", status: "PRESENT" as const }, { trainingId: "t3", status: "PRESENT" as const }, { trainingId: "t4", status: "ABSENT" as const }];
    expect(attendanceSummary(trainings, recs, rules, now).rate).toBe(75);
    expect(attendanceSummary(trainings, recs, { ...rules, excusedCountsAsPresent: false }, now).rate).toBe(66.7);
  });
  it("eşik sınırında uygun sayılır, uyarı bandı WARN", () => {
    const recs = ["t1", "t2", "t3"].map((id) => ({ trainingId: id, status: "PRESENT" as const }));
    expect(attendanceSummary(trainings, recs, rules, now)).toMatchObject({ rate: 75, eligible: true, state: "WARN" });
  });
});

describe("iCal", () => {
  it("RFC 5545 biçiminde, kaçışlı ve iptal işaretli üretir", () => {
    const ics = buildIcs({ name: "Game Jam; 2027" }, [
      { uid: "t1@gj", title: "Unity, giriş", description: "Satır 1\nSatır 2", location: "Lab-3", startsAt: new Date(Date.UTC(2027, 1, 3, 7)), endsAt: new Date(Date.UTC(2027, 1, 3, 9)) },
      { uid: "t2@gj", title: "Godot", startsAt: new Date(Date.UTC(2027, 1, 4, 7)), endsAt: new Date(Date.UTC(2027, 1, 4, 9)), cancelled: true },
    ]);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("X-WR-CALNAME:Game Jam\\; 2027");
    expect(ics).toContain("SUMMARY:Unity\\, giriş");
    expect(ics).toContain("DESCRIPTION:Satır 1\\nSatır 2");
    expect(ics).toContain("DTSTART:20270203T070000Z");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});
