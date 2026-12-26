/** Hızlı arama yalnızca kişinin açabildiği kayıtları döndürür. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ jar: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { name: k, value: h.jar.get(k) } : undefined), set: (k: string, v: string) => void h.jar.set(k, v), delete: (k: string) => void h.jar.delete(k) }),
  headers: async () => new Headers({ "x-forwarded-for": "10.77.0.1" }),
}));

describe.skipIf(!/_test(\?|$)/.test(process.env.DATABASE_URL ?? ""))("hızlı arama yetkisi", () => {
  let db: typeof import("@/lib/db")["db"], ara: typeof import("@/modules/search/service")["quickSearch"], oturum: (id: string | null) => Promise<void>;
  const tag = `Zıpır${Date.now().toString(36)}`, posta = (k: string) => `${k}.${tag}@example.com`.toLowerCase();
  const u: Record<string, string> = {}, ev: Record<string, string> = {}, bolum: { f?: string; d?: string } = {};
  const gruplar = async (kisi: string | null, q = tag, e?: string) => { await oturum(kisi && u[kisi]); return (await ara(q, e)).map((x) => `${x.group}:${x.href.includes(ev.b) ? "b" : x.href.includes(ev.a) ? "a" : "-"}:${x.label}`).sort(); };

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    ({ quickSearch: ara } = await import("@/modules/search/service"));
    const { createSession } = await import("@/modules/auth/session");
    oturum = async (id) => { h.jar.clear(); if (id) await createSession(id); };
    for (const k of ["orgA", "katilimci", "juri", "uye", "admin"]) u[k] = (await db.user.create({ data: { email: posta(k), firstName: tag, lastName: k, emailVerifiedAt: new Date(), ...(k === "admin" && { systemRole: "ADMIN" as const }) } })).id;
    const f = await db.faculty.create({ data: { name: `F ${tag}`, departments: { create: { name: `B ${tag}` } } }, include: { departments: true } });
    [bolum.f, bolum.d] = [f.id, f.departments[0].id];
    for (const [i, k] of ["a", "b"].entries()) {
      const e = await db.event.create({ data: { slug: `${tag}-${k}`.toLowerCase(), name: `Etkinlik ${k}`, year: 2030, description: "x", status: "DRAFT" } });
      ev[k] = e.id;
      const t = await db.team.create({ data: { eventId: e.id, name: `${tag} takım ${k}`, slug: `t-${k}` } });
      await db.training.create({ data: { eventId: e.id, title: `${tag} eğitim ${k}`, startsAt: new Date(), endsAt: new Date(), plannedMinutes: 60 } });
      await db.application.create({ data: { eventId: e.id, email: posta(`aday${k}`), emailVerifiedAt: new Date(), firstName: tag, lastName: `Aday ${k}`, studentNo: `9${i}${Date.now()}`.slice(0, 12), phone: "0500", facultyId: f.id, departmentId: f.departments[0].id, classYear: 2, gpa: 3, category: "PROGRAMMER" } });
      await db.game.create({ data: { eventId: e.id, teamId: t.id, slug: `${tag}-oyun-${k}`.toLowerCase(), title: `${tag} oyun ${k}`, description: "x", isPublished: k === "a" } });
    }
    await db.eventRoleAssignment.createMany({ data: [{ userId: u.orgA, eventId: ev.a, role: "ORGANIZER" }, { userId: u.katilimci, eventId: ev.a, role: "PARTICIPANT" }, { userId: u.juri, eventId: ev.a, role: "JURY" }] });
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: Object.values(ev) } } });
    await db.user.deleteMany({ where: { id: { in: Object.values(u) } } });
    if (bolum.d) await db.department.delete({ where: { id: bolum.d } });
    if (bolum.f) await db.faculty.delete({ where: { id: bolum.f } });
    await db.$disconnect();
  });

  const oyun = `Oyunlar:-:${tag} oyun a`, egitim = (k: string) => `Eğitimler:${k}:${tag} eğitim ${k}`;
  const yonetim = (k: string) => [`Başvurular:${k}:${tag} Aday ${k}`, egitim(k), `Takımlar:${k}:${tag} takım ${k}`];

  it("ziyaretçi ve görevi olmayan üye yalnızca yayımlanmış oyunu görür", async () => {
    expect(await gruplar(null)).toEqual([oyun]);
    expect(await gruplar("uye")).toEqual([oyun]);
  });
  it("katılımcı eğitimi görür, başvuruları görmez; jüri ikisini de görmez", async () => {
    expect(await gruplar("katilimci")).toEqual([egitim("a"), oyun].sort());
    expect(await gruplar("juri")).toEqual([oyun]);
  });
  it("organizatör yalnızca kendi etkinliğinin kayıtlarını görür", async () => {
    expect(await gruplar("orgA")).toEqual([...yonetim("a"), oyun].sort());
  });
  it("yönetici bütün etkinlikleri ve kullanıcıları görür", async () => {
    const r = await gruplar("admin");
    for (const x of [...yonetim("a"), ...yonetim("b")]) expect(r).toContain(x);
    expect(r.filter((x) => x.startsWith("Kullanıcılar:"))).toHaveLength(5);
  });
  it("rolü kaldırılan ya da geçici şifresini değiştirmeyen kişi panel kayıtlarını göremez", async () => {
    await db.user.update({ where: { id: u.orgA }, data: { mustChangePassword: true } });
    expect(await gruplar("orgA")).toEqual([oyun]);
    await db.user.update({ where: { id: u.orgA }, data: { mustChangePassword: false } });
    await db.eventRoleAssignment.updateMany({ where: { userId: u.orgA }, data: { revokedAt: new Date() } });
    expect(await gruplar("orgA")).toEqual([oyun]);
    await db.eventRoleAssignment.updateMany({ where: { userId: u.orgA }, data: { revokedAt: null } });
  });
  it("menü sayfaları role göredir; boş aramada bulunulan etkinliğin menüsü gelir", async () => {
    expect((await gruplar("orgA", "butce")).join()).toContain("Bütçe ve sponsor");
    expect(await gruplar("katilimci", "butce")).toEqual([]);
    expect((await gruplar("katilimci", "", ev.a)).join()).toContain("Jam Pasaportu");
    expect((await gruplar("katilimci", "", ev.b)).filter((x) => x.includes(":b:"))).toEqual([]);
  });
  it("Türkçe büyük-küçük harf ve joker karakter", async () => {
    expect(await gruplar(null, tag.toLocaleUpperCase("tr-TR"))).toEqual([oyun]);
    expect(await gruplar(null, "%%")).toEqual([]);
    expect(await gruplar(null, "__")).toEqual([]);
  });
});
