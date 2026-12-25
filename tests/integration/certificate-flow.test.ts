/**
 * Belge akışı (gerçek PostgreSQL): koşula göre otomatik düzenleme, eşzamanlı tekillik, iptal (kabul testi 22),
 * herkese açık doğrulama, PDF erişim yetkisi ve sonuç değişince ödül belgesi iptali.
 * Yalnızca adı "_test" ile biten veritabanında çalışır.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
type Cur = { id: string; email: string; firstName: string; lastName: string; systemRole: "USER" | "ADMIN"; isActive: boolean; mustChangePassword: boolean; githubUsername: null; avatarFileId: null };
let current: Cur | null = null;

vi.mock("@/modules/auth/session", () => ({
  getCurrentUser: async () => current,
  requireUser: async () => {
    if (!current) throw Object.assign(new Error("Giriş gerekli"), { code: "UNAUTHENTICATED" });
    return current;
  },
}));
const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip, userAgent: "vitest" }) }));

describe.skipIf(!enabled)("belgeler (entegrasyon)", () => {
  type Db = typeof import("@/lib/db")["db"];
  let db: Db;
  let svc: typeof import("@/modules/certificates/service");
  let jury: typeof import("@/modules/jam/jury");
  const tag = `ce${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  const as = async (k: string) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: ids[k] } });
    current = { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, systemRole: u.systemRole, isActive: true, mustChangePassword: false, githubUsername: null, avatarFileId: null };
  };
  const certs = (k: string, kind?: "PARTICIPANT" | "AWARD") => db.certificate.findMany({ where: { eventId: ids.event, userId: ids[k], ...(kind && { kind }) }, orderBy: { issuedAt: "asc" } });
  const award = (gameId: string) => db.award.create({ data: { categoryId: ids.cat, gameId, place: 1 } });

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    svc = await import("@/modules/certificates/service");
    jury = await import("@/modules/jam/jury");
    const past = (h: number) => new Date(Date.now() - h * 3600e3);
    ids.event = (await db.event.create({ data: { slug: tag, name: "Belge Testi", year: 2099, description: "t", status: "PUBLISHED", resultsAt: new Date(Date.now() + 3600e3) } })).id;
    for (const k of ["org", "ok", "absent", "idle", "win2", "teach", "jury", "stranger"]) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@ogr.balikesir.edu.tr`, firstName: k, lastName: "Işık" } })).id;
    await db.eventRoleAssignment.createMany({ data: [
      { eventId: ids.event, userId: ids.org, role: "ORGANIZER" }, { eventId: ids.event, userId: ids.teach, role: "INSTRUCTOR" }, { eventId: ids.event, userId: ids.jury, role: "JURY" },
      ...["ok", "absent", "idle", "win2"].map((k) => ({ eventId: ids.event, userId: ids[k], role: "PARTICIPANT" as const })),
    ] });
    const tr = await db.training.create({ data: { eventId: ids.event, title: "Ders", startsAt: past(50), endsAt: past(48), plannedMinutes: 120, actualMinutes: 90, status: "COMPLETED", staff: { create: { userId: ids.teach, role: "INSTRUCTOR" } } } });
    await db.attendance.createMany({ data: ["ok", "idle", "win2"].map((k) => ({ trainingId: tr.id, userId: ids[k], status: "PRESENT" as const, method: "MANUAL" as const })) });
    // "idle" takımda değil: teslimi yok. "absent" teslim etmiş ama derse gelmemiş.
    for (const [i, members] of [["ok", "absent"], ["win2"]].entries()) {
      const team = await db.team.create({ data: { eventId: ids.event, name: `T${i}`, slug: `t${i}`, members: { create: members.map((k) => ({ eventId: ids.event, userId: ids[k], category: "PROGRAMMER" as const })) } } });
      const game = await db.game.create({ data: { eventId: ids.event, teamId: team.id, slug: `${tag}-${i}`, title: `Oyun ${i}`, description: "x" } });
      const sub = await db.gameSubmission.create({ data: { gameId: game.id, version: 1, submittedById: ids[members[0]] } });
      await db.game.update({ where: { id: game.id }, data: { finalSubmissionId: sub.id } });
      ids[`g${i}`] = game.id;
    }
    await db.juryEvaluation.create({ data: { gameId: ids.g0, juryId: ids.jury, status: "SUBMITTED", total: 80, submittedAt: past(1) } });
    ids.cat = (await db.awardCategory.create({ data: { eventId: ids.event, name: "En İyi Oyun", source: "MANUAL", places: 1 } })).id;
    await award(ids.g0);
    await db.certificateTemplate.createMany({ data: (["PARTICIPANT", "INSTRUCTOR", "ASSISTANT", "JURY"] as const).map((kind) => ({ eventId: ids.event, kind, title: "Belge", body: kind === "INSTRUCTOR" ? "{{name}} {{hours}} saat eğitim verdi." : "{{name}}, {{eventName}} etkinliğini tamamladı." })) });
  });

  afterAll(async () => {
    if (!db) return;
    await db.game.updateMany({ where: { eventId: ids.event }, data: { finalSubmissionId: null } });
    await db.event.deleteMany({ where: { id: ids.event } });
    await db.user.deleteMany({ where: { email: { endsWith: `.${tag}@ogr.balikesir.edu.tr` } } });
    await db.$disconnect();
  });

  it("sonuçlar açıklanmadan belge düzenlenmez, bekleyen listesi ödülü sızdırmaz", async () => {
    await as("org");
    await expect(svc.issueEligible(ids.event)).rejects.toThrow(/sonuçlar/i);
    expect((await svc.adminView(ids.event, { page: 1 })).waiting.some((c) => c.kind === "AWARD")).toBe(false);
    await svc.autoIssue();
    expect(await db.certificate.count({ where: { eventId: ids.event } })).toBe(0);
  });

  it("yetkisiz kişi düzenleyemez, iptal edemez, şablon değiştiremez", async () => {
    await as("ok");
    await expect(svc.issueEligible(ids.event)).rejects.toThrow();
    await expect(svc.revoke(ids.event, "x", "gerekçe yazdım")).rejects.toThrow();
    await expect(svc.saveTemplate(ids.event, { kind: "AWARD", title: "Sahte", body: "{{name}} kazandı", accent: "#000000" })).rejects.toThrow();
  });

  it("eksik şablon açık hata verir; bilinmeyen değişken reddedilir", async () => {
    await db.event.update({ where: { id: ids.event }, data: { resultsAt: new Date(Date.now() - 1000) } });
    await as("org");
    await expect(svc.issueEligible(ids.event)).rejects.toThrow(/Ödül/);
    await expect(svc.saveTemplate(ids.event, { kind: "AWARD", title: "Başarı", body: "{{name}} {{gpa}} kazandı", accent: "#D2452E" })).rejects.toThrow(/değişken/);
    await svc.saveTemplate(ids.event, { kind: "AWARD", title: "Başarı", body: "{{name}}, “{{game}}” ile {{award}} kazandı.", accent: "#D2452E" });
  });

  it("eşzamanlı otomatik ve elle düzenlemede herkes koşuluna göre tek belge alır", async () => {
    await as("org");
    await Promise.all([svc.issueEligible(ids.event), svc.issueEligible(ids.event), svc.autoIssue()]);
    expect(await certs("ok", "PARTICIPANT")).toHaveLength(1);
    expect(await certs("absent", "PARTICIPANT")).toHaveLength(0); // devam şartı yok
    expect(await certs("idle", "PARTICIPANT")).toHaveLength(0); // teslim yok
    expect((await certs("ok", "AWARD"))[0].body).toContain("“Oyun 0” ile “En İyi Oyun” ödülünü kazandı");
    expect((await certs("teach"))[0].body).toContain("1,5 saat"); // gerçekleşen süre, planlanan değil
    expect(await certs("jury")).toHaveLength(1);
    expect(await db.notification.count({ where: { userId: ids.ok, type: "certificate" } })).toBe(2);
  });

  it("şablon değişikliği düzenlenmiş belgeyi değiştirmez", async () => {
    await as("org");
    const [before] = await certs("ok", "PARTICIPANT");
    await svc.saveTemplate(ids.event, { kind: "PARTICIPANT", title: "Yeni Başlık", body: "{{name}} için yeni metin", accent: "#000000" });
    const [after] = await certs("ok", "PARTICIPANT");
    expect([after.title, after.body, after.accent]).toEqual([before.title, before.body, before.accent]);
  });

  it("istisna gerekçeyle verilir ve denetim kaydına yazılır", async () => {
    await as("org");
    const ex = (await svc.adminView(ids.event, { page: 1 })).exceptions.find((c) => c.userId === ids.absent)!;
    expect(ex.blockers[0]).toMatch(/Devam/);
    const no = await svc.issueOne(ids.event, { key: ex.key, reason: "Raporlu olduğu belgelendi" });
    const cert = await db.certificate.findUniqueOrThrow({ where: { number: no } });
    expect((await db.auditLog.findFirst({ where: { action: "certificate.issue_one", entityId: cert.id } }))?.reason).toContain("Raporlu");
    await expect(svc.issueOne(ids.event, { key: ex.key, reason: "ikinci kez deneme" })).rejects.toThrow(/zaten/);
  });

  it("PDF'i yalnızca sahibi ve organizatör açar; belge geçerli PDF'tir", async () => {
    const [c] = await certs("ok", "PARTICIPANT");
    await as("stranger");
    await expect(svc.pdfData(c.id)).rejects.toThrow(/bulunamadı/);
    await as("org");
    expect((await svc.pdfData(c.id)).number).toBe(c.number);
    await as("ok");
    const { renderCertificate } = await import("@/modules/certificates/pdf");
    const bytes = await renderCertificate(await svc.pdfData(c.id));
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("KT-22: iptal edilen belge doğrulamada geçersizdir ve cron yeniden düzenlemez", async () => {
    const [c] = await certs("ok", "PARTICIPANT");
    current = null; // doğrulama oturum istemez
    expect((await svc.verify(c.number.toLowerCase())).state).toBe("valid");
    await as("org");
    await expect(svc.revoke(ids.event, c.id, "  ")).rejects.toThrow();
    await svc.revoke(ids.event, c.id, "Yanlış kişiye düzenlendi");
    await expect(svc.revoke(ids.event, c.id, "ikinci iptal denemesi")).rejects.toThrow(/zaten/);
    current = null;
    const v = await svc.verify(c.number);
    expect(v.state).toBe("revoked");
    expect(JSON.stringify(v)).not.toContain("Yanlış kişiye"); // gerekçe herkese açık değil
    await svc.autoIssue();
    expect(await certs("ok", "PARTICIPANT")).toHaveLength(1);
    await as("ok");
    expect((await svc.pdfData(c.id)).stamp).toBe("İPTAL EDİLDİ");
  });

  it("iptal edilenin yerine yeni numarayla belge verilebilir; eski numara geçersiz kalır", async () => {
    await as("org");
    const [old] = await certs("ok", "PARTICIPANT");
    const ex = (await svc.adminView(ids.event, { page: 1 })).exceptions.find((c) => c.userId === ids.ok && c.kind === "PARTICIPANT")!;
    const no = await svc.issueOne(ids.event, { key: ex.key, reason: "İsim düzeltildi" });
    expect(no).not.toBe(old.number);
    expect((await svc.verify(old.number)).state).toBe("revoked");
    expect((await svc.verify(no)).state).toBe("valid");
  });

  it("sonuç geri çekilince ödül belgesi iptal olur, yeni kazanan belgesini alır", async () => {
    await as("org");
    const [c] = await certs("ok", "AWARD");
    await jury.withdrawResults(ids.event, "İtiraz kabul edildi");
    expect((await svc.verify(c.number)).state).toBe("revoked");
    await award(ids.g1);
    await svc.autoIssue();
    expect(await certs("win2", "AWARD")).toHaveLength(1);
    // Ödül ilk takıma geri dönerse sistem iptali yeni belgeyi engellemez
    await jury.withdrawResults(ids.event, "İtiraz geri alındı");
    await award(ids.g0);
    await svc.autoIssue();
    expect((await certs("ok", "AWARD")).filter((x) => !x.revokedAt)).toHaveLength(1);
  });

  it("bilinmeyen ve bozuk numara ayırt edilir; sorgu sayısı sınırlıdır", async () => {
    expect((await svc.verify("GJ-2099-AAAAA-AAAAA")).state).toBe("missing");
    expect((await svc.verify("abc")).state).toBe("invalid");
    await expect((async () => { for (let i = 0; i < 45; i++) await svc.verify("abc"); })()).rejects.toThrow(/Çok fazla/);
  });
});
