import "server-only";
import type { Category } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { formatDate, formatMoney, fullName } from "@/lib/utils";
import { isAdmin, requireOrganizer } from "@/modules/authz/policy";
import type { SessionUser } from "@/modules/auth/session";
import { attendanceSummary, toCents } from "@/modules/camp/logic";
import { readSettings } from "@/modules/events/settings";
import { computeResults, juryProgress } from "@/modules/jam/jury";
import { budgetReport, getBudget } from "@/modules/organization/budget";
import { SOURCE_HINT } from "@/modules/organization/defaults";
import { average, groupOutcomes, outcome, percent, timeline, wasAccepted, type Outcome } from "./logic";
import { REPORTS, type Col, type Report, type ReportKind, type Section, type Stat } from "./model";

export const filterSchema = z.object({
  kategori: z.enum(["PROGRAMMER", "DESIGNER"]).optional().catch(undefined),
  fakulte: z.string().max(40).optional().catch(undefined),
  bolum: z.string().max(40).optional().catch(undefined),
  sinif: z.coerce.number().int().min(1).max(6).optional().catch(undefined),
  ilk: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
  son: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
});
export type Filters = z.infer<typeof filterSchema>;
/** Hangi raporda hangi süzgeç geçerli */
export const FILTERS: Record<ReportKind, (keyof Filters)[]> = { basvuru: ["kategori", "fakulte", "bolum", "sinif"], egitim: ["kategori", "fakulte", "bolum", "sinif"], hakedis: [], jam: [], butce: [], karsilastirma: ["ilk", "son"] };

const CAT: Record<Category, string> = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" };
const t = (header: string): Col => ({ header, fmt: "text" });
const i = (header: string): Col => ({ header, fmt: "int" });
const p = (header: string): Col => ({ header, fmt: "pct" });
const m = (header: string): Col => ({ header, fmt: "money" });
const n = (header: string): Col => ({ header, fmt: "num" });
const int = (v: number) => v.toLocaleString("tr-TR");
const pct = (v: number | null) => (v === null ? "—" : `%${v.toLocaleString("tr-TR")}`);
const hours = (min: number) => Math.round((min / 60) * 100) / 100;

const appWhere = (f: Filters) => ({ ...(f.kategori && { category: f.kategori }), ...(f.fakulte && { facultyId: f.fakulte }), ...(f.bolum && { departmentId: f.bolum }), ...(f.sinif && { classYear: f.sinif }) });

function outcomeSection(id: string, title: string, first: string, rows: Outcome[], note?: string): Section {
  const max = Math.max(1, ...rows.map((r) => r.applied));
  return {
    id, title, note, legend: { a: "Kabul edilen", b: "Diğer başvurular" },
    cols: [t(first), i("Başvuru"), i("Kabul"), i("Katılımı onaylayan"), i("Yedek"), i("Ret"), p("Kabul oranı")],
    rows: rows.map((r) => ({ cells: [r.label, r.applied, r.accepted, r.confirmed, r.waitlisted, r.rejected, r.rate], bar: { a: r.accepted, b: r.applied - r.accepted, max } })),
  };
}

