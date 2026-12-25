import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { publicFileUrl } from "@/modules/files/service";

/** Arşiv: arşivlenmiş etkinlikler ile tamamlanıp henüz arşive kaldırılmamış olanlar. */
export const archivedWhere: Prisma.EventWhereInput = { OR: [{ status: "ARCHIVED" }, { status: "PUBLISHED", phase: "COMPLETED" }] };
const PAGE = 12;

const cardSelect = {
  id: true, slug: true, name: true, year: true, description: true, status: true, phase: true, location: true,
  applicationStart: true, applicationEnd: true, jamStart: true, jamEnd: true, activeTheme: true,
  _count: { select: { games: { where: { isPublished: true } }, teams: true } },
} satisfies Prisma.EventSelect;
export type EventCardData = Prisma.EventGetPayload<{ select: typeof cardSelect }>;

const text = (q: string) => ({ contains: q, mode: "insensitive" as const });

export async function listArchive(opts: { year?: number; q?: string; page?: number }) {
  const now = new Date();
  const where: Prisma.EventWhereInput = {
    AND: [
      archivedWhere,
      ...(opts.year ? [{ year: opts.year }] : []),
      // Kişi adıyla arama bilerek yok; tema yalnızca açıklandıysa aranabilir
      ...(opts.q ? [{ OR: [{ name: text(opts.q) }, { description: text(opts.q) }, { jamTheme: { title: text(opts.q), revealAt: { lte: now } } }, { games: { some: { isPublished: true, title: text(opts.q) } } }, { teams: { some: { name: text(opts.q) } } }] }] : []),
    ],
  };
  const page = Math.max(1, opts.page ?? 1);
  const [items, total, years] = await Promise.all([
    db.event.findMany({
      where, orderBy: [{ year: "desc" }, { jamEnd: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], skip: (page - 1) * PAGE, take: PAGE,
      select: { ...cardSelect, jamTheme: { select: { title: true, revealAt: true } } },
    }),
    db.event.count({ where }),
    db.event.findMany({ where: archivedWhere, select: { year: true }, distinct: ["year"], orderBy: { year: "desc" } }),
  ]);
  return { items: items.map(({ jamTheme, ...e }) => ({ ...e, theme: jamTheme && jamTheme.revealAt <= now ? jamTheme.title : null })), total, page, pageSize: PAGE, years: years.map((y) => y.year) };
}

/** Yayındaki etkinlikler (sürenler) ve geçmiştekilerin kısa listesi. */
export async function listEvents() {
  const [active, past, pastTotal] = await Promise.all([
    db.event.findMany({ where: { status: "PUBLISHED", phase: { not: "COMPLETED" } }, orderBy: [{ year: "desc" }, { createdAt: "desc" }], select: cardSelect }),
    db.event.findMany({ where: archivedWhere, orderBy: [{ year: "desc" }, { createdAt: "desc" }], take: 3, select: cardSelect }),
    db.event.count({ where: archivedWhere }),
  ]);
  return { active, past, pastTotal };
}

const person = { select: { id: true, firstName: true, lastName: true } } as const;
const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();
const byName = (a: string, b: string) => a.localeCompare(b, "tr");

/** Tek kişiyi ele verebilecek küçük gruplar "Diğer" altında toplanır. */
export function mergeSmall(rows: { label: string; n: number }[], min = 3) {
  const big = rows.filter((r) => r.n >= min).sort((a, b) => b.n - a.n || byName(a.label, b.label));
  const rest = rows.filter((r) => r.n < min).reduce((s, r) => s + r.n, 0);
  return rest ? [...big, { label: "Diğer", n: rest }] : big;
}

/**
 * Arşiv sayfasının verisi. Yalnızca yayımlanabilir alanlar SEÇİLİR: e-posta, telefon, öğrenci numarası,
 * not ortalaması, puan, ücret ve sponsor tutarı sorguya hiç girmez.
 */
export async function getArchive(slug: string) {
  const now = new Date();
  const e = await db.event.findFirst({
    where: { slug, ...archivedWhere },
    select: {
      ...cardSelect, archivedAt: true, resultsAt: true, trainingStart: true, trainingEnd: true,
      jamTheme: { select: { title: true, description: true, revealAt: true } },
      roles: { where: { role: { in: ["ORGANIZER", "JURY"] } }, select: { role: true, revokedAt: true, createdAt: true, user: person } },
      sponsors: { orderBy: [{ category: "asc" }, { order: "asc" }], select: { id: true, name: true, logoUrl: true, url: true, category: true } },
      trainings: { where: { status: { not: "CANCELLED" } }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, description: true, startsAt: true, plannedMinutes: true, actualMinutes: true, staff: { select: { role: true, user: person } } } },
      teams: { orderBy: { name: "asc" }, select: { id: true, name: true, description: true, logoUrl: true, members: { select: { category: true, user: person } }, game: { select: { slug: true, title: true, isPublished: true } } } },
      games: { where: { isPublished: true }, orderBy: { title: "asc" }, select: { id: true, slug: true, title: true, description: true, genre: true, trailerUrl: true, coverFile: { select: { key: true } }, team: { select: { name: true } }, finalSubmission: { select: { isHtml5: true } } } },
      awardCategories: { orderBy: { order: "asc" }, select: { id: true, name: true, awards: { where: { game: { isPublished: true } }, orderBy: { place: "asc" }, select: { place: true, game: { select: { slug: true, title: true, team: { select: { name: true } } } } } } } },
      media: { where: { visibility: "PUBLIC", status: "VISIBLE" }, orderBy: { createdAt: "asc" }, take: 60, select: { id: true, caption: true, videoUrl: true, file: { select: { key: true, visibility: true, status: true } } } },
    },
  });
  if (!e) return null;

  const [applied, accepted, votes, departments] = await Promise.all([
    db.application.count({ where: { eventId: e.id, emailVerifiedAt: { not: null } } }),
    db.application.count({ where: { eventId: e.id, status: "ACCEPTED" } }),
    db.publicVote.count({ where: { eventId: e.id } }),
    db.application.groupBy({ by: ["departmentId"], where: { eventId: e.id, emailVerifiedAt: { not: null } }, _count: true }),
  ]);
  const names = new Map((await db.department.findMany({ where: { id: { in: departments.map((d) => d.departmentId) } }, select: { id: true, name: true } })).map((d) => [d.id, d.name]));

  // Kadro etkinliğin bittiği andaki hâliyle gösterilir: sonradan verilen ya da alınan yetki arşivi değiştirmez
  const end = e.archivedAt ?? now;
  const staff = (role: "ORGANIZER" | "JURY") => e.roles.filter((r) => r.role === role && r.createdAt <= end && (!r.revokedAt || r.revokedAt > end)).map((r) => fullName(r.user)).sort(byName);
  const trainers = (role: "INSTRUCTOR" | "ASSISTANT") => [...new Map(e.trainings.flatMap((t) => t.staff.filter((s) => s.role === role)).map((s) => [s.user.id, fullName(s.user)])).values()].sort(byName);
  const minutes = e.trainings.reduce((n, t) => n + (t.actualMinutes ?? t.plannedMinutes), 0);
  const members = e.teams.flatMap((t) => t.members);
  const resultsVisible = !!e.resultsAt && e.resultsAt <= now;

  const { roles: _roles, awardCategories, games, media, jamTheme, trainings, teams, ...event } = e;
  return {
    event,
    jamTheme: jamTheme && jamTheme.revealAt <= now ? { title: jamTheme.title, description: jamTheme.description } : null,
    people: { organizers: staff("ORGANIZER"), jury: staff("JURY"), instructors: trainers("INSTRUCTOR"), assistants: trainers("ASSISTANT") },
    trainings: trainings.map((t) => ({ id: t.id, title: t.title, description: t.description, startsAt: t.startsAt, minutes: t.actualMinutes ?? t.plannedMinutes, staff: t.staff.map((s) => fullName(s.user)) })),
    teams: teams.map((t) => ({
      id: t.id, name: t.name, description: t.description, logoUrl: t.logoUrl,
      members: t.members.map((m) => ({ id: m.user.id, name: fullName(m.user), category: m.category })).sort((a, b) => byName(a.name, b.name)),
      game: t.game?.isPublished ? { slug: t.game.slug, title: t.game.title } : null,
    })),
    games: games.map(({ coverFile, ...g }) => ({ ...g, coverUrl: coverFile ? publicFileUrl(coverFile.key) : null })),
    awards: resultsVisible ? awardCategories.filter((c) => c.awards.length) : [],
    // Özel depodaki dosyanın adresi hiçbir koşulda dışarı verilmez
    photos: media.filter((m) => m.file?.visibility === "PUBLIC" && m.file.status === "READY").map((m) => ({ id: m.id, caption: m.caption, url: publicFileUrl(m.file!.key) })),
    videos: [...games.map((g) => ({ id: g.id, title: g.title, url: g.trailerUrl })), ...media.map((m) => ({ id: m.id, title: m.caption ?? "Etkinlik videosu", url: m.videoUrl }))].filter((v): v is { id: string; title: string; url: string } => !!v.url),
    stats: {
      applied, accepted, votes, teams: teams.length, games: games.length, participants: members.length,
      programmers: members.filter((m) => m.category === "PROGRAMMER").length, designers: members.filter((m) => m.category === "DESIGNER").length,
      trainingHours: Math.round((minutes / 60) * 10) / 10,
      departments: mergeSmall(departments.map((d) => ({ label: names.get(d.departmentId) ?? "Bilinmiyor", n: d._count }))),
    },
  };
}
