import "server-only";
import { githubUrl } from "@/lib/github";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { APP_STATUS_TEXT } from "./labels";
import { readSettings } from "@/modules/events/settings";
import { attendanceSummary } from "@/modules/camp/logic";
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