/* ── Başvuru ve kabul ── */
async function applications(eventId: string, f: Filters) {
  const where = { eventId, emailVerifiedAt: { not: null }, ...appWhere(f) };
  // Fakülte, bölüm ve davet ayrı okunup burada eşlenir; satır başına ilişki yüklemekten belirgin biçimde hızlıdır
  const [raw, faculties, departments, invites, unverified, event] = await Promise.all([
    db.application.findMany({ where, select: { id: true, status: true, category: true, classYear: true, previouslyRejected: true, studentNo: true, anonymizedAt: true, submittedAt: true, facultyId: true, departmentId: true } }),
    db.faculty.findMany({ select: { id: true, name: true } }),
    db.department.findMany({ select: { id: true, name: true } }),
    db.participationInvite.findMany({ where: { eventId }, select: { applicationId: true, status: true } }),
    db.application.count({ where: { ...where, emailVerifiedAt: null } }),
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { year: true, createdAt: true, quotaProgrammer: true, quotaDesigner: true } }),
  ]);
  const fac = new Map(faculties.map((x) => [x.id, x.name])), dep = new Map(departments.map((x) => [x.id, x.name])), inv = new Map(invites.map((x) => [x.applicationId, x.status]));
  const apps = raw.map((a) => ({ ...a, faculty: fac.get(a.facultyId) ?? "—", department: dep.get(a.departmentId) ?? "—", invite: inv.get(a.id) ?? null }));
  // Önceki etkinliklere başvuru: yalnızca var/yok bilgisi okunur
  const earlier = new Set((await db.application.findMany({ where: { studentNo: { in: apps.filter((a) => !a.anonymizedAt).map((a) => a.studentNo) }, eventId: { not: eventId }, emailVerifiedAt: { not: null }, event: { createdAt: { lt: event.createdAt } } }, select: { studentNo: true }, distinct: ["studentNo"] })).map((a) => a.studentNo));
  const all = outcome("Toplam", apps);
  const withdrawn = apps.filter((a) => a.status === "WITHDRAWN").length;
  const pending = apps.filter((a) => a.status === "SUBMITTED").length;
  const step = (label: string, v: number, why: string) => ({ cells: [label, v, percent(v, all.applied), why], bar: { a: v, max: Math.max(1, all.applied) } });
  const days = timeline(apps.flatMap((a) => (a.submittedAt ? [a.submittedAt] : [])));
  const max = Math.max(1, ...days.map((d) => d.n));
  const quota = f.kategori === "PROGRAMMER" ? event.quotaProgrammer : f.kategori === "DESIGNER" ? event.quotaDesigner : event.quotaProgrammer + event.quotaDesigner;
  const stats: Stat[] = [
    { label: "Başvuru", value: int(all.applied), hint: unverified ? `${int(unverified)} kişi e-postasını doğrulamadı` : "Hepsi doğrulandı" },
    { label: "Kabul oranı", value: pct(all.rate), hint: `${int(all.accepted)} kişi kabul edildi` },
    { label: "Katılımı onaylayan", value: `${int(all.confirmed)}/${int(quota)}`, hint: "Kontenjana göre" },
    { label: "Tekrar başvuran", value: int(apps.filter((a) => a.previouslyRejected || earlier.has(a.studentNo)).length), hint: `${int(apps.filter((a) => a.previouslyRejected).length)} kişi daha önce reddedilmişti` },
  ];
  const kind = (a: (typeof apps)[number]) => (a.previouslyRejected ? "Daha önce reddedilmiş" : earlier.has(a.studentNo) ? "Daha önce başvurmuş" : "İlk kez başvuran");
  const sections: Section[] = [
    { id: "surec", title: "Başvurudan katılıma", cols: [t("Aşama"), i("Kişi"), p("Başvuruya oranı"), t("Açıklama")], rows: [step("Başvuru", all.applied, "E-postasını doğrulayanlar"), step("Kabul", all.accepted, "Davet gönderilenler"), step("Katılımı onayladı", all.confirmed, "Davete olumlu yanıt verenler"), step("Yedek", all.waitlisted, "Yedek listede bekleyenler"), step("Ret", all.rejected, ""), step("Geri çekildi", withdrawn, "Vazgeçen, daveti reddeden ya da süresi dolan"), step("Değerlendirmede", pending, "Henüz karar verilmemiş")] },
    outcomeSection("kategori", "Programcı ve tasarımcı", "Kategori", groupOutcomes(apps, (a) => CAT[a.category])),
    outcomeSection("fakulte", "Fakültelere göre", "Fakülte", groupOutcomes(apps, (a) => a.faculty)),
    outcomeSection("bolum", "Bölümlere göre", "Bölüm", groupOutcomes(apps, (a) => a.department)),
    outcomeSection("sinif", "Sınıflara göre", "Sınıf", groupOutcomes(apps, (a) => `${a.classYear}. sınıf`, "label")),
    outcomeSection("tekrar", "Tekrar başvuranlar", "Başvuran", groupOutcomes(apps, kind), "Kişisel verisi saklama süresi dolduğu için silinen eski başvurular eşleştirilemez."),
    { id: "zaman", title: days[0]?.weekly ? "Haftalık başvuru sayısı" : "Günlük başvuru sayısı", timeline: true, cols: [t(days[0]?.weekly ? "Hafta başlangıcı" : "Gün"), i("Başvuru")], rows: days.map((d) => ({ cells: [formatDate(d.start), d.n], bar: { a: d.n, max } })) },
  ];
  return { stats, sections };
}

