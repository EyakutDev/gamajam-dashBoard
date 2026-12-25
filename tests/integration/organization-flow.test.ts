/** Bütçe, sponsor, ekipman, ikram ve organizatör görevleri (gerçek PostgreSQL): yetki, çift sayım, stok ve kapasite. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toSafeError } from "@/lib/errors";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: Record<string, unknown> | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => current, requireAdmin: async () => current }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.9", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("organizasyon (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let budget: typeof import("@/modules/organization/budget");
  let sponsors: typeof import("@/modules/organization/sponsors");
  let res: typeof import("@/modules/organization/resources");
  let meals: typeof import("@/modules/organization/meals");
  let tasks: typeof import("@/modules/organization/tasks");
  let exp: typeof import("@/modules/export/registry");
  const tag = `or${Date.now().toString(36)}`;
  const PEOPLE = ["admin", "org", "org2", "yabanci", "egitmen", "p1", "p2", "p3", "p4", "p5"] as const;
  const ids: Record<string, string> = {};
  const as = (k: (typeof PEOPLE)[number]) => { current = { id: ids[k], systemRole: k === "admin" ? "ADMIN" : "USER", firstName: k, lastName: "Soy" }; };
  const code = (p: Promise<unknown>) => p.then(() => "OK", (e) => toSafeError(e).code);
  const day = new Date("2093-05-01T09:00:00Z");
  const S = { category: "GOLD" as const, order: 0, removeLogo: false };
  const cat = async (name: string) => (await db.budgetCategory.findFirstOrThrow({ where: { eventId: ids.event, name } })).id;
  const report = async () => (await budget.getBudget(ids.event)).report;
  const line = async (name: string) => (await report()).categories.find((c) => c.name === name)!;

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    [budget, sponsors, res, meals, tasks, exp] = await Promise.all([import("@/modules/organization/budget"), import("@/modules/organization/sponsors"), import("@/modules/organization/resources"), import("@/modules/organization/meals"), import("@/modules/organization/tasks"), import("@/modules/export/registry")]);
    for (const k of PEOPLE) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: k, lastName: "Soy", ...(k === "admin" && { systemRole: "ADMIN" }) } })).id;
    const mk = (slug: string, roles: [string, "ORGANIZER" | "PARTICIPANT" | "INSTRUCTOR"][]) => db.event.create({ data: { slug, name: slug, year: 2093, description: "Sentetik", status: "PUBLISHED", phase: "JAM", roles: { create: roles.map(([u, role]) => ({ userId: ids[u], role })) } } });
    ids.event = (await mk(tag, [["org", "ORGANIZER"], ["org2", "ORGANIZER"], ["egitmen", "INSTRUCTOR"], ...["p1", "p2", "p3", "p4", "p5"].map((p) => [p, "PARTICIPANT"] as [string, "PARTICIPANT"])])).id;
    ids.other = (await mk(`${tag}-2`, [["yabanci", "ORGANIZER"]])).id;
    for (const [k, members] of [["t1", ["p1", "p2", "p3"]], ["t2", ["p4", "p5"]]] as const)
      ids[k] = (await db.team.create({ data: { eventId: ids.event, name: k, slug: k, members: { create: members.map((m) => ({ eventId: ids.event, userId: ids[m], category: "PROGRAMMER" })) } } })).id;
    ids.otherTeam = (await db.team.create({ data: { eventId: ids.other, name: "x", slug: "x" } })).id;
    as("org");
    await budget.createDefaultCategories(ids.event);
  });
  afterAll(async () => {
    if (!db) return;
    // Kategori ve kayıtlar birbirine bağlıyken etkinlik tek komutla silinebilmeli
    await db.event.deleteMany({ where: { id: { in: [ids.event, ids.other] } } });
    expect(await db.budgetItem.count({ where: { eventId: ids.event } })).toBe(0);
    await db.user.deleteMany({ where: { id: { in: PEOPLE.map((k) => ids[k]) } } });
    await db.$disconnect();
  });

  it("katılımcı, eğitmen ve başka etkinliğin organizatörü hiçbir kayda erişemez", async () => {
    const other = await db.equipment.create({ data: { eventId: ids.event, name: "Gizli" } });
    for (const who of ["p1", "egitmen", "yabanci"] as const) {
      as(who);
      const calls = [
        budget.getBudget(ids.event), budget.savePlan(ids.event, []), sponsors.listSponsors(ids.event), sponsors.saveSponsor(ids.event, null, { ...S, name: "Sızma" }), res.getResources(ids.event),
        res.allocateEquipment(ids.event, other.id, { target: `t:${ids.t1}`, quantity: 1 }), res.autoPlace(ids.event), meals.listMeals(ids.event), tasks.listOrgTasks(ids.event), tasks.saveOrgTask(ids.event, null, { title: "Sızma" }),
        exp.runExport("budget", ids.event), exp.runExport("budget-report", ids.event), exp.runExport("sponsors", ids.event),
      ];
      expect(new Set(await Promise.all(calls.map(code)))).toEqual(new Set(["FORBIDDEN"]));
    }
    // Kendi etkinliğinin yetkisiyle başka etkinliğin kaydına dokunamaz
    as("yabanci");
    await budget.createDefaultCategories(ids.other);
    expect(await code(res.allocateEquipment(ids.other, other.id, { target: `t:${ids.otherTeam}`, quantity: 1 }))).toBe("NOT_FOUND");
    expect(await code(res.saveEquipment(ids.other, other.id, { name: "Yeni ad", kind: "OTHER", quantity: 1 }))).toBe("NOT_FOUND");
    expect(await code(budget.saveItem(ids.other, null, { categoryId: await cat("Ulaşım"), description: "abc", amount: "5", date: day }))).toBe("NOT_FOUND");
    as("org");
    expect(await code(res.allocateEquipment(ids.event, other.id, { target: `t:${ids.otherTeam}`, quantity: 1 }))).toBe("NOT_FOUND");
    await res.deleteEquipment(ids.event, other.id);
  });

  it("elle gelir ve gider: otomatik kategoriye yazılamaz, kaydı olan kategori silinemez", async () => {
    as("org");
    const item = await budget.saveItem(ids.event, null, { categoryId: await cat("Ulaşım"), description: "Otobüs", amount: "1500.50", date: day, documentNo: "F-1" });
    expect(item.type).toBe("EXPENSE");
    for (const c of ["Eğitmen ve asistan ücretleri", "Yemek ve ikram", "Sponsorluk"]) expect(await code(budget.saveItem(ids.event, null, { categoryId: await cat(c), description: "Elle", amount: "1", date: day }))).toBe("BUSINESS_RULE");
    expect(await code(budget.deleteCategory(ids.event, await cat("Ulaşım")))).toBe("BUSINESS_RULE");
    expect(await code(budget.deleteCategory(ids.event, await cat("Yemek ve ikram")))).toBe("BUSINESS_RULE");
    expect(await budget.savePlan(ids.event, [{ id: await cat("Ulaşım"), name: "Ulaşım", planned: "1000" }])).toBe(1);
    expect(await line("Ulaşım")).toMatchObject({ actual: 150050, plannedCents: 100000, over: true });
    expect(await code(budget.createCategory(ids.event, { type: "EXPENSE", name: "Ulaşım" }))).toBe("CONFLICT");
  });

  it("sponsor: taahhüt ile tahsilat iki kez sayılmaz, taahhüt aşılamaz, eşzamanlı tahsilatın yalnızca biri geçer", async () => {
    as("org");
    const s = await sponsors.saveSponsor(ids.event, null, { ...S, name: "Örnek A.Ş.", cashAmount: "10000", inKindValue: "2500" });
    expect(await line("Sponsorluk")).toMatchObject({ actual: 0, pending: 1_000_000 });
    await sponsors.collectCash(ids.event, s.id, { amount: "4000", date: day });
    expect(await line("Sponsorluk")).toMatchObject({ actual: 400_000, pending: 600_000 });
    const both = await Promise.all([1, 2].map(() => code(sponsors.collectCash(ids.event, s.id, { amount: "4000", date: day }))));
    expect(both.sort()).toEqual(["BUSINESS_RULE", "OK"]);
    expect(await line("Sponsorluk")).toMatchObject({ actual: 800_000, pending: 200_000 });
    expect(await code(sponsors.saveSponsor(ids.event, s.id, { ...S, name: "Örnek A.Ş.", cashAmount: "7000" }))).toBe("BUSINESS_RULE");
    expect(await code(sponsors.deleteSponsor(ids.event, s.id))).toBe("BUSINESS_RULE");
    const b = await budget.getBudget(ids.event);
    expect(b.inKindCents).toBe(250_000);
    expect(b.report.income.actual + b.report.income.pending).toBe(1_000_000); // ayni destek nakde karışmaz
    const manual = b.rows.find((r) => r.origin === "SPONSOR" && r.status === "ACTUAL")!;
    expect(await code(budget.saveItem(ids.event, manual.id, { categoryId: await cat("Diğer gelir"), description: "kaçış", amount: "1", date: day }))).toBe("BUSINESS_RULE");
  });

  it("eğitmen maliyeti: tahmin → bekleyen hakediş → onaylı gider, hiçbir aşamada iki kez sayılmaz", async () => {
    as("org");
    const past = new Date(Date.now() - 86400e3);
    const t = await db.training.create({ data: { eventId: ids.event, title: "Unity", description: "", startsAt: past, endsAt: new Date(past.getTime() + 7200e3), plannedMinutes: 120, staff: { create: { userId: ids.egitmen, role: "INSTRUCTOR" } } } });
    expect((await budget.getBudget(ids.event)).missingRates).toHaveLength(1);
    await db.rateCard.create({ data: { eventId: ids.event, role: "INSTRUCTOR", hourlyRate: 600 } });
    expect(await line("Eğitmen ve asistan ücretleri")).toMatchObject({ actual: 0, pending: 120_000 });
    const pay = await import("@/modules/camp/payouts");
    await pay.approveDuration(t.id, { actualMinutes: 90 });
    expect(await line("Eğitmen ve asistan ücretleri")).toMatchObject({ actual: 0, pending: 90_000 });
    const p = await db.payout.findFirstOrThrow({ where: { trainingId: t.id } });
    await pay.advancePayout(ids.event, p.id, "APPROVED");
    await pay.advancePayout(ids.event, p.id, "PAID");
    expect(await line("Eğitmen ve asistan ücretleri")).toMatchObject({ actual: 90_000, pending: 0 });
  });

  it("yemek maliyeti kesinleşince gerçekleşene geçer; katılımcı maliyeti göremez", async () => {
    as("org");
    const input = { date: new Date(Date.now() + 86400e3), mealType: "LUNCH" as const, description: "Pide", headcount: 40, cost: "4000", isConfirmed: false };
    const m = await meals.saveMeal(ids.event, null, input);
    expect(await line("Yemek ve ikram")).toMatchObject({ actual: 0, pending: 400_000 });
    await meals.saveMeal(ids.event, m.id, { ...input, isConfirmed: true });
    expect(await line("Yemek ve ikram")).toMatchObject({ actual: 400_000, pending: 0 });
    as("p1");
    const seen = await meals.mealProgram(ids.event);
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0]).sort()).toEqual(["date", "description", "id", "location", "mealType"]);
    as("yabanci");
    expect(await code(meals.mealProgram(ids.event))).toBe("FORBIDDEN");
  });

  it("ekipman: aynı anda iki tahsis stoku aşamaz; kısmi iade ve geçmiş doğru tutulur", async () => {
    as("org");
    const e = await res.saveEquipment(ids.event, null, { name: "Dizüstü", kind: "COMPUTER", quantity: 5 });
    const r = await Promise.all([code(res.allocateEquipment(ids.event, e.id, { target: `t:${ids.t1}`, quantity: 3 })), code(res.allocateEquipment(ids.event, e.id, { target: `t:${ids.t2}`, quantity: 3 }))]);
    expect(r.sort()).toEqual(["BUSINESS_RULE", "OK"]);
    expect(await code(res.saveEquipment(ids.event, e.id, { name: "Dizüstü", kind: "COMPUTER", quantity: 2 }))).toBe("BUSINESS_RULE");
    expect(await code(res.deleteEquipment(ids.event, e.id))).toBe("BUSINESS_RULE");
    const a = await db.equipmentAllocation.findFirstOrThrow({ where: { equipmentId: e.id } });
    await res.returnEquipment(ids.event, a.id, 1);
    let row = (await res.getResources(ids.event)).equipment.find((x) => x.id === e.id)!;
    expect(row).toMatchObject({ out: 2, available: 3, returned: 1 });
    const twice = await Promise.all([1, 2].map(() => code(res.returnEquipment(ids.event, a.id))));
    expect(twice.sort()).toEqual(["BUSINESS_RULE", "OK"]);
    row = (await res.getResources(ids.event)).equipment.find((x) => x.id === e.id)!;
    expect(row).toMatchObject({ out: 0, available: 5, returned: 2 });
    const notified = await db.notification.count({ where: { userId: a.teamId === ids.t1 ? ids.p1 : ids.p4, title: "Takımınıza ekipman ayrıldı" } });
    expect(notified).toBe(1);
    await res.saveEquipment(ids.event, null, { name: "Projeksiyon", kind: "AV", quantity: 1, serialNo: "SN-1" });
    expect(await code(res.saveEquipment(ids.event, null, { name: "Projeksiyon 2", kind: "AV", quantity: 1, serialNo: "SN-1" }))).toBe("CONFLICT");
    await expect(db.equipmentAllocation.create({ data: { equipmentId: e.id } })).rejects.toThrow(); // hedefsiz tahsis veritabanında da yasak
  });

  it("çalışma alanı kapasitesi kişi sayısıyla denetlenir; takım yerini ve ekipmanını görür", async () => {
    as("org");
    await res.saveWorkspace(ids.event, null, { name: "Lab", capacity: 4 });
    await res.saveWorkspace(ids.event, null, { name: "Masa", capacity: 2 });
    const w = Object.fromEntries((await res.getResources(ids.event)).workspaces.map((x) => [x.name, x.id]));
    const both = await Promise.all([code(res.assignWorkspace(ids.event, ids.t1, w.Lab)), code(res.assignWorkspace(ids.event, ids.t2, w.Lab))]);
    expect(both.sort()).toEqual(["BUSINESS_RULE", "OK"]);
    for (const t of [ids.t1, ids.t2]) await res.assignWorkspace(ids.event, t, null);
    expect(await code(res.assignWorkspace(ids.event, ids.otherTeam, w.Lab))).toBe("NOT_FOUND");
    expect(await res.autoPlace(ids.event)).toEqual({ placed: 2, left: [] });
    expect((await res.teamResources(ids.t1)).workspace).toBe("Lab");
    expect((await res.teamResources(ids.t2)).workspace).toBe("Masa");
    expect(await code(res.deleteWorkspace(ids.event, w.Lab))).toBe("BUSINESS_RULE");
    expect(await code(res.saveWorkspace(ids.event, w.Lab, { name: "Lab", capacity: 2 }))).toBe("BUSINESS_RULE");
  });

  it("görev yalnızca organizatöre atanır, bildirilir, bir kez hatırlatılır; rolü kalkanın görevi boşa düşer", async () => {
    as("org");
    expect(await code(tasks.saveOrgTask(ids.event, null, { title: "Afiş", assigneeId: ids.p1 }))).toBe("BUSINESS_RULE");
    expect(await code(tasks.saveOrgTask(ids.event, null, { title: "Afiş", assigneeId: ids.yabanci }))).toBe("BUSINESS_RULE");
    const t = await tasks.saveOrgTask(ids.event, null, { title: "Afiş bas", assigneeId: ids.org2, dueAt: new Date(Date.now() + 3600e3) });
    expect(await db.notification.count({ where: { userId: ids.org2, type: "task" } })).toBe(1);
    const { runReminders } = await import("@/modules/announce/reminders");
    await runReminders(); await runReminders();
    expect(await db.notification.count({ where: { userId: ids.org2, type: "reminder", title: { contains: "Afiş bas" } } })).toBe(1);
    expect(await db.notification.count({ where: { userId: ids.org, type: "reminder", title: { contains: "Afiş bas" } } })).toBe(0);
    await tasks.setOrgTaskStatus(ids.event, t.id, "DONE");
    expect((await db.organizerTask.findUniqueOrThrow({ where: { id: t.id } })).completedAt).not.toBeNull();
    await tasks.setOrgTaskStatus(ids.event, t.id, "DOING");
    const { revokeRole } = await import("@/modules/staff/service");
    const role = await db.eventRoleAssignment.findFirstOrThrow({ where: { eventId: ids.event, userId: ids.org2, role: "ORGANIZER" } });
    await revokeRole(ids.event, role.id, "Görev değişikliği");
    expect((await db.organizerTask.findUniqueOrThrow({ where: { id: t.id } })).assigneeId).toBeNull();
  });

  it("dışa aktarma raporla aynı toplamı verir ve denetim kaydına yazılır", async () => {
    as("org");
    const r = await report();
    const d = await exp.runExport("budget-report", ids.event);
    const rows = d.rows as { name: string; type: string; actual: number }[];
    expect(rows.filter((x) => x.name === "TOPLAM").map((x) => x.actual)).toEqual([r.income.actual, r.expense.actual]);
    const all = (await exp.runExport("budget", ids.event)).rows as { type: string; status: string; cents: number }[];
    expect(all.filter((x) => x.type === "EXPENSE" && x.status === "ACTUAL").reduce((a, x) => a + x.cents, 0)).toBe(r.expense.actual);
    expect(await db.auditLog.count({ where: { eventId: ids.event, action: "export" } })).toBeGreaterThanOrEqual(2);
  });

  it("arşivde sponsor bilgisi kilitli, tahsilat ve ödeme kayıtları açıktır; yeni etkinlik planı devralır ama kayıtları almaz", async () => {
    as("org");
    const s = await sponsors.saveSponsor(ids.event, null, { ...S, name: "Geç Ödeyen", cashAmount: "500" });
    await db.event.update({ where: { id: ids.event }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    expect(await code(sponsors.saveSponsor(ids.event, s.id, { ...S, name: "Değişti", cashAmount: "500" }))).toBe("BUSINESS_RULE");
    expect(await code(sponsors.collectCash(ids.event, s.id, { amount: "500", date: day }))).toBe("OK");
    as("admin");
    const { createEvent } = await import("@/modules/events/service");
    const copy = await createEvent({ name: `${tag} kopya`, year: 2094, description: "Sentetik" } as Parameters<typeof createEvent>[0], ids.event);
    const cats = await db.budgetCategory.findMany({ where: { eventId: copy.id } });
    expect(cats).toHaveLength(10);
    expect(cats.find((c) => c.name === "Ulaşım")!.planned.toString()).toBe("1000");
    expect(await db.budgetItem.count({ where: { eventId: copy.id } })).toBe(0);
    expect(await db.sponsor.count({ where: { eventId: copy.id } })).toBe(0);
    await db.event.delete({ where: { id: copy.id } });
  });
});
