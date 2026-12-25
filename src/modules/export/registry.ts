import "server-only";
import { githubUrl } from "@/lib/github";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { APP_STATUS_TEXT } from "./labels";
import { readSettings } from "@/modules/events/settings";
import { attendanceSummary } from "@/modules/camp/logic";
import { SPONSOR_LABEL } from "@/modules/events/labels";
import { getBudget } from "@/modules/organization/budget";
import { EQUIPMENT_LABEL, mealLabel, SOURCE_HINT, TASK_LABEL, TYPE_LABEL } from "@/modules/organization/defaults";
import type { Totals } from "@/modules/organization/logic";
import { listMeals } from "@/modules/organization/meals";
import { getResources } from "@/modules/organization/resources";
import { listSponsors } from "@/modules/organization/sponsors";
import { listOrgTasks } from "@/modules/organization/tasks";
import type { Column } from "./format";

type Dataset = { sheet: string; rows: unknown[]; cols: Column<never>[] };
type Exporter = (eventId: string) => Promise<Dataset>;

/** Dışa aktarılabilir veri kümeleri. Her biri kendi yetki kontrolünü yapar ve denetim kaydına yazılır. */
const exporters: Record<string, Exporter> = {
  async applications(eventId) {
    const rows = await db.application.findMany({
      where: { eventId, status: { not: "PENDING_VERIFICATION" } },
      include: { faculty: true, department: true, reviews: { where: { status: "SUBMITTED" }, select: { total: true } }, invite: true },
      orderBy: [{ category: "asc" }, { finalScore: { sort: "desc", nulls: "last" } }],
    });
    type R = (typeof rows)[number];
    const cols: Column<R>[] = [
      { header: "Sıra", value: (r) => r.rank }, { header: "Ad", value: (r) => r.firstName }, { header: "Soyad", value: (r) => r.lastName },
      { header: "Öğrenci no", value: (r) => r.studentNo }, { header: "E-posta", value: (r) => r.email, width: 30 }, { header: "Telefon", value: (r) => r.phone },
      { header: "Fakülte", value: (r) => r.faculty.name, width: 28 }, { header: "Bölüm", value: (r) => r.department.name, width: 28 }, { header: "Sınıf", value: (r) => r.classYear },
      { header: "AGNO", value: (r) => Number(r.gpa) }, { header: "Kategori", value: (r) => (r.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı") },
      { header: "GitHub", value: (r) => githubUrl(r.githubUsername) || null, width: 34 }, { header: "Portfolyo", value: (r) => r.portfolioUrl },
      { header: "Değerlendirme sayısı", value: (r) => r.reviews.length }, { header: "Nihai puan", value: (r) => (r.finalScore == null ? null : Number(r.finalScore)) },
      { header: "Önceki red", value: (r) => (r.previouslyRejected ? "Evet" : "Hayır") }, { header: "Liste", value: (r) => r.selectionList },
      { header: "Durum", value: (r) => APP_STATUS_TEXT[r.status] }, { header: "Davet", value: (r) => r.invite?.status ?? "" }, { header: "Başvuru tarihi", value: (r) => r.submittedAt },
    ];
    return { sheet: "Başvurular", rows, cols: cols as Column<never>[] };
  },
  async attendance(eventId) {
    const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
    const rules = readSettings(ev.settings).attendance;
    const trainings = await db.training.findMany({ where: { eventId }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, status: true } });
    const people = await db.eventRoleAssignment.findMany({ where: { eventId, role: "PARTICIPANT", revokedAt: null }, include: { user: { select: { id: true, firstName: true, lastName: true, studentNo: true, email: true } } } });
    const recs = await db.attendance.findMany({ where: { training: { eventId } }, select: { trainingId: true, userId: true, status: true } });
    const rows = people.map((p) => {
      const mine = recs.filter((r) => r.userId === p.user.id);
      return { u: p.user, by: new Map(mine.map((r) => [r.trainingId, r.status])), sum: attendanceSummary(trainings, mine, rules) };
    });
    type R = (typeof rows)[number];
    const LBL = { PRESENT: "Katıldı", LATE: "Geç", EXCUSED: "Mazeretli", ABSENT: "Gelmedi" } as const;
    const cols: Column<R>[] = [
      { header: "Ad", value: (r) => r.u.firstName }, { header: "Soyad", value: (r) => r.u.lastName }, { header: "Öğrenci no", value: (r) => r.u.studentNo },
      ...trainings.map((t) => ({ header: `${t.title}${t.status === "CANCELLED" ? " (iptal)" : ""}`, width: 18, value: (r: R) => (t.status === "CANCELLED" ? "—" : t.startsAt > new Date() ? "" : LBL[r.by.get(t.id) ?? "ABSENT"]) })),
      { header: "Devam oranı (%)", value: (r) => r.sum.rate }, { header: "Şartı sağlıyor", value: (r) => (r.sum.eligible ? "Evet" : "Hayır") },
    ];
    return { sheet: "Yoklama", rows, cols: cols as Column<never>[] };
  },
  async payouts(eventId) {
    const rows = await db.payout.findMany({
      where: { eventId }, orderBy: [{ user: { lastName: "asc" } }, { training: { startsAt: "asc" } }],
      include: { user: { select: { firstName: true, lastName: true, email: true } }, training: { select: { title: true, startsAt: true } }, _count: { select: { adjustments: true } } },
    });
    type R = (typeof rows)[number];
    const ST = { PENDING: "Onay bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi" } as const;
    const cols: Column<R>[] = [
      { header: "Ad", value: (r) => r.user.firstName }, { header: "Soyad", value: (r) => r.user.lastName }, { header: "E-posta", value: (r) => r.user.email, width: 28 },
      { header: "Rol", value: (r) => (r.role === "INSTRUCTOR" ? "Eğitmen" : "Asistan") }, { header: "Eğitim", value: (r) => r.training.title, width: 30 }, { header: "Tarih", value: (r) => r.training.startsAt },
      { header: "Onaylı süre (dk)", value: (r) => r.approvedMinutes }, { header: "Saatlik ücret (TL)", value: (r) => Number(r.hourlyRate) }, { header: "Tutar (TL)", value: (r) => Number(r.amount) },
      { header: "Durum", value: (r) => ST[r.status] }, { header: "Düzeltme sayısı", value: (r) => r._count.adjustments }, { header: "Ödeme tarihi", value: (r) => r.paidAt }, { header: "Ödeme notu", value: (r) => r.paymentNote },
    ];
    return { sheet: "Hakedişler", rows, cols: cols as Column<never>[] };
  },
  async "budget-report"(eventId) {
    const { report } = await getBudget(eventId);
    const total = (type: "INCOME" | "EXPENSE", t: Totals) => ({ type, name: "TOPLAM", source: null, plannedCents: t.planned, actual: t.actual, pending: t.pending, remaining: t.remaining, over: false });
    const of = (type: "INCOME" | "EXPENSE") => report.categories.filter((c) => c.type === type);
    const rows = [...of("INCOME"), total("INCOME", report.income), ...of("EXPENSE"), total("EXPENSE", report.expense)];
    type R = (typeof rows)[number];
    const cols: Column<R>[] = [
      { header: "Tür", value: (r) => TYPE_LABEL[r.type] }, { header: "Kategori", value: (r) => r.name, width: 32 }, { header: "Plan (TL)", value: (r) => r.plannedCents / 100 }, { header: "Gerçekleşen (TL)", value: (r) => r.actual / 100 },
      { header: "Bekleyen (TL)", value: (r) => r.pending / 100 }, { header: "Plana kalan (TL)", value: (r) => (r.plannedCents ? r.remaining / 100 : null) }, { header: "Kaynak", value: (r) => (r.name === "TOPLAM" ? "" : r.source ? SOURCE_HINT[r.source] : "Elle girilir"), width: 34 }, { header: "Uyarı", value: (r) => (r.over ? "Plan aşıldı" : "") },
    ];
    return { sheet: "Etkinlik maliyet raporu", rows, cols: cols as Column<never>[] };
  },
  async budget(eventId) {
    const { rows, report } = await getBudget(eventId);
    const cat = new Map(report.categories.map((c) => [c.id, c.name]));
    type R = (typeof rows)[number];
    const cols: Column<R>[] = [
      { header: "Tarih", value: (r) => r.date }, { header: "Tür", value: (r) => TYPE_LABEL[r.type] }, { header: "Kategori", value: (r) => cat.get(r.categoryId), width: 28 }, { header: "Açıklama", value: (r) => r.description, width: 40 },
      { header: "Tutar (TL)", value: (r) => r.cents / 100 }, { header: "Durum", value: (r) => (r.status === "ACTUAL" ? "Gerçekleşti" : "Bekliyor") }, { header: "Belge no", value: (r) => r.documentNo }, { header: "Not", value: (r) => r.note, width: 22 },
    ];
    return { sheet: "Gelir gider hareketleri", rows, cols: cols as Column<never>[] };
  },
  async sponsors(eventId) {
    const rows = await listSponsors(eventId);
    type R = (typeof rows)[number];
    const cols: Column<R>[] = [
      { header: "Sponsor", value: (r) => r.name, width: 28 }, { header: "Kategori", value: (r) => SPONSOR_LABEL[r.category] }, { header: "Bağlantı", value: (r) => r.url, width: 28 }, { header: "Nakdi destek (TL)", value: (r) => (r.cashAmount ? Number(r.cashAmount) : null) },
      { header: "Tahsil edilen (TL)", value: (r) => Number(r.collected) }, { header: "Kalan (TL)", value: (r) => Number(r.remaining) }, { header: "Ayni destek", value: (r) => r.inKindDescription, width: 36 }, { header: "Ayni destek tahmini değeri (TL)", value: (r) => (r.inKindValue ? Number(r.inKindValue) : null) },
    ];
    return { sheet: "Sponsorlar", rows, cols: cols as Column<never>[] };
  },
  async equipment(eventId) {
    const { equipment } = await getResources(eventId);
    type R = (typeof equipment)[number];
    const cols: Column<R>[] = [
      { header: "Ekipman", value: (r) => r.name, width: 28 }, { header: "Tür", value: (r) => EQUIPMENT_LABEL[r.kind] }, { header: "Seri no", value: (r) => r.serialNo }, { header: "Adet", value: (r) => r.quantity }, { header: "Tahsisli", value: (r) => r.out }, { header: "Depoda", value: (r) => r.available },
      { header: "Kimde", value: (r) => r.active.map((a) => `${a.team?.name ?? a.workspace?.name} (${a.quantity})`).join(", "), width: 36 }, { header: "Not", value: (r) => r.notes, width: 28 },
    ];
    return { sheet: "Ekipman envanteri", rows: equipment, cols: cols as Column<never>[] };
  },
  async meals(eventId) {
    const { items } = await listMeals(eventId);
    type R = (typeof items)[number];
    const cols: Column<R>[] = [
      { header: "Tarih", value: (r) => r.date }, { header: "Öğün", value: (r) => mealLabel(r.mealType) }, { header: "Menü", value: (r) => r.description, width: 36 }, { header: "Yer", value: (r) => r.location }, { header: "Kişi", value: (r) => r.headcount },
      { header: "Maliyet (TL)", value: (r) => (r.cost ? Number(r.cost) : null) }, { header: "Kişi başı (TL)", value: (r) => (r.cost ? Math.round((Number(r.cost) / r.headcount) * 100) / 100 : null) }, { header: "Durum", value: (r) => (r.isConfirmed ? "Kesinleşti" : "Planlandı") },
    ];
    return { sheet: "Yemek ve ikram planı", rows: items, cols: cols as Column<never>[] };
  },
  async tasks(eventId) {
    const { tasks } = await listOrgTasks(eventId);
    type R = (typeof tasks)[number];
    const cols: Column<R>[] = [
      { header: "Görev", value: (r) => r.title, width: 36 }, { header: "Açıklama", value: (r) => r.description, width: 40 }, { header: "Sorumlu", value: (r) => (r.assignee ? `${r.assignee.firstName} ${r.assignee.lastName}` : "Atanmamış") }, { header: "Durum", value: (r) => TASK_LABEL[r.status] },
      { header: "Son tarih", value: (r) => r.dueAt }, { header: "Bitiş", value: (r) => r.completedAt },
    ];
    return { sheet: "Görev dağılımı", rows: tasks, cols: cols as Column<never>[] };
  },
};

export function registerExporter(kind: string, fn: Exporter) {
  exporters[kind] = fn;
}

export async function runExport(kind: string, eventId: string) {
  const me = await requireOrganizer(eventId);
  const fn = exporters[kind];
  if (!fn) throw notFound("Bilinmeyen dışa aktarma türü.");
  const data = await fn(eventId);
  await audit({ actorId: me.id, eventId, action: "export", entityType: "Event", entityId: eventId, after: { kind, rows: data.rows.length } });
  return data;
}