/* ── Eğitim ve devam ── */
async function trainings(eventId: string, f: Filters) {
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  const rules = readSettings(ev.settings).attendance;
  const filtered = Object.keys(appWhere(f)).length > 0;
  const [list, people] = await Promise.all([
    db.training.findMany({ where: { eventId }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, status: true, plannedMinutes: true, actualMinutes: true, attendances: { select: { userId: true, trainingId: true, status: true } }, feedbacks: { select: { rating: true } }, staff: { select: { role: true, user: { select: { id: true, firstName: true, lastName: true } } } } } }),
    db.eventRoleAssignment.findMany({ where: { eventId, role: "PARTICIPANT", revokedAt: null, ...(filtered && { user: { applications: { some: { eventId, ...appWhere(f) } } } }) }, select: { userId: true } }),
  ]);
  const ids = new Set(people.map((x) => x.userId));
  const now = Date.now();
  const active = list.filter((x) => x.status !== "CANCELLED");
  const held = active.filter((x) => x.startsAt.getTime() <= now);
  const records = list.flatMap((x) => x.attendances).filter((r) => ids.has(r.userId));
  const sums = [...ids].map((id) => attendanceSummary(list, records.filter((r) => r.userId === id), rules, now));
  const minutes = (x: { actualMinutes: number | null; plannedMinutes: number }) => x.actualMinutes ?? x.plannedMinutes;
  const heldMin = held.reduce((a, x) => a + minutes(x), 0);
  const avg = held.length ? average(sums.map((s) => s.rate)) : null;
  const ratings = list.flatMap((x) => x.feedbacks.map((r) => r.rating));
  const band = (label: string, k: "OK" | "WARN" | "BELOW") => { const v = held.length ? sums.filter((s) => s.state === k).length : 0; return { cells: [label, v, percent(v, sums.length)], bar: { a: v, max: Math.max(1, sums.length) } }; };
  const staff = new Map<string, { name: string; role: string; count: number; planned: number; done: number }>();
  for (const x of active) for (const s of x.staff) {
    const k = `${s.user.id}:${s.role}`;
    const e = staff.get(k) ?? { name: fullName(s.user), role: s.role === "INSTRUCTOR" ? "Eğitmen" : "Yardımcı eğitmen", count: 0, planned: 0, done: 0 };
    e.count++; e.planned += x.plannedMinutes; if (x.actualMinutes !== null) e.done += x.actualMinutes;
    staff.set(k, e);
  }
  const stats: Stat[] = [
    { label: "Ortalama devam", value: pct(avg), hint: `${int(ids.size)} katılımcı, geçme eşiği %${rules.threshold}` },
    { label: "Yapılan eğitim", value: `${int(held.length)}/${int(active.length)}`, hint: `${int(list.length - active.length)} iptal` },
    { label: "Eğitim saati", value: hours(heldMin).toLocaleString("tr-TR"), hint: `Programda toplam ${hours(active.reduce((a, x) => a + minutes(x), 0)).toLocaleString("tr-TR")} saat` },
    { label: "Eğitim puanı", value: ratings.length ? `${average(ratings)!.toLocaleString("tr-TR")}/5` : "—", hint: `${int(ratings.length)} geri bildirim` },
  ];
  const sections: Section[] = [
    {
      id: "egitimler", title: "Eğitimlere göre devam", legend: { a: "Katılan", mark: "Geçme eşiği" }, note: "Yoklama kaydı olmayan katılımcı gelmedi sayılır. Geç kalan katılmış sayılır, mazeretliler oranın dışındadır.",
      cols: [t("Eğitim"), t("Tarih"), i("Katıldı"), i("Geç"), i("Mazeretli"), i("Gelmedi"), p("Katılım"), n("Saat"), n("Puan")],
      rows: list.map((x) => {
        const c = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0 };
        for (const r of x.attendances) if (ids.has(r.userId)) c[r.status]++;
        const past = x.status !== "CANCELLED" && x.startsAt.getTime() <= now;
        const rate = past ? percent(c.PRESENT + c.LATE, ids.size - c.EXCUSED) : null;
        const name = `${x.title}${x.status === "CANCELLED" ? " (iptal)" : past ? "" : " (yapılacak)"}`;
        return { cells: [name, formatDate(x.startsAt), ...(past ? [c.PRESENT, c.LATE, c.EXCUSED, ids.size - c.PRESENT - c.LATE - c.EXCUSED] : [null, null, null, null]), rate, x.status === "CANCELLED" ? null : hours(minutes(x)), average(x.feedbacks.map((r) => r.rating))], ...(rate !== null && { bar: { a: rate, max: 100, mark: rules.threshold } }) };
      }),
    },
    { id: "durum", title: "Katılımcıların devam durumu", cols: [t("Durum"), i("Katılımcı"), p("Oran")], rows: held.length ? [band("Şartı rahat sağlıyor", "OK"), band(`Sınıra yakın (%${rules.warnBelow} altı)`, "WARN"), band(`Şartın altında (%${rules.threshold} altı)`, "BELOW")] : [] },
    { id: "egitmenler", title: "Eğitmenlerin eğitim saati", cols: [t("Kişi"), t("Görev"), i("Eğitim"), n("Planlanan saat"), n("Onaylanan saat")], rows: [...staff.values()].sort((a, b) => b.planned - a.planned).map((s) => ({ cells: [s.name, s.role, s.count, hours(s.planned), hours(s.done)] })) },
  ];
  return { stats, sections };
}

