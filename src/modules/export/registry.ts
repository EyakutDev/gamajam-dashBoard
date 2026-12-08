import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { APP_STATUS_TEXT } from "./labels";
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
      { header: "GitHub", value: (r) => r.githubUsername }, { header: "Portfolyo", value: (r) => r.portfolioUrl },
      { header: "Değerlendirme sayısı", value: (r) => r.reviews.length }, { header: "Nihai puan", value: (r) => (r.finalScore == null ? null : Number(r.finalScore)) },
      { header: "Önceki red", value: (r) => (r.previouslyRejected ? "Evet" : "Hayır") }, { header: "Liste", value: (r) => r.selectionList },
      { header: "Durum", value: (r) => APP_STATUS_TEXT[r.status] }, { header: "Davet", value: (r) => r.invite?.status ?? "" }, { header: "Başvuru tarihi", value: (r) => r.submittedAt },
    ];
    return { sheet: "Başvurular", rows, cols: cols as Column<never>[] };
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
