/** Raporlar (gerçek PostgreSQL): sayıların doğruluğu, yetki, süzgeç ve çıktıların ekranla aynı olması. */
import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toSafeError } from "@/lib/errors";
import type { Report } from "@/modules/reports/model";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: Record<string, unknown> | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => current, requireAdmin: async () => current }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.9", userAgent: "vitest" }) }));

describe.skipIf(!enabled)("raporlar (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let svc: typeof import("@/modules/reports/service");
  let route: typeof import("@/app/api/report/[kind]/route");
  const tag = `rp${Date.now().toString(36)}`;
  const PEOPLE = ["admin", "org", "yabanci", "egitmen", "juri", "p1", "p2", "p3"] as const;
  const KINDS = ["basvuru", "egitim", "hakedis", "jam", "butce", "karsilastirma"] as const;
  const ids: Record<string, string> = {};
  const as = (k: (typeof PEOPLE)[number]) => { current = { id: ids[k], systemRole: k === "admin" ? "ADMIN" : "USER", firstName: k, lastName: "Soy" }; };
  const code = (x: Promise<unknown>) => x.then(() => "OK", (e) => toSafeError(e).code);
  const sec = (r: Report, id: string) => r.sections.find((s) => s.id === id)!;
  const cell = (r: Report, id: string, first: string, header: string) => { const s = sec(r, id); return s.rows.find((x) => String(x.cells[0]).startsWith(first))!.cells[s.cols.findIndex((c) => c.header === header)]; };
  const get = (kind: string, q: string) => route.GET(new NextRequest(`http://localhost/api/report/${kind}?${q}`), { params: Promise.resolve({ kind }) });

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    [svc, route] = await Promise.all([import("@/modules/reports/service"), import("@/app/api/report/[kind]/route")]);
    for (const k of PEOPLE) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: k, lastName: "Soy", ...(k === "admin" && { systemRole: "ADMIN" }) } })).id;
    const mk = (slug: string, year: number, createdAt: string, roles: [string, "ORGANIZER" | "PARTICIPANT" | "INSTRUCTOR" | "JURY"][]) => db.event.create({ data: { slug, name: slug, year, createdAt: new Date(createdAt), description: "Sentetik", status: "PUBLISHED", phase: "JUDGING", roles: { create: roles.map(([u, role]) => ({ userId: ids[u], role })) } } });
    ids.old = (await mk(`${tag}-eski`, 2089, "2020-01-01", [["org", "ORGANIZER"], ["p1", "PARTICIPANT"]])).id;
    ids.foreign = (await mk(`${tag}-yabanci`, 2089, "2020-02-01", [["yabanci", "ORGANIZER"]])).id;
    ids.event = (await mk(tag, 2090, "2021-01-01", [["org", "ORGANIZER"], ["egitmen", "INSTRUCTOR"], ["juri", "JURY"], ["p1", "PARTICIPANT"], ["p2", "PARTICIPANT"], ["p3", "PARTICIPANT"]])).id;
    const fac = async (name: string) => db.faculty.create({ data: { name: `${tag} ${name}`, departments: { create: { name: `${name} Bölümü` } } }, include: { departments: true } });
    const [muh, gsf] = [await fac("Mühendislik"), await fac("Güzel Sanatlar")];
    ids.muh = muh.id; ids.gsf = gsf.id;
    let seq = 0;
    const app = (eventId: string, f: typeof muh, over: Record<string, unknown>, invite?: { status: "CONFIRMED" | "DECLINED"; user: string }) => {
      const no = String(over.studentNo ?? `${tag}${seq++}`);
      return db.application.create({ data: { eventId, email: `${no}.${eventId}@example.com`, emailVerifiedAt: new Date(), firstName: "A", lastName: "B", phone: "0", facultyId: f.id, departmentId: f.departments[0].id, classYear: 2, gpa: 3, category: "PROGRAMMER", status: "SUBMITTED", submittedAt: new Date("2090-02-01T10:00:00Z"), ...over, studentNo: no, ...(invite && { userId: ids[invite.user], invite: { create: { eventId, userId: ids[invite.user], status: invite.status, deadline: new Date() } } }) } as never });
    };
    await app(ids.old, muh, { studentNo: `${tag}tekrar`, status: "WAITLISTED" });
    await app(ids.event, muh, { studentNo: `${tag}tekrar`, status: "ACCEPTED" }, { status: "CONFIRMED", user: "p1" });
    await app(ids.event, muh, { status: "ACCEPTED", classYear: 3 }, { status: "CONFIRMED", user: "p2" });
    await app(ids.event, gsf, { status: "ACCEPTED", category: "DESIGNER" }, { status: "CONFIRMED", user: "p3" });
    await app(ids.event, muh, { status: "WITHDRAWN" }, { status: "DECLINED", user: "yabanci" });
    await app(ids.event, gsf, { status: "REJECTED", category: "DESIGNER", previouslyRejected: true });
    await app(ids.event, gsf, { status: "PENDING_VERIFICATION", emailVerifiedAt: null, submittedAt: null, category: "DESIGNER" });
    const past = new Date(Date.now() - 86400e3);
    const tr = await db.training.create({ data: { eventId: ids.event, title: "Unity", startsAt: past, endsAt: past, plannedMinutes: 120, actualMinutes: 90, staff: { create: { userId: ids.egitmen, role: "INSTRUCTOR" } }, attendances: { create: [{ userId: ids.p1, status: "PRESENT", method: "MANUAL" }, { userId: ids.p2, status: "LATE", method: "MANUAL" }, { userId: ids.yabanci, status: "PRESENT", method: "MANUAL" }] }, feedbacks: { create: [{ userId: ids.p1, rating: 5 }, { userId: ids.p2, rating: 4 }] } } });
    await db.training.create({ data: { eventId: ids.event, title: "İptal edilen", startsAt: past, endsAt: past, plannedMinutes: 600, status: "CANCELLED" } });
    await db.payout.create({ data: { eventId: ids.event, trainingId: tr.id, userId: ids.egitmen, role: "INSTRUCTOR", approvedMinutes: 90, hourlyRate: 1000, amount: "1500.10", status: "PAID" } });
    const { seedCategories } = await import("@/modules/organization/budget");
    await seedCategories(ids.event); await seedCategories(ids.foreign);
    const cat = await db.budgetCategory.findFirstOrThrow({ where: { eventId: ids.event, name: "Ulaşım" } });
    await db.budgetItem.create({ data: { eventId: ids.event, categoryId: cat.id, type: "EXPENSE", description: "Otobüs", amount: "499.90", date: past } });
    for (const [k, done] of [["A", true], ["B", false]] as const) {
      const g = await db.game.create({ data: { slug: `${tag}-${k}`, title: `=Oyun ${k}`, description: "", event: { connect: { id: ids.event } }, team: { create: { eventId: ids.event, name: `Takım ${k}`, slug: k, members: { create: k === "A" ? [{ eventId: ids.event, userId: ids.p1, category: "PROGRAMMER" }] : [] } } }, submissions: { create: { version: 1, submittedById: ids.p1 } } }, include: { submissions: true } });
      if (done) await db.game.update({ where: { id: g.id }, data: { finalSubmissionId: g.submissions[0].id, finalizedAt: past } });
    }
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: [ids.old, ids.foreign, ids.event] } } });
    await db.faculty.deleteMany({ where: { id: { in: [ids.muh, ids.gsf] } } });
    await db.user.deleteMany({ where: { id: { in: PEOPLE.map((k) => ids[k]) } } });
    await db.$disconnect();
  });

  it("organizatör olmayan hiçbir raporu ekranda da dosyada da göremez", async () => {
    for (const who of ["p1", "egitmen", "juri", "yabanci"] as const) {
      as(who);
      expect(new Set(await Promise.all(KINDS.map((k) => code(svc.getReport(ids.event, k)))))).toEqual(new Set(["FORBIDDEN"]));
      expect(await code(svc.reportOptions(ids.event))).toBe("FORBIDDEN");
      expect((await get("basvuru", `eventId=${ids.event}&format=pdf`)).status).toBe(403);
    }
  });

  it("başvuru raporu: doğrulanmamış sayılmaz, grupların toplamı genel toplamı verir", async () => {
    as("org");
    const r = await svc.getReport(ids.event, "basvuru");
    expect(cell(r, "surec", "Başvuru", "Kişi")).toBe(5);
    expect(cell(r, "surec", "Kabul", "Kişi")).toBe(4);
    expect(cell(r, "surec", "Katılımı", "Kişi")).toBe(3);
    for (const id of ["kategori", "fakulte", "bolum", "sinif", "tekrar"]) expect(sec(r, id).rows.reduce((a, x) => a + Number(x.cells[1]), 0)).toBe(5);
    expect(cell(r, "kategori", "Tasarımcı", "Kabul oranı")).toBe(50);
    expect(cell(r, "tekrar", "Daha önce başvurmuş", "Başvuru")).toBe(1);
    expect(cell(r, "tekrar", "Daha önce reddedilmiş", "Başvuru")).toBe(1);
    const f = await svc.getReport(ids.event, "basvuru", { kategori: "PROGRAMMER", sinif: 2 });
    expect(cell(f, "surec", "Başvuru", "Kişi")).toBe(2);
    expect(f.filters).toEqual(["Programcı", "2. sınıf"]);
  });

  it("eğitim raporu: iptal ve etkinlik dışı kişi hesaba katılmaz, süzgeç devam oranını da süzer", async () => {
    as("org");
    const r = await svc.getReport(ids.event, "egitim");
    expect(sec(r, "egitimler").rows.find((x) => x.cells[0] === "Unity")!.cells.slice(2)).toEqual([1, 1, 0, 1, 66.7, 1.5, 4.5]);
    expect(r.stats.find((s) => s.label === "Eğitim saati")!.value).toBe("1,5");
    expect(sec(r, "durum").rows.reduce((a, x) => a + Number(x.cells[1]), 0)).toBe(3);
    const d = await svc.getReport(ids.event, "egitim", { fakulte: ids.gsf });
    expect(cell(d, "egitimler", "Unity", "Katılım")).toBe(0);
    expect(cell(d, "egitimler", "Unity", "Gelmedi")).toBe(1);
  });

  it("jam, hakediş ve bütçe raporu kaynak kayıtlarla aynı sayıyı verir", async () => {
    as("org");
    const [j, h, b] = await Promise.all((["jam", "hakedis", "butce"] as const).map((k) => svc.getReport(ids.event, k)));
    expect(j.stats[0].value).toBe("1/2");
    expect(sec(j, "teslimler").rows.map((x) => x.cells[5])).toEqual(["Kesinleşti", "Kesinleşmedi"]);
    expect(sec(j, "juri").rows[0].cells).toEqual(["juri Soy", 1, 0, 1, 0]);
    expect(sec(h, "kisiler").total!.at(-1)).toBe(1500.1);
    expect(sec(b, "gider").total![2]).toBe(2000);
  });

  it("karşılaştırma yalnızca kişinin organizatörü olduğu etkinlikleri içerir", async () => {
    as("org");
    const names = (r: Report) => sec(r, "ozet").rows.map((x) => x.cells[0]);
    const r = await svc.getReport(ids.event, "karsilastirma");
    expect(names(r)).toEqual([`2089 · ${tag}-eski`, `2090 · ${tag}`]);
    expect(sec(r, "basvuru").rows.map((x) => x.cells.slice(1))).toEqual([[1, null], [5, 4]]);
    expect(sec(r, "gider").rows.at(-1)!.cells[1]).toBe(2000);
    expect(names(await svc.getReport(ids.event, "karsilastirma", { ilk: 2090 }))).toEqual([`2090 · ${tag}`]);
    as("admin");
    expect(names(await svc.getReport(ids.event, "karsilastirma", { ilk: 2089, son: 2090 }))).toContain(`2089 · ${tag}-yabanci`);
  });

  it("PDF, Excel ve CSV açılır, ekranla aynı sayıyı taşır, formül çalıştırmaz ve denetime yazılır", async () => {
    as("org");
    for (const k of KINDS) {
      const pdf = await get(k, `eventId=${ids.event}&format=pdf`);
      expect(pdf.headers.get("content-type")).toBe("application/pdf");
      expect((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount()).toBeGreaterThan(0);
    }
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await get("jam", `eventId=${ids.event}`)).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Özet", "Takım teslimleri", "Jüri ilerlemesi", "Şu anki sıralama"]);
    expect(wb.getWorksheet("Takım teslimleri")!.getCell("C2").value).toBe("'=Oyun A");
    const csv = await (await get("basvuru", `eventId=${ids.event}&format=csv&bolumId=kategori`)).text();
    expect(csv).toContain("Programcı,3,3,2,0,0,100");
    expect((await get("basvuru", `eventId=${ids.event}&format=csv&bolumId=yok`)).status).toBe(404);
    expect((await get("constructor", `eventId=${ids.event}`)).status).toBe(404);
    expect(await db.auditLog.count({ where: { eventId: ids.event, action: "export" } })).toBeGreaterThanOrEqual(8);
  });

  it("hiç verisi olmayan etkinlikte de bütün raporlar ve PDF üretilir", async () => {
    as("yabanci");
    for (const k of KINDS) expect((await get(k, `eventId=${ids.foreign}&format=pdf`)).status).toBe(200);
  });
});