/* ── Hakediş ── */
async function payouts(eventId: string) {
  const rows = await db.payout.findMany({ where: { eventId }, include: { user: { select: { firstName: true, lastName: true } }, training: { select: { title: true, startsAt: true } } }, orderBy: { training: { startsAt: "asc" } } });
  const cents = (list: typeof rows, s?: string) => list.filter((r) => !s || r.status === s).reduce((a, r) => a + toCents(r.amount), 0) / 100;
  const people = [...new Set(rows.map((r) => `${r.userId}:${r.role}`))].map((k) => rows.filter((r) => `${r.userId}:${r.role}` === k)).sort((a, b) => cents(b) - cents(a));
  const max = Math.max(1, ...people.map((l) => cents(l)));
  const line = (l: typeof rows) => [l.length, hours(l.reduce((a, r) => a + r.approvedMinutes, 0)), cents(l, "PENDING"), cents(l, "APPROVED"), cents(l, "PAID"), cents(l)];
  const byTraining = [...new Set(rows.map((r) => r.trainingId))].map((id) => rows.filter((r) => r.trainingId === id));
  const maxT = Math.max(1, ...byTraining.map((l) => cents(l)));
  const stats: Stat[] = [
    { label: "Toplam hakediş", value: formatMoney(cents(rows)), hint: `${int(people.length)} kişi, ${int(rows.length)} kayıt` },
    { label: "Ödenen", value: formatMoney(cents(rows, "PAID")) },
    { label: "Ödenecek", value: formatMoney(cents(rows, "APPROVED")), hint: "Onaylandı, ödenmedi" },
    { label: "Onay bekleyen", value: formatMoney(cents(rows, "PENDING")) },
  ];
  const sections: Section[] = [
    { id: "kisiler", title: "Kişilere göre", legend: { a: "Ödenen", b: "Henüz ödenmeyen" }, cols: [t("Kişi"), t("Görev"), i("Eğitim"), n("Onaylı saat"), m("Onay bekleyen"), m("Ödenecek"), m("Ödenen"), m("Toplam")], rows: people.map((l) => ({ cells: [fullName(l[0].user), l[0].role === "INSTRUCTOR" ? "Eğitmen" : "Yardımcı eğitmen", ...line(l)], bar: { a: cents(l, "PAID"), b: cents(l) - cents(l, "PAID"), max } })), total: rows.length ? ["Toplam", null, ...line(rows)] : undefined },
    { id: "egitimler", title: "Eğitimlere göre", legend: { a: "Toplam maliyet" }, cols: [t("Eğitim"), t("Tarih"), i("Kişi"), m("Maliyet")], rows: byTraining.map((l) => ({ cells: [l[0].training.title, formatDate(l[0].training.startsAt), l.length, cents(l)], bar: { a: cents(l), max: maxT } })) },
  ];
  return { stats, sections };
}

