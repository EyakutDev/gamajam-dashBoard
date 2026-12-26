/**
 * Duyuru ve hatırlatma akışı (gerçek PostgreSQL): rol hedefleme, planlanmış yayın, tek seferlik gönderim
 * (eşzamanlı cron), e-posta kuyruğu, okunma durumu ve hatırlatmaların tekilleştirilmesi.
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
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.0.0.2", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("duyuru ve hatırlatmalar (entegrasyon)", () => {
  type Db = typeof import("@/lib/db")["db"];
  let db: Db;
  let svc: typeof import("@/modules/announce/service");
  let rem: typeof import("@/modules/announce/reminders");
  const tag = `an${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  const as = async (k: string) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: ids[k] } });
    current = { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, systemRole: u.systemRole, isActive: true, mustChangePassword: false, githubUsername: null, avatarFileId: null };
  };
  const emailsTo = (k: string, related?: string) => db.emailMessage.count({ where: { to: `${k}.${tag}@ogr.balikesir.edu.tr`, ...(related && { relatedType: related }) } });

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    svc = await import("@/modules/announce/service");
    rem = await import("@/modules/announce/reminders");
    ids.event = (await db.event.create({ data: { slug: tag, name: "Duyuru Testi", year: 2099, description: "t", status: "PUBLISHED" } })).id;
    for (const k of ["org", "p1", "p2", "jury", "gone"]) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@ogr.balikesir.edu.tr`, firstName: k, lastName: "T" } })).id;
    await db.eventRoleAssignment.createMany({
      data: [
        { eventId: ids.event, userId: ids.org, role: "ORGANIZER" },
        { eventId: ids.event, userId: ids.p1, role: "PARTICIPANT" },
        { eventId: ids.event, userId: ids.p2, role: "PARTICIPANT" },
        { eventId: ids.event, userId: ids.jury, role: "JURY" },
        { eventId: ids.event, userId: ids.gone, role: "PARTICIPANT", revokedAt: new Date() },
      ],
    });
  });

  afterAll(async () => {
    if (!db) return;
    await db.emailMessage.deleteMany({ where: { to: { endsWith: `.${tag}@ogr.balikesir.edu.tr` } } });
    await db.event.deleteMany({ where: { id: ids.event } });
    await db.user.deleteMany({ where: { email: { endsWith: `.${tag}@ogr.balikesir.edu.tr` } } });
    await db.$disconnect();
  });

  it("yalnızca organizatör duyuru oluşturur", async () => {
    await as("p1");
    await expect(svc.createAnnouncement(ids.event, { title: "Sahte", body: "yetkisiz duyuru", audience: [], isPublic: false, sendEmail: false, postToTeams: false, pinned: false })).rejects.toThrow();
  });

  it("planlanmış duyuru zamanından önce görünmez; eşzamanlı cron'da tek kez gönderilir", async () => {
    await as("org");
    const r = await svc.createAnnouncement(ids.event, {
      title: "Açılış töreni", body: "Yarın 10:00'da Amfi-1.", audience: ["PARTICIPANT"], publishAt: new Date(Date.now() + 3600e3),
      isPublic: false, sendEmail: true, postToTeams: true, pinned: false,
    });
    expect(r.scheduled).toBe(true);
    ids.ann = r.id;
    await as("p1");
    expect(await svc.feed(ids.event)).toHaveLength(0);
    expect(await db.notification.count({ where: { dedupeKey: `ann:${r.id}` } })).toBe(0);
    await svc.dispatchDue();
    expect(await db.notification.count({ where: { dedupeKey: `ann:${r.id}` } })).toBe(0);
    // Zaman gelir; iki cron aynı anda çalışır
    await db.announcement.update({ where: { id: r.id }, data: { publishAt: new Date(Date.now() - 1000) } });
    const [a, b] = await Promise.all([svc.dispatchDue(), svc.dispatchDue()]);
    expect(a + b).toBe(1);
    const notes = await db.notification.findMany({ where: { dedupeKey: `ann:${r.id}` } });
    expect(notes.map((n) => n.userId).sort()).toEqual([ids.p1, ids.p2].sort()); // rolü iptal edilen ve jüri almaz
    expect(await db.emailMessage.count({ where: { relatedType: "Announcement", relatedId: r.id } })).toBe(2);
    const saved = await db.announcement.findUniqueOrThrow({ where: { id: r.id } });
    expect(saved.dispatchInfo).toMatchObject({ recipients: 2, emails: 2, teams: "not_configured" });
  });

  it("rol hedefleme ve okunma durumu", async () => {
    await as("jury");
    expect(await svc.feed(ids.event)).toHaveLength(0);
    await as("p1");
    const f = await svc.feed(ids.event);
    expect(f).toHaveLength(1);
    expect(f[0].isNew).toBe(true);
    expect((await svc.feed(ids.event))[0].isNew).toBe(false);
    await as("org");
    const list = await svc.listForOrganizer(ids.event);
    expect(list[0].stats).toEqual({ recipients: 2, read: 1 });
  });

  it("yayınlanmış duyuruda kitle değişmez, metin düzeltilir; anında duyuru herkese gider", async () => {
    await as("org");
    await svc.updateAnnouncement(ids.event, ids.ann, { title: "Açılış töreni (saat değişti)", body: "Yarın 11:00'de Amfi-1.", audience: ["JURY"], isPublic: false, sendEmail: false, postToTeams: false, pinned: true });
    const a = await db.announcement.findUniqueOrThrow({ where: { id: ids.ann } });
    expect(a.audience).toEqual(["PARTICIPANT"]);
    expect(a.title).toContain("saat değişti");
    expect(await db.notification.count({ where: { dedupeKey: `ann:${ids.ann}`, title: { contains: "saat değişti" } } })).toBe(2);
    const now = await svc.createAnnouncement(ids.event, { title: "Herkese", body: "Wi-Fi şifresi panoda.", audience: [], isPublic: true, sendEmail: false, postToTeams: false, pinned: false });
    expect(now.sent?.recipients).toBe(4); // org, p1, p2, jury
  });

  it("hatırlatmalar kişi başına bir kez gider", async () => {
    await db.event.update({ where: { id: ids.event }, data: { jamEnd: new Date(Date.now() + 3600e3), settings: { reminders: { trainingHoursBefore: 24, submissionHoursBefore: 3, email: true } } } });
    const t = await db.training.create({ data: { eventId: ids.event, title: "Godot temelleri", startsAt: new Date(Date.now() + 2 * 3600e3), endsAt: new Date(Date.now() + 4 * 3600e3), plannedMinutes: 120 } });
    const team = await db.team.create({ data: { eventId: ids.event, name: "Takım Test", slug: `t-${tag}` } });
    await db.teamMember.create({ data: { eventId: ids.event, teamId: team.id, userId: ids.p1, category: "PROGRAMMER" } });
    const first = await rem.runReminders();
    expect(first.training).toBeGreaterThanOrEqual(2);
    expect(first.submission).toBeGreaterThanOrEqual(1);
    const again = await Promise.all([rem.runReminders(), rem.runReminders()]);
    expect(again.every((x) => x.training === 0 && x.submission === 0)).toBe(true);
    expect(await db.notification.count({ where: { userId: ids.p1, dedupeKey: `rem:training:${t.id}` } })).toBe(1);
    expect(await emailsTo("p1", "Reminder")).toBe(2); // eğitim + teslim, birer kez
    expect(await db.notification.count({ where: { userId: ids.p2, dedupeKey: { startsWith: "rem:submit:" } } })).toBe(0); // takımı yok
  });

  it("bir etkinlikte hata çıkarsa diğerlerinin hatırlatması durmaz", async () => {
    const bozuk = await db.event.create({ data: { slug: `${tag}-bozuk`, name: "Bozuk", year: 2099, description: "test", status: "PUBLISHED", createdAt: new Date(0) } });
    await db.training.create({ data: { eventId: ids.event, title: "İkinci ders", startsAt: new Date(Date.now() + 3 * 3600e3), endsAt: new Date(Date.now() + 4 * 3600e3), plannedMinutes: 60 } });
    const gercek = db.training.findMany.bind(db.training);
    const casus = vi.spyOn(db.training, "findMany").mockImplementation(((a: { where?: { eventId?: string } }) => (a?.where?.eventId === bozuk.id ? Promise.reject(new Error("deneme hatası")) : gercek(a as never))) as never);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await rem.runReminders();
    casus.mockRestore(); log.mockRestore();
    await db.event.delete({ where: { id: bozuk.id } });
    expect(r.failed).toBeGreaterThanOrEqual(1);
    expect(await db.notification.count({ where: { userId: ids.p1, title: { contains: "İkinci ders" } } })).toBe(1);
  });

  it("Teams webhook yalnızca Microsoft adreslerine izin verir", async () => {
    const { eventSettingsSchema } = await import("@/modules/events/settings");
    expect(eventSettingsSchema.safeParse({ integrations: { teamsWebhookUrl: "https://169.254.169.254/latest" } }).success).toBe(false);
    expect(eventSettingsSchema.safeParse({ integrations: { teamsWebhookUrl: "https://prod-12.westeurope.logic.azure.com/workflows/abc" } }).success).toBe(true);
  });
});
