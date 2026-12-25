/** Denetim kaydı (gerçek PostgreSQL): değiştirilemezlik, yetki, etkinlikler arası sızıntı, gizli içerik, süzgeç ve dosya. */
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { forbidden, toSafeError } from "@/lib/errors";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: { id: string; systemRole: string } | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => current, requireAdmin: async () => { if (current?.systemRole !== "ADMIN") throw forbidden(); return current; } }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.6", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("denetim kaydı (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let audit: (typeof import("@/lib/audit"))["audit"];
  let svc: typeof import("@/modules/audit/service");
  let route: typeof import("@/app/api/denetim/route");
  const tag = `dn${Date.now().toString(36)}`;
  const PEOPLE = ["admin", "org", "yabanci", "jury", "part"] as const;
  const ids: Record<string, string> = {};
  const as = (k: (typeof PEOPLE)[number]) => { current = { id: ids[k], systemRole: k === "admin" ? "ADMIN" : "USER" }; };
  const code = (x: Promise<unknown>) => x.then(() => "OK", (e) => toSafeError(e).code);
  const get = (q: string) => route.GET(new NextRequest(`http://localhost/api/denetim?${q}`));

  beforeAll(async () => {
    ({ db } = await import("@/lib/db")); ({ audit } = await import("@/lib/audit"));
    [svc, route] = await Promise.all([import("@/modules/audit/service"), import("@/app/api/denetim/route")]);
    for (const k of PEOPLE) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: `${k}${tag}`, lastName: "Soy", ...(k === "admin" && { systemRole: "ADMIN" }) } })).id;
    const mk = (slug: string, org: string) => db.event.create({ data: { slug, name: slug, year: 2091, description: "Sentetik", status: "PUBLISHED", roles: { create: [{ userId: org, role: "ORGANIZER" }, ...(org === ids.org ? [{ userId: ids.jury, role: "JURY" as const }, { userId: ids.part, role: "PARTICIPANT" as const }] : [])] } } });
    ids.event = (await mk(tag, ids.org)).id; ids.other = (await mk(`${tag}-b`, ids.yabanci)).id;
    ids.team = (await db.team.create({ data: { eventId: ids.event, name: "Takım Fener", slug: "fener" } })).id;
    await audit({ actorId: ids.org, eventId: ids.event, action: "teams.move", entityType: "TeamMember", entityId: ids.part, before: { teamId: null }, after: { teamId: ids.team }, reason: "Kişi istedi", ip: "1.2.3.4" });
    await audit({ actorId: ids.org, eventId: ids.event, action: "review.submit", entityType: "Application", entityId: "yok", after: { total: 77 } });
    await audit({ actorId: ids.part, eventId: ids.event, action: "creative.save", entityType: "CreativeInput", entityId: `${ids.event}:${ids.part}`, after: { filled: 3 } });
    await audit({ actorId: ids.yabanci, eventId: ids.other, action: "event.phase", entityType: "Event", entityId: ids.other, before: { phase: "APPLICATION" }, after: { phase: "JAM" } });
    await audit({ actorId: ids.org, action: "auth.login", entityType: "User", entityId: ids.org, ip: "1.2.3.4" });
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: [ids.event, ids.other] } } });
    await db.user.deleteMany({ where: { id: { in: PEOPLE.map((k) => ids[k]) } } });
    await db.$disconnect();
  });

  it("kayıt silinemez, değiştirilemez; kişisel alan yalnızca boşaltılabilir", async () => {
    const r = await db.auditLog.findFirstOrThrow({ where: { eventId: ids.event, action: "teams.move" } });
    const at = { where: { id: r.id } };
    await expect(db.auditLog.delete(at)).rejects.toThrow();
    await expect(db.auditLog.deleteMany({ where: { eventId: ids.event } })).rejects.toThrow();
    for (const data of [{ action: "x" }, { reason: "başka" }, { actorId: ids.yabanci }, { createdAt: new Date(0) }, { eventId: null }, { entityId: "x" }, { after: { teamId: "x" } }, { ip: "9.9.9.9" }]) await expect(db.auditLog.update({ ...at, data }), JSON.stringify(data)).rejects.toThrow();
    const x = await db.auditLog.findFirstOrThrow({ where: { actorId: ids.org, action: "auth.login" } });
    expect((await db.auditLog.update({ where: { id: x.id }, data: { ip: null } })).ip).toBeNull();
    await expect(db.auditLog.update({ where: { id: x.id }, data: { ip: "9.9.9.9" } })).rejects.toThrow();
  });

  it("yalnızca o etkinliğin organizatörü ve sistem yöneticisi görür", async () => {
    for (const k of ["part", "jury", "yabanci"] as const) { as(k); expect(await code(svc.listAudit(ids.event, {}))).toBe("FORBIDDEN"); expect((await get(`eventId=${ids.event}`)).status).toBe(403); }
    as("org");
    expect(await code(svc.listAudit(null, {}))).toBe("FORBIDDEN");
    expect((await get("format=csv")).status).toBe(403);
    expect(await code(svc.auditEvents())).toBe("FORBIDDEN");
  });

  it("organizatör başka etkinliği, hesap kayıtlarını ve IP adresini görmez; adlar okunur", async () => {
    as("org");
    const { rows, total } = await svc.listAudit(ids.event, { etkinlik: ids.other });
    expect(total).toBe(3);
    expect(rows.every((r) => r.ip === null && r.event === null)).toBe(true);
    const move = rows.find((r) => r.action === "teams.move")!;
    expect(move).toMatchObject({ label: "Kişinin takımı değiştirildi", important: true, target: `part${tag} Soy`, reason: "Kişi istedi", changes: [{ field: "Takım", from: null, to: "Takım Fener" }] });
    expect(await svc.listAudit(ids.event, { kayit: `Event:${ids.other}` })).toMatchObject({ total: 0 });
  });

  it("değerlendirme puanı ne ekranda ne dosyada görünür", async () => {
    as("org");
    const { rows } = await svc.listAudit(ids.event, { konu: "basvuru" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hidden: true, changes: [] });
    expect(await (await get(`eventId=${ids.event}&format=csv&konu=basvuru`)).text()).not.toContain("77");
  });

  it("süzgeçler: kişi, önem, gün ve tek kaydın geçmişi; organizatör e-postayla arayamaz", async () => {
    as("org");
    const n = async (f: Parameters<typeof svc.listAudit>[1]) => (await svc.listAudit(ids.event, f)).rows.map((r) => r.action);
    expect(await n({ kisi: `part${tag} soy` })).toEqual(["creative.save"]);
    expect(await n({ kisi: `part.${tag}@example.com` })).toEqual([]);
    expect(await n({ onemli: "1", konu: "jam" })).toEqual(["teams.move"]);
    expect(await n({ kayit: `TeamMember:${ids.part}` })).toEqual(["teams.move"]);
    const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
    expect(await n({ bas: "2000-01-01", bit: "2000-01-02" })).toEqual([]);
    expect((await n({ bas: today, bit: today })).length).toBeGreaterThanOrEqual(3);
    expect(svc.auditFilterSchema.parse({ konu: "x", bas: "2026-99-99", bit: "'; drop", kayit: "a" })).toEqual({});
  });

  it("sistem yöneticisi hepsini görür; dosya indirmek de kayda geçer", async () => {
    as("admin");
    const { rows } = await svc.listAudit(null, { kisi: `org.${tag}@example.com` });
    expect(rows.map((r) => r.action)).toContain("auth.login");
    expect((await svc.listAudit(null, { etkinlik: ids.other })).rows[0]).toMatchObject({ event: `${tag}-b 2091`, changes: [{ field: "Aşama", from: "Başvuru", to: "Jam" }] });
    expect((await svc.listAudit(null, { etkinlik: "sistem", kisi: `org${tag}` })).rows.every((r) => r.event === "Etkinlik dışı")).toBe(true);
    const csv = await (await get(`format=csv&etkinlik=${ids.other}`)).text();
    expect(csv).toContain("Aşama: Başvuru → Jam");
    expect(await db.auditLog.count({ where: { actorId: ids.admin, action: "export", entityType: "System" } })).toBe(1);
  });

  it("Teams bağlantısı kayda yazılmaz; kişi silinince gerekçe metni de boşalır", async () => {
    await audit({ actorId: ids.org, eventId: ids.event, action: "event.settings", entityType: "Event", entityId: ids.event, after: { integrations: { teamsWebhookUrl: "https://gizli.logic.azure.com/abc" } } });
    expect(JSON.stringify((await db.auditLog.findFirstOrThrow({ where: { eventId: ids.event, action: "event.settings" } })).after)).not.toContain("azure");
    as("admin");
    const { eraseUser } = await import("@/modules/privacy/retention");
    await eraseUser(ids.part, "Kişinin talebi");
    const r = await db.auditLog.findFirstOrThrow({ where: { eventId: ids.event, action: "teams.move" } });
    expect(r.reason).toBeNull();
    expect((await svc.listAudit(null, { kayit: `TeamMember:${ids.part}` })).rows[0].target).toBe("Silinmiş Kullanıcı");
  });
});