/* ── Teslim, jüri, sonuçlar ── */
async function jam(eventId: string) {
  const [teams, progress, results, voters] = await Promise.all([
    db.team.findMany({ where: { eventId }, orderBy: { name: "asc" }, select: { name: true, _count: { select: { members: true } }, game: { select: { id: true, title: true, finalSubmissionId: true, finalizedAt: true, isPublished: true, _count: { select: { submissions: true, votes: true } }, submissions: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } }, evaluations: { where: { status: "SUBMITTED" }, select: { total: true } } } } } }),
    juryProgress(eventId),
    computeResults(eventId),
    db.publicVote.count({ where: { eventId } }),
  ]);
  const final = teams.filter((x) => x.game?.finalSubmissionId).length;
  const jurors = progress.missing.map(({ user, missing }) => { const total = progress.rows.filter((r) => r.cells.some((c) => c.juryId === user.id && !c.conflict)).length; return { name: fullName(user), total, done: total - missing }; });
  const due = jurors.reduce((a, j) => a + j.total, 0), done = jurors.reduce((a, j) => a + j.done, 0);
  const isPublic = !!results.resultsAt && results.resultsAt <= new Date() && results.published.length > 0;
  const stats: Stat[] = [
    { label: "Teslim eden takım", value: `${int(final)}/${int(teams.length)}`, hint: pct(percent(final, teams.length)) },
    { label: "Jüri ilerlemesi", value: pct(percent(done, due)), hint: `${int(done)}/${int(due)} değerlendirme tamam` },
    { label: "Halk oyu", value: int(voters) },
    { label: "Sonuçlar", value: isPublic ? "Açıklandı" : results.published.length ? "Planlandı" : "Yayımlanmadı", hint: results.published.length && results.resultsAt ? formatDate(results.resultsAt, true) : undefined },
  ];
  const sections: Section[] = [
    {
      id: "teslimler", title: "Takım teslimleri", cols: [t("Takım"), i("Üye"), t("Oyun"), i("Sürüm"), t("Son yükleme"), t("Durum"), n("Jüri ortalaması"), i("Oy")],
      rows: teams.map(({ name, _count, game }) => ({ cells: [name, _count.members, game?.title ?? null, game?._count.submissions ?? 0, game?.submissions[0] ? formatDate(game.submissions[0].createdAt, true) : null, !game ? "Oyun yok" : game.finalSubmissionId ? "Kesinleşti" : game._count.submissions ? "Kesinleşmedi" : "Sürüm yok", average(game?.evaluations.map((e) => Number(e.total)) ?? []), game?._count.votes ?? 0] })),
    },
    { id: "juri", title: "Jüri ilerlemesi", legend: { a: "Tamamlanan", b: "Eksik" }, cols: [t("Jüri üyesi"), i("Oyun"), i("Tamamlanan"), i("Eksik"), p("İlerleme")], rows: jurors.map((j) => ({ cells: [j.name, j.total, j.done, j.total - j.done, percent(j.done, j.total)], bar: { a: j.done, b: j.total - j.done, max: Math.max(1, j.total) } })) },
    // Yayımlanmış ödül kayıtlıdır; yayımlanmamışsa o anki sıralama önizleme olarak verilir
    results.published.length
      ? { id: "sonuclar", title: "Ödüller", cols: [t("Ödül"), i("Derece"), t("Oyun"), n("Puan")], rows: results.published.map((a) => ({ cells: [a.category.name, a.place, a.game.title, a.score === null ? null : Number(a.score)] })) }
      : { id: "sonuclar", title: "Şu anki sıralama", note: "Sonuçlar yayımlanmadı. Bu liste önizlemedir, değerlendirmeler geldikçe değişir.", cols: [t("Ödül"), i("Sıra"), t("Oyun"), t("Takım"), n("Puan")], rows: results.categories.flatMap((c) => c.ranked.slice(0, c.category.places).map((r) => ({ cells: [c.category.name, r.place, r.title, r.team, Math.round(r.score * 100) / 100] }))) },
  ];
  return { stats, sections };
}

