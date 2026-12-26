/**
 * Kamp akışı uçtan uca (servis katmanı + gerçek PostgreSQL):
 * eğitim oluştur → eğitmen ata → QR ile yoklama → elle düzeltme → süre onayı → hakediş onay/ödeme.
 *
 * Yalnızca adı "test" ile biten bir veritabanında çalışır (CI: gamejam_test); geliştirme verisine dokunmaz.
 * Oturum ve istek başlıkları taklit edilir; geri kalan her şey (yetki, imza, işlem, denetim kaydı) gerçektir.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL ?? "";
const enabled = /_test(\?|$)/.test(url);

let current: { id: string; email: string; firstName: string; lastName: string; systemRole: "USER" | "ADMIN"; isActive: boolean; mustChangePassword: boolean; githubUsername: null; avatarFileId: null } | null = null;

vi.mock("@/modules/auth/session", () => ({
  getCurrentUser: async () => current,
  requireUser: async () => {
    if (!current) throw Object.assign(new Error("Giriş gerekli"), { code: "UNAUTHENTICATED" });
    return current;
  },
}));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "127.0.0.1", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("kamp akışı (entegrasyon)", () => {
  type Db = typeof import("@/lib/db")["db"];
  let db: Db;
  let tr: typeof import("@/modules/camp/trainings");
  let att: typeof import("@/modules/camp/attendance");
  let pay: typeof import("@/modules/camp/payouts");
  let logic: typeof import("@/modules/camp/logic");
  let env: typeof import("@/lib/env")["env"];
  const tag = `it${Date.now().toString(36)}`;
  const ids = {} as Record<"event" | "org" | "org2" | "ins" | "p1" | "p2" | "outsider", string>;
  const as = async (id: string) => {
    const u = await db.user.findUniqueOrThrow({ where: { id } });
    current = { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, systemRole: u.systemRole, isActive: true, mustChangePassword: false, githubUsername: null, avatarFileId: null };
  };

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    ({ env } = await import("@/lib/env"));
    tr = await import("@/modules/camp/trainings");
    att = await import("@/modules/camp/attendance");
    pay = await import("@/modules/camp/payouts");
    logic = await import("@/modules/camp/logic");
    const ev = await db.event.create({ data: { slug: tag, name: "Entegrasyon Kampı", year: 2099, description: "test", status: "PUBLISHED" } });
    ids.event = ev.id;
    const mk = async (k: keyof typeof ids, first: string) =>
      (ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@ogr.balikesir.edu.tr`, firstName: first, lastName: "Test" } })).id);
    for (const [k, n] of [["org", "Org"], ["org2", "Org2"], ["ins", "Egitmen"], ["p1", "Katilimci1"], ["p2", "Katilimci2"], ["outsider", "Yabanci"]] as const) await mk(k, n);
    await db.eventRoleAssignment.createMany({
      data: [
        { eventId: ev.id, userId: ids.org, role: "ORGANIZER" },
        { eventId: ev.id, userId: ids.org2, role: "ORGANIZER" },
        { eventId: ev.id, userId: ids.org2, role: "INSTRUCTOR" },
        { eventId: ev.id, userId: ids.ins, role: "INSTRUCTOR" },
        { eventId: ev.id, userId: ids.p1, role: "PARTICIPANT" },
        { eventId: ev.id, userId: ids.p2, role: "PARTICIPANT" },
      ],
    });
  });

  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: ids.event } });
    await db.user.deleteMany({ where: { email: { endsWith: `.${tag}@ogr.balikesir.edu.tr` } } });
    await db.$disconnect();
  });

  let trainingId = "";

  it("organizatör eğitim oluşturur, eğitmen atar; yetkisiz kişi oluşturamaz", async () => {
    await as(ids.p1);
    await expect(tr.createTraining(ids.event, { title: "Yetkisiz", startsAt: new Date(), endsAt: new Date(Date.now() + 3600e3) })).rejects.toThrow();
    await as(ids.org);
    const t = await tr.createTraining(ids.event, { title: "Unity 2D", location: "Lab-3", startsAt: new Date(Date.now() - 20 * 60e3), endsAt: new Date(Date.now() + 40 * 60e3) });
    trainingId = t.id;
    expect(t.plannedMinutes).toBe(60);
    await tr.assignTrainingStaff(t.id, ids.ins, "INSTRUCTOR");
    await tr.assignTrainingStaff(t.id, ids.org2, "INSTRUCTOR");
    // Etkinlikte eğitmen rolü olmayan kişi atanamaz
    await expect(tr.assignTrainingStaff(t.id, ids.p1, "INSTRUCTOR")).rejects.toThrow();
  });

  it("KT-09: QR geçerli kodu GEÇ olarak kaydeder, ikinci okutma yeni kayıt oluşturmaz", async () => {
    await as(ids.ins);
    const qr = await att.currentQr(trainingId);
    expect(qr.open).toBe(true);
    const token = new URL(qr.url!).searchParams.get("k")!;
    await as(ids.p1);
    const first = await att.checkIn(token);
    expect(first).toMatchObject({ already: false, status: "LATE" });
    const again = await att.checkIn(token);
    expect(again.already).toBe(true);
    expect(await db.attendance.count({ where: { trainingId } })).toBe(1);
  });

  it("KT-08: süresi dolmuş, sahte ve katılımcı olmayanın okutması reddedilir", async () => {
    const s = await db.event.findUniqueOrThrow({ where: { id: ids.event } });
    const validity = (s.settings as { attendance?: { qrValiditySeconds?: number } }).attendance?.qrValiditySeconds ?? 60;
    const old = logic.signQr(trainingId, Date.now() - 5 * validity * 1000, validity, env.APP_SECRET);
    await as(ids.p2);
    await expect(att.checkIn(old)).rejects.toThrow(/süresi doldu/);
    const forged = logic.signQr(trainingId, Date.now(), validity, "baska-bir-gizli-anahtar-0123456789abcdef");
    await expect(att.checkIn(forged)).rejects.toThrow(/Geçersiz/);
    await as(ids.outsider);
    await expect(att.checkIn(logic.signQr(trainingId, Date.now(), validity, env.APP_SECRET))).rejects.toThrow(/katılımcı/);
    const rejected = await db.auditLog.count({ where: { eventId: ids.event, action: "attendance.qr_rejected" } });
    expect(rejected).toBe(2);
  });

  it("elle düzeltme gerekçe ister ve AttendanceChange'e yazılır; katılımcı düzeltemez", async () => {
    await as(ids.p2);
    await expect(att.setAttendance(trainingId, ids.p2, "PRESENT", "")).rejects.toThrow();
    await as(ids.ins);
    await expect(att.setAttendance(trainingId, ids.p1, "PRESENT", "")).rejects.toThrow(/gerekçe/);
    await att.setAttendance(trainingId, ids.p1, "PRESENT", "Trafik, eğitmen onayı");
    await att.setAttendance(trainingId, ids.p2, "EXCUSED", "Raporlu");
    const changes = await db.attendanceChange.findMany({ where: { attendance: { trainingId } }, orderBy: { createdAt: "asc" } });
    expect(changes.map((c) => [c.oldStatus, c.newStatus])).toEqual([["LATE", "PRESENT"], [null, "EXCUSED"]]);
    expect(changes.every((c) => c.actorId === ids.ins)).toBe(true);
  });

  it("tarife önceliği ve hakediş anlık görüntüsü; tarifesi olmayan raporlanır", async () => {
    await as(ids.org);
    await pay.saveRateCard(ids.event, { role: "INSTRUCTOR", hourlyRate: "1000" });
    await pay.saveRateCard(ids.event, { role: "INSTRUCTOR", userId: ids.ins, hourlyRate: "1200.50" });
    const r = await pay.approveDuration(trainingId, { actualMinutes: 55 });
    expect(r.created).toHaveLength(2);
    expect(r.missing).toHaveLength(0);
    const mine = await db.payout.findFirstOrThrow({ where: { trainingId, userId: ids.ins } });
    expect(mine.hourlyRate.toString()).toBe("1200.5");
    expect(mine.amount.toString()).toBe("1100.46"); // 55/60 × 1200,50 = 1100,4583 → 1100,46
    expect(mine.status).toBe("PENDING");
    const t = await db.training.findUniqueOrThrow({ where: { id: trainingId } });
    expect(t.status).toBe("COMPLETED");
    expect(t.actualMinutes).toBe(55);
  });

  it("KT-16: onay akışı PENDING → APPROVED → PAID; geri ya da atlamalı geçiş yok, kendi hakedişini onaylayamaz", async () => {
    await as(ids.org);
    const mine = await db.payout.findFirstOrThrow({ where: { trainingId, userId: ids.ins } });
    await expect(pay.advancePayout(ids.event, mine.id, "PAID")).rejects.toThrow();
    await pay.advancePayout(ids.event, mine.id, "APPROVED");
    // Onaylı hakediş tarife değişikliğinden etkilenmez
    await pay.saveRateCard(ids.event, { role: "INSTRUCTOR", userId: ids.ins, hourlyRate: "5000" });
    const r = await pay.approveDuration(trainingId, { actualMinutes: 60, reason: "Tekrar onay" });
    expect(r.locked.length).toBe(1);
    expect((await db.payout.findUniqueOrThrow({ where: { id: mine.id } })).amount.toString()).toBe("1100.46");
    await pay.advancePayout(ids.event, mine.id, "PAID", "Dekont 001");
    await expect(pay.advancePayout(ids.event, mine.id, "APPROVED")).rejects.toThrow();
    await expect(pay.adjustPayout(ids.event, mine.id, 30, "Ödenmiş düzeltilemez")).rejects.toThrow();
    // Org2 hem organizatör hem eğitmen: kendi hakedişini onaylayamaz, Org onaylayabilir
    const o2 = await db.payout.findFirstOrThrow({ where: { trainingId, userId: ids.org2 } });
    await as(ids.org2);
    await expect(pay.advancePayout(ids.event, o2.id, "APPROVED")).rejects.toThrow(/Kendi hakedişinizi/);
    await as(ids.org);
    await pay.advancePayout(ids.event, o2.id, "APPROVED");
  });

  it("KT-17: süre düzeltmesi PayoutAdjustment yazar ve hakedişi yeniden onaya döndürür", async () => {
    await as(ids.org);
    const o2 = await db.payout.findFirstOrThrow({ where: { trainingId, userId: ids.org2 } });
    await pay.adjustPayout(ids.event, o2.id, 45, "Eğitim erken bitti");
    const after = await db.payout.findUniqueOrThrow({ where: { id: o2.id }, include: { adjustments: { orderBy: { createdAt: "desc" } } } });
    expect(after.adjustments).toHaveLength(2); // 55→60 (süre yeniden onaylandı) ve 60→45 (elle düzeltme)
    expect(after.status).toBe("PENDING");
    expect(after.approvedMinutes).toBe(45);
    expect(after.adjustments[0]).toMatchObject({ oldMinutes: 60, newMinutes: 45, reason: "Eğitim erken bitti" });
  });

  it("devam özeti ve eğitmenin kendi hakediş toplamları", async () => {
    const sum = await att.attendanceEligibility(ids.event, ids.p1);
    expect(sum.rate).toBe(100);
    await as(ids.ins);
    const mine = await pay.myPayouts(ids.event);
    expect(mine.paid).toBe("1100.46");
    await as(ids.p1);
    await expect(pay.myPayouts(ids.event)).rejects.toThrow();
  });
});
