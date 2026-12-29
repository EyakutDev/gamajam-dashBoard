/** Arşiv ve gizlilik (gerçek PostgreSQL): kişisel veri sızmaz, arşiv kilitlidir, saklama süreleri gerçekten uygulanır. */
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toSafeError } from "@/lib/errors";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: Record<string, unknown> | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => current, requireAdmin: async () => current }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.5", userAgent: "vitest" }) }));

const DAY = 864e5;
const ago = (d: number) => new Date(Date.now() - d * DAY);

describe.skipIf(!enabled)("arşiv ve gizlilik (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let arc: typeof import("@/modules/archive/service");
  let ret: typeof import("@/modules/privacy/retention");
  let storage: typeof import("@/modules/files/storage");
  const tag = `ar${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  const events: string[] = [];
  const user = async (k: string, extra = {}) => (ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: k, lastName: `Soy${tag}`, phone: "05550001122", ...extra } })).id);
  const app = async (eventId: string, n: number, extra = {}) =>
    db.application.create({ data: { eventId, email: `a${n}.${tag}@example.com`, firstName: "Gizli", lastName: "Aday", studentNo: `${tag}${n}`, phone: "05559998877", facultyId: ids.fac, departmentId: ids.dep, classYear: 2, gpa: 3.21, category: "DESIGNER", status: "REJECTED", emailVerifiedAt: new Date(), motivation: "özel metin", ...extra } });
  const file = async (n: number, createdAt = new Date()) => {
    const key = `transcript/test/${tag}${n}/t.pdf`;
    await storage.putObject("PRIVATE", key, new Uint8Array([1, 2]), "application/pdf");
    return db.fileObject.create({ data: { key, visibility: "PRIVATE", purpose: "TRANSCRIPT", status: "READY", originalName: "t.pdf", mimeType: "application/pdf", size: 2, createdAt } });
  };

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    arc = await import("@/modules/archive/service");
    ret = await import("@/modules/privacy/retention");
    storage = await import("@/modules/files/storage");
    await user("admin", { systemRole: "ADMIN" });
    for (const k of ["org", "late", "uye"]) await user(k);
    current = { id: ids.admin, systemRole: "ADMIN" };
    ids.fac = (await db.faculty.create({ data: { name: `F ${tag}` } })).id;
    ids.dep = (await db.department.create({ data: { facultyId: ids.fac, name: "Bilgisayar" } })).id;
    const e = await db.event.create({
      data: {
        slug: tag, name: `Arşiv ${tag}`, year: 2091, description: "Sentetik", status: "PUBLISHED", phase: "COMPLETED", contactEmail: `iletisim.${tag}@example.com`, resultsAt: ago(1), jamEnd: ago(3),
        jamTheme: { create: { title: `Gölge ${tag}`, revealAt: ago(5) } },
        sponsors: { create: { name: "Sentetik A.Ş.", cashAmount: 98765 } },
        roles: { create: { userId: ids.org, role: "ORGANIZER" } },
      },
    });
    ids.event = e.id; events.push(e.id);
    ids.team = (await db.team.create({ data: { eventId: e.id, name: "Takım Bir", slug: "bir", members: { create: { eventId: e.id, userId: ids.uye, category: "DESIGNER" } } } })).id;
    ids.game = (await db.game.create({ data: { eventId: e.id, teamId: ids.team, slug: `${tag}-g`, title: "Yayımsız Oyun", description: "x" } })).id;
    ids.cat = (await db.awardCategory.create({ data: { eventId: e.id, name: "Genel", awards: { create: { gameId: ids.game, place: 1, score: 87.654 } } } })).id;
    await app(e.id, 1);
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: events } } });
    await db.certificate.deleteMany({ where: { number: tag } });
    await db.user.deleteMany({ where: { id: { in: [ids.admin, ids.org, ids.late, ids.uye].filter(Boolean) } } });
    await db.department.deleteMany({ where: { id: ids.dep } });
    await db.faculty.deleteMany({ where: { id: ids.fac } });
    await db.fileObject.deleteMany({ where: { key: { contains: tag } } });
    await db.$disconnect();
  });

  it("arşiv verisi kişisel ve gizli alan içermez, yayımlanmamış oyunu göstermez", async () => {
    const a = (await arc.getArchive(tag))!;
    const json = JSON.stringify(a);
    for (const leak of ["@example.com", "0555", "3.21", "98765", "87.654", "özel metin", "Aday", "Yayımsız Oyun"]) expect(json).not.toContain(leak);
    expect(a.teams[0].members[0].name).toContain("uye");
    expect(a.people.organizers).toHaveLength(1);
    expect(a.awards).toEqual([]);
    expect(a.stats).toMatchObject({ applied: 1, accepted: 0, departments: [{ label: "Diğer", n: 1 }] });
  });

  it("ödüller ve jam teması kendi açıklanma anından önce sızmaz; taslak ve süren etkinlik arşivde yoktur", async () => {
    await db.game.update({ where: { id: ids.game }, data: { isPublished: true } });
    await db.event.update({ where: { id: ids.event }, data: { resultsAt: new Date(Date.now() + DAY) } });
    await db.jamTheme.update({ where: { eventId: ids.event }, data: { revealAt: new Date(Date.now() + DAY) } });
    const a = (await arc.getArchive(tag))!;
    expect([a.awards, a.jamTheme]).toEqual([[], null]);
    expect((await arc.listArchive({ q: `Gölge ${tag}` })).total).toBe(0);
    await db.event.update({ where: { id: ids.event }, data: { resultsAt: ago(1) } });
    await db.jamTheme.update({ where: { eventId: ids.event }, data: { revealAt: ago(5) } });
    expect((await arc.getArchive(tag))!.awards[0].awards[0].game.title).toBe("Yayımsız Oyun");
    expect((await arc.listArchive({ q: `gölge ${tag}`, year: 2091 })).total).toBe(1);
    expect((await arc.listArchive({ q: tag, year: 2090 })).total).toBe(0);
    for (const data of [{ status: "DRAFT" }, { phase: "JUDGING" }] as const) {
      await db.event.update({ where: { id: ids.event }, data });
      expect(await arc.getArchive(tag)).toBeNull();
      await db.event.update({ where: { id: ids.event }, data: { status: "PUBLISHED", phase: "COMPLETED" } });
    }
  });

  it("arşivlenince kayıtlar veritabanında kilitlenir ve sonraki yetki değişikliği kadroyu değiştirmez", async () => {
    await db.event.update({ where: { id: ids.event }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    const before = await arc.getArchive(tag);
    const tries = [
      () => db.event.update({ where: { id: ids.event }, data: { name: "Değişti" } }),
      () => db.team.update({ where: { id: ids.team }, data: { name: "Değişti" } }),
      () => db.teamMember.deleteMany({ where: { teamId: ids.team } }),
      () => db.game.update({ where: { id: ids.game }, data: { title: "Değişti" } }),
      () => db.award.deleteMany({ where: { categoryId: ids.cat } }),
      () => db.sponsor.create({ data: { eventId: ids.event, name: "Yeni" } }),
      () => db.eventTheme.create({ data: { eventId: ids.event, version: 9, createdById: ids.admin } }),
    ];
    for (const t of tries) {
      const err = await t().then(() => null, (e: unknown) => e);
      expect(err).not.toBeNull();
      expect(toSafeError(err).message).toBe("Arşivlenmiş etkinliğin kayıtları değiştirilemez.");
    }
    await db.eventRoleAssignment.create({ data: { eventId: ids.event, userId: ids.late, role: "ORGANIZER", createdAt: new Date(Date.now() + 1000) } });
    await db.eventRoleAssignment.updateMany({ where: { eventId: ids.event, userId: ids.org }, data: { revokedAt: new Date(Date.now() + 1000) } });
    expect(await arc.getArchive(tag)).toEqual(before);
  });

  it("saklama işi yalnızca süresi dolanları siler", async () => {
    const mk = async (k: string, end: Date) => { const e = await db.event.create({ data: { slug: `${tag}-${k}`, name: k, year: 2080, description: "x", status: "ARCHIVED", phase: "COMPLETED", resultsAt: end, archivedAt: end } }); events.push(e.id); return e.id; };
    const [y3, m7, m1] = [await mk("y3", ago(1100)), await mk("m7", ago(210)), await mk("m1", ago(30))];
    const f = [await file(10), await file(11), await file(12), await file(13, ago(3)), await file(14)];
    const a3 = await app(y3, 10, { transcriptFileId: f[0].id, userId: ids.uye });
    const a7 = await app(m7, 11, { transcriptFileId: f[1].id });
    const a1 = await app(m1, 12, { transcriptFileId: f[2].id });
    const un = await app(m1, 13, { status: "PENDING_VERIFICATION", emailVerifiedAt: null, createdAt: ago(8) });
    const un2 = await app(m1, 14, { status: "PENDING_VERIFICATION", emailVerifiedAt: null, createdAt: ago(6) });
    // İş her seferinde sınırlı sayıda dosya siler; önceki koşulardan kalanlar bitene kadar yinelenir
    for (let i = 0; i < 20; i++) { const r = await ret.runRetention(); if (!r.orphans && !r.transcripts) break; }
    const left = (await db.fileObject.findMany({ where: { key: { contains: tag } }, select: { id: true } })).map((x) => x.id).sort();
    expect(left).toEqual([f[2].id, f[4].id].sort());
    expect(existsSync(storage.localDriver.path("PRIVATE", f[1].key))).toBe(false);
    const get = (id: string) => db.application.findUnique({ where: { id } });
    expect(await get(a3.id)).toMatchObject({ firstName: "Silinmiş", phone: "", motivation: null, userId: null, classYear: 2, status: "REJECTED", departmentId: ids.dep });
    expect((await get(a3.id))!.email).not.toContain(tag);
    expect(await get(a7.id)).toMatchObject({ firstName: "Gizli", transcriptFileId: null, anonymizedAt: null });
    expect(await get(a1.id)).toMatchObject({ firstName: "Gizli", transcriptFileId: f[2].id });
    expect(await get(un.id)).toBeNull();
    expect(await get(un2.id)).not.toBeNull();
  });

  it("silme talebi adı arşivden de kaldırır, belgeyi iptal eder, takım kaydını korur", async () => {
    await db.certificate.create({ data: { number: tag, eventId: ids.event, userId: ids.uye, kind: "PARTICIPANT", title: "Belge", body: `uye Soy${tag}`, holderName: `uye Soy${tag}` } });
    await ret.eraseUser(ids.uye, "Kendi talebi");
    const a = (await arc.getArchive(tag))!;
    expect(JSON.stringify(a)).not.toContain("uye");
    expect(a.teams[0].members[0].name).toBe("Silinmiş Kullanıcı");
    const c = await db.certificate.findUniqueOrThrow({ where: { number: tag } });
    expect(c.revokedAt).not.toBeNull();
    expect(c.holderName + c.body).not.toContain(tag);
    expect(await db.user.findUnique({ where: { id: ids.uye } })).toMatchObject({ isActive: false, phone: null, passwordHash: null });
    await expect(ret.eraseUser(ids.admin, "x")).rejects.toThrow("Kendi hesabınızı");
  });
});