/* ── Bütçe ── */
async function budget(eventId: string) {
  const { report: r } = await getBudget(eventId);
  const lira = (c: number) => c / 100;
  const side = (type: "INCOME" | "EXPENSE", id: string, title: string): Section => {
    const total = type === "INCOME" ? r.income : r.expense;
    return {
      id, title, legend: { a: "Gerçekleşen", b: "Bekleyen", mark: "Plan" }, cols: [t("Kategori"), m("Plan"), m("Gerçekleşen"), m("Bekleyen"), m("Plana kalan"), t("Kaynak")],
      rows: r.categories.filter((c) => c.type === type).map((c) => ({ cells: [c.over ? `${c.name} (plan aşıldı)` : c.name, c.plannedCents ? lira(c.plannedCents) : null, lira(c.actual), lira(c.pending), c.plannedCents ? lira(c.remaining) : null, c.source ? SOURCE_HINT[c.source] : "Elle girilir"], ...(c.plannedCents > 0 && { bar: { a: c.actual, b: c.pending, max: Math.max(c.plannedCents, c.actual + c.pending), mark: c.plannedCents } }) })),
      total: ["Toplam", lira(total.planned), lira(total.actual), lira(total.pending), lira(total.remaining), null],
    };
  };
  const stats: Stat[] = [
    { label: "Gelir", value: formatMoney(lira(r.income.actual)), hint: `${formatMoney(lira(r.income.pending))} bekleniyor` },
    { label: "Gider", value: formatMoney(lira(r.expense.actual)), hint: `${formatMoney(lira(r.expense.pending))} bekleniyor` },
    { label: "Bakiye", value: formatMoney(lira(r.balance)), hint: `Bekleyenlerle ${formatMoney(lira(r.forecast))}` },
    { label: "Katılımcı başına", value: r.perParticipant === null ? "—" : formatMoney(lira(r.perParticipant)), hint: `${int(r.participants)} katılımcı, bekleyenler dahil` },
  ];
  return { stats, sections: [side("EXPENSE", "gider", "Giderler"), side("INCOME", "gelir", "Gelirler")] };
}

/* ── Yıllar arası karşılaştırma: yalnızca kişinin organizatörü olduğu etkinlikler ── */
const MAX_EVENTS = 12;
const ownEvents = (user: SessionUser) => (isAdmin(user) ? {} : { roles: { some: { userId: user.id, role: "ORGANIZER" as const, revokedAt: null } } });

