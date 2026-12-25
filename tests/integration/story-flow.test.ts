/** Hikâyeli başvuru (gerçek PostgreSQL): durak denetimi, tema sürümünde saklanan metinler, virgüllü not. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { defaultStory } from "@/modules/story/content";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: Record<string, unknown> | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => { if (!current) throw new Error("Giriş gerekli"); return current; }, requireAdmin: async () => current }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.6", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("hikâye (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let ev: typeof import("@/modules/events/service");
  let app: typeof import("@/modules/applications/public");
  const tag = `st${Date.now().toString(36)}`;
  const made: string[] = [];
  let admin = "", eventId = "", slug = "";
  const basics = (name: string) => ({ name, year: 2098, description: "Entegrasyon testi için sentetik etkinlik.", quotaProgrammer: 16, quotaDesigner: 8 });
  const theme = { primaryColor: "#C4452B", accentColor: "#F2B134", backgroundColor: "#F4EFDC", textColor: "#1B2C25", headingFont: "Jersey 10", bodyFont: "Inter", homeLayout: [{ key: "faq", visible: true }, { key: "hero", visible: false }] } as const;

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    ev = await import("@/modules/events/service");
    app = await import("@/modules/applications/public");
    const u = await db.user.create({ data: { email: `adm.${tag}@example.com`, firstName: "Adm", lastName: "Test", systemRole: "ADMIN" } });
    admin = u.id;
    current = { ...u, isActive: true };
    const e = await ev.createEvent(ev.eventBasicsSchema.parse(basics(`Hikaye ${tag}`)));
    eventId = e.id; slug = e.slug; made.push(e.id);
    await db.event.update({ where: { id: eventId }, data: { status: "PUBLISHED", phase: "APPLICATION" } });
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: made } } });
    await db.user.delete({ where: { id: admin } });
    await db.$disconnect();
  });

  it("yeni etkinlik metinlerin tamamını kendi temasında saklar", async () => {
    const e = await db.event.findUniqueOrThrow({ where: { id: eventId }, include: { activeTheme: true } });
    expect(e.activeTheme!.story).toEqual(defaultStory());
  });

  it("metin değişikliği yeni sürüm açar, eski sürüm aynı kalır; kopya etkinlik metinleri devralır", async () => {
    const story = defaultStory();
    story.town = "Kodova"; story.texts.fix = "Peki.";
    const parsed = ev.themeSchema.parse({ ...theme, story });
    await ev.saveThemeVersion(eventId, parsed as never);
    const v = await db.eventTheme.findMany({ where: { eventId }, orderBy: { version: "asc" } });
    expect(v.map((x) => (x.story as { town: string }).town)).toEqual(["Pikselköy", "Kodova"]);
    const copy = await ev.createEvent(ev.eventBasicsSchema.parse(basics(`Kopya ${tag}`)), eventId);
    made.push(copy.id);
    const c = await db.eventTheme.findFirstOrThrow({ where: { eventId: copy.id } });
    expect(c.story).toEqual(story);
    // Okunmayan renk çifti kaydedilemez
    expect(ev.themeSchema.safeParse({ ...theme, textColor: "#C9C2A6", story }).success).toBe(false);
  });

  it("durak denetimi yalnızca istenen alanları, gönderimdeki kurallarla bildirir ve kayıt oluşturmaz", async () => {
    current = null;
    const errs = await app.checkApplicationFields(slug, { firstName: "Şule", email: "x@gmail.com" }, ["firstName", "email", "studentNo", "kvkk"]);
    expect(Object.keys(errs).sort()).toEqual(["email", "kvkk", "studentNo"]);
    expect(await app.checkApplicationFields(slug, { category: "DESIGNER" }, ["category"])).toEqual({});
    expect(await db.application.count({ where: { eventId } })).toBe(0);
  });

  it("GitHub yalnızca profil bağlantısı olarak alınır; katılma nedeni en az 30 karakterdir", async () => {
    const check = (k: string, v?: string) => app.checkApplicationFields(slug, v === undefined ? {} : { [k]: v }, [k]);
    for (const good of ["https://github.com/Ada-L", "github.com/ada", "https://www.github.com/ada/?tab=repositories"]) expect(await check("githubUsername", good)).toEqual({});
    for (const bad of ["ada", "@ada", "https://github.com/ada/oyun", "https://gitlab.com/ada", "https://github.com.kotu.example/ada", "https://github.com/"]) expect((await check("githubUsername", bad)).githubUsername, bad).toBeTruthy();
    expect(await check("githubUsername")).toEqual({});
    expect((await check("motivation", "a".repeat(29))).motivation).toBeTruthy();
    expect((await check("motivation", ` ${"a".repeat(29)} `)).motivation).toBeTruthy();
    expect(await check("motivation", "a".repeat(30))).toEqual({});
    expect((await check("motivation")).motivation).toBeTruthy();
    const parsed = app.buildApplicationSchema(await app.getApplyContext(slug), "update").safeParse({ firstName: "Ada", lastName: "Test", phone: "05555555555", facultyId: "x", departmentId: "y", classYear: 2, gpa: "3,1", category: "DESIGNER", githubUsername: "https://github.com/ada", motivation: "a".repeat(30) });
    expect(parsed.success && parsed.data.githubUsername).toBe("ada");
  });

  it("not ortalamasında virgül ve nokta kabul edilir", async () => {
    const gpa = (v: string) => app.checkApplicationFields(slug, { gpa: v }, ["gpa"]);
    expect(await gpa("3,20")).toEqual({});
    expect(await gpa("3.20")).toEqual({});
    expect((await gpa("4,5")).gpa).toBeTruthy();
    expect((await gpa("abc")).gpa).toBeTruthy();
    expect((await app.checkApplicationFields(slug, {}, ["gpa"])).gpa).toBeTruthy();
  });
});