async function comparison(eventId: string, f: Filters, user: SessionUser) {
  const events = (await db.event.findMany({
    where: { ...ownEvents(user), ...((f.ilk || f.son) && { year: { ...(f.ilk && { gte: f.ilk }), ...(f.son && { lte: f.son }) } }) },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }], take: MAX_EVENTS,
    select: { id: true, name: true, year: true, settings: true, _count: { select: { teams: true, votes: true, games: { where: { finalSubmissionId: { not: null } } } } }, applications: { where: { emailVerifiedAt: { not: null } }, select: { status: true, invite: { select: { status: true } } } }, roles: { where: { role: "PARTICIPANT", revokedAt: null }, select: { userId: true } }, trainings: { select: { id: true, startsAt: true, status: true, plannedMinutes: true, actualMinutes: true, attendances: { select: { trainingId: true, userId: true, status: true } } } } },
  })).reverse();
  const rows = await Promise.all(events.map(async (e) => {
    const b = await budgetReport(e.id);
    const rules = readSettings(e.settings).attendance;
    const held = e.trainings.filter((x) => x.status !== "CANCELLED" && x.startsAt <= new Date());
    const recs = e.trainings.flatMap((x) => x.attendances);
    const apps = e.applications.map((a) => ({ status: a.status, invite: a.invite?.status ?? null }));
    const accepted = apps.filter(wasAccepted).length;
    return {
      id: e.id, label: `${e.year} · ${e.name}`, applied: apps.length, accepted, rate: percent(accepted, apps.length), participants: e.roles.length,
      attendance: held.length ? average(e.roles.map((r) => attendanceSummary(e.trainings, recs.filter((x) => x.userId === r.userId), rules).rate)) : null,
      hours: hours(held.reduce((a, x) => a + (x.actualMinutes ?? x.plannedMinutes), 0)),
      teams: e._count.teams, games: e._count.games, votes: e._count.votes,
      income: b.income.actual / 100, expense: b.expense.actual / 100, balance: b.balance / 100, per: b.participants ? Math.round(b.expense.actual / b.participants) / 100 : null,
    };
  }));
  type R = (typeof rows)[number];
  const metric = (id: string, title: string, col: (h: string) => Col, get: (r: R) => number | null): Section => {
    const max = col === p ? 100 : Math.max(1, ...rows.map((r) => get(r) ?? 0));
    return { id, title, half: true, cols: [t("Etkinlik"), col(title), { header: col === p ? "Fark (puan)" : "Fark", fmt: col === m ? "diffMoney" : "diff" }], rows: rows.map((r, x) => { const v = get(r), prev = x ? get(rows[x - 1]) : null; return { cells: [r.label, v, v !== null && prev !== null ? Math.round((v - prev) * 100) / 100 : null], strong: r.id === eventId, ...(v !== null && { bar: { a: Math.max(0, v), max } }) }; }) };
  };
  const now = rows.find((r) => r.id === eventId), at = rows.findIndex((r) => r.id === eventId), prev = at > 0 ? rows[at - 1] : null;
  const diff = (k: "applied" | "participants" | "games") => (now && prev ? `${prev.label}: ${int(prev[k])}` : "Önceki etkinlik yok");
  const stats: Stat[] = now ? [
    { label: "Başvuru", value: int(now.applied), hint: diff("applied") }, { label: "Katılımcı", value: int(now.participants), hint: diff("participants") }, { label: "Teslim edilen oyun", value: int(now.games), hint: diff("games") },
    { label: "Gerçekleşen gider", value: formatMoney(now.expense), hint: prev ? `${prev.label}: ${formatMoney(prev.expense)}` : "Önceki etkinlik yok" },
  ] : [];
  const table = (id: string, title: string, cols: Col[], get: (r: R) => (number | null)[]): Section => ({ id, title, cols: [t("Etkinlik"), ...cols], rows: rows.map((r) => ({ cells: [r.label, ...get(r)], strong: r.id === eventId })) });
  const sections = [
    table("ozet", "Başvuru ve eğitim", [i("Başvuru"), i("Kabul"), p("Kabul oranı"), i("Katılımcı"), p("Ortalama devam"), n("Eğitim saati")], (r) => [r.applied, r.accepted, r.rate, r.participants, r.attendance, r.hours]),
    table("jam", "Jam ve bütçe", [i("Takım"), i("Oyun"), i("Halk oyu"), m("Gelir"), m("Gider"), m("Bakiye"), m("Kişi başı gider")], (r) => [r.teams, r.games, r.votes, r.income, r.expense, r.balance, r.per]),
    metric("basvuru", "Başvuru sayısı", i, (r) => r.applied), metric("kabul", "Kabul oranı", p, (r) => r.rate), metric("devam", "Ortalama devam", p, (r) => r.attendance), metric("saat", "Eğitim saati", n, (r) => r.hours),
    metric("oyun", "Teslim edilen oyun", i, (r) => r.games), metric("gider", "Gerçekleşen gider", m, (r) => r.expense),
  ];
  sections[0].note = "Yalnızca organizatörü olduğunuz etkinlikler; en fazla son 12. Aşağıdaki farklar bir önceki etkinliğe göredir.";
  return { stats, sections };
}

export async function getReport(eventId: string, kind: ReportKind, input: Filters = {}): Promise<Report> {
  const user = await requireOrganizer(eventId);
  const event = await db.event.findUnique({ where: { id: eventId }, select: { name: true, year: true } });
  if (!event) throw notFound("Etkinlik bulunamadı.");
  const f = Object.fromEntries(Object.entries(input).filter(([k, v]) => v !== undefined && FILTERS[kind].includes(k as keyof Filters))) as Filters;
  const body = kind === "basvuru" ? applications(eventId, f) : kind === "egitim" ? trainings(eventId, f) : kind === "hakedis" ? payouts(eventId) : kind === "jam" ? jam(eventId) : kind === "butce" ? budget(eventId) : comparison(eventId, f, user);
  const [{ stats, sections }, faculty, department] = await Promise.all([body, f.fakulte ? db.faculty.findUnique({ where: { id: f.fakulte }, select: { name: true } }) : null, f.bolum ? db.department.findUnique({ where: { id: f.bolum }, select: { name: true } }) : null]);
  const filters = [f.kategori && CAT[f.kategori], f.fakulte && (faculty?.name ?? "Bilinmeyen fakülte"), f.bolum && (department?.name ?? "Bilinmeyen bölüm"), f.sinif && `${f.sinif}. sınıf`, (f.ilk || f.son) && `${f.ilk ?? "…"}–${f.son ?? "…"} yılları`].filter((x): x is string => !!x);
  return { kind, title: REPORTS[kind], eventName: `${event.name} ${event.year}`, filters, stats, sections };
}

/** Süzgeç seçenekleri: yalnızca bu etkinliğe başvuru gelmiş fakülte ve bölümler. */
export async function reportOptions(eventId: string) {
  const user = await requireOrganizer(eventId);
  const [faculties, departments, years] = await Promise.all([
    db.faculty.findMany({ where: { applications: { some: { eventId } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.department.findMany({ where: { applications: { some: { eventId } } }, select: { id: true, name: true, facultyId: true }, orderBy: { name: "asc" } }),
    db.event.findMany({ where: ownEvents(user), select: { year: true }, distinct: ["year"], orderBy: { year: "asc" } }),
  ]);
  return { faculties, departments, years: years.map((y) => y.year) };
}

export async function exportReport(eventId: string, kind: ReportKind, f: Filters, format: string) {
  const r = await getReport(eventId, kind, f);
  const user = await requireOrganizer(eventId);
  await audit({ actorId: user.id, eventId, action: "export", entityType: "Event", entityId: eventId, after: { kind: `report:${kind}`, format, filters: r.filters } });
  return r;
}
