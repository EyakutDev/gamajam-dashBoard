import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fullName, formatDate } from "@/lib/utils";
import { enforce } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { getCurrentUser } from "@/modules/auth/session";
import { isAdmin } from "@/modules/authz/policy";
import { buildMenu } from "@/modules/panel/context";
import { fold, matches, variants, words } from "./logic";

/**
 * Hızlı arama (Ctrl+K). Her sonuç, kişinin zaten açabildiği bir sayfadır:
 * - herkes: yayımlanmış oyunlar, yayındaki ve arşivdeki etkinlikler
 * - etkinlikte görevi olan: kendi menüsü ve eğitimler
 * - organizatör: kendi etkinliklerinin başvuruları ve takımları
 * - sistem yöneticisi: bütün etkinlikler ve kullanıcılar
 */
export type SearchItem = { group: string; label: string; hint?: string; href: string };

const LIMIT = 6;
/** Her sözcük alanlardan en az birinde geçmeli */
const where = (q: string, fields: string[]) => ({ AND: words(q).map((w) => ({ OR: fields.flatMap((f) => variants(w).map((v) => ({ [f]: { contains: v, mode: "insensitive" as const } }))) })) });

export async function quickSearch(raw: string, currentEventId?: string): Promise<SearchItem[]> {
  const q = raw.trim().slice(0, 60);
  const user = await getCurrentUser();
  if (user) await enforce(`search:u:${user.id}`, 240, 60, "Çok hızlı arama; biraz bekleyin.");
  else await enforce(`search:ip:${(await requestMeta()).ip}`, 600, 60, "Bu ağdan çok fazla arama yapıldı.");

  const general: SearchItem[] = [
    { group: "Sayfalar", label: "Etkinlikler", href: "/etkinlikler" }, { group: "Sayfalar", label: "Oyunlar", href: "/oyunlar" },
    { group: "Sayfalar", label: "Arşiv", href: "/arsiv" }, { group: "Sayfalar", label: "Belge doğrula", href: "/sertifika-dogrula" },
    ...(user
      ? [{ group: "Sayfalar", label: "Panelim", href: "/panel" }, { group: "Sayfalar", label: "Bildirimler", href: "/panel/bildirimler" }, { group: "Sayfalar", label: "Belgelerim", href: "/panel/belgelerim" }, { group: "Sayfalar", label: "Hesabım", href: "/hesap" }]
      : [{ group: "Sayfalar", label: "Giriş yap", href: "/giris" }]),
    ...(isAdmin(user) ? [{ group: "Sayfalar", label: "Sistem yönetimi", href: "/panel/yonetim" }] : []),
  ];

  // Geçici şifresini değiştirmemiş hesap panele giremez; aramada da ziyaretçi gibidir
  const roles = user && !user.mustChangePassword
    ? isAdmin(user)
      ? (await db.event.findMany({ select: { id: true, name: true, year: true, roles: { where: { userId: user.id, revokedAt: null }, select: { role: true } } } })).map((e) => ({ ...e, roles: [...new Set(["ORGANIZER" as const, ...e.roles.map((r) => r.role)])] }))
      : Object.values((await db.eventRoleAssignment.findMany({ where: { userId: user.id, revokedAt: null }, select: { role: true, event: { select: { id: true, name: true, year: true } } } }))
          .reduce<Record<string, { id: string; name: string; year: number; roles: Prisma.EventRoleAssignmentGetPayload<object>["role"][] }>>((a, r) => { (a[r.event.id] ??= { ...r.event, roles: [] }).roles.push(r.role); return a; }, {}))
    : [];
  // Bulunulan etkinlik önce gelir
  const events = roles.sort((a, b) => Number(b.id === currentEventId) - Number(a.id === currentEventId) || b.year - a.year);
  const menu = events.flatMap((e) => buildMenu(e.id, e.roles).map((m) => ({ group: "Panel", label: m.label, hint: events.length > 1 ? e.name : undefined, href: m.href })));
  const unique = (items: SearchItem[]) => items.filter((x, i) => items.findIndex((y) => y.href === x.href) === i);

  if (fold(q).length < 2) {
    const here = events.find((e) => e.id === currentEventId);
    const pages = here ? menu.filter((m) => m.href.startsWith(`/panel/e/${here.id}`)) : events.slice(0, LIMIT).map((e) => ({ group: "Etkinliklerim", label: e.name, href: `/panel/e/${e.id}` }));
    return unique([...pages, ...general]).filter((x) => !q || matches(x.label, q));
  }

  const managed = events.filter((e) => e.roles.includes("ORGANIZER")).map((e) => e.id);
  const eventName = new Map(events.map((e) => [e.id, e.name]));
  // Jüri eğitim sayfalarını açamaz
  const inCamp = events.filter((e) => e.roles.some((r) => r !== "JURY")).map((e) => e.id);
  const [pubEvents, games, applications, teams, trainings, users] = await Promise.all([
    db.event.findMany({ where: { status: { in: ["PUBLISHED", "ARCHIVED"] }, ...where(q, ["name", "location"]) }, orderBy: { year: "desc" }, take: LIMIT, select: { slug: true, name: true, status: true, year: true } }),
    db.game.findMany({ where: { isPublished: true, ...where(q, ["title", "genre", "engine"]) }, orderBy: { publishedAt: "desc" }, take: LIMIT, select: { slug: true, title: true, event: { select: { name: true } } } }),
    managed.length ? db.application.findMany({ where: { eventId: { in: managed }, emailVerifiedAt: { not: null }, ...where(q, ["firstName", "lastName", "studentNo", "email"]) }, orderBy: { createdAt: "desc" }, take: LIMIT, select: { id: true, eventId: true, firstName: true, lastName: true, studentNo: true } }) : [],
    managed.length ? db.team.findMany({ where: { eventId: { in: managed }, ...where(q, ["name"]) }, take: LIMIT, select: { id: true, eventId: true, name: true } }) : [],
    inCamp.length ? db.training.findMany({ where: { eventId: { in: inCamp }, ...where(q, ["title", "location"]) }, orderBy: { startsAt: "desc" }, take: LIMIT, select: { id: true, eventId: true, title: true, startsAt: true } }) : [],
    isAdmin(user) && !user!.mustChangePassword ? db.user.findMany({ where: where(q, ["firstName", "lastName", "email"]), take: LIMIT, select: { email: true, firstName: true, lastName: true } }) : [],
  ]);
  return unique([
    ...[...menu, ...general].filter((x) => matches(`${x.label} ${x.hint ?? ""}`, q)).slice(0, 8),
    ...applications.map((a) => ({ group: "Başvurular", label: fullName(a), hint: `${a.studentNo} · ${eventName.get(a.eventId)}`, href: `/panel/e/${a.eventId}/basvurular/${a.id}` })),
    ...teams.map((t) => ({ group: "Takımlar", label: t.name, hint: eventName.get(t.eventId), href: `/panel/e/${t.eventId}/takim?t=${t.id}` })),
    ...trainings.map((t) => ({ group: "Eğitimler", label: t.title, hint: formatDate(t.startsAt, true), href: `/panel/e/${t.eventId}/egitim/${t.id}` })),
    ...games.map((g) => ({ group: "Oyunlar", label: g.title, hint: g.event.name, href: `/oyun/${g.slug}` })),
    ...pubEvents.map((e) => ({ group: "Etkinlikler", label: e.name, hint: String(e.year), href: e.status === "ARCHIVED" ? `/arsiv/${e.slug}` : `/etkinlik/${e.slug}` })),
    ...users.map((u) => ({ group: "Kullanıcılar", label: fullName(u), hint: u.email, href: `/panel/yonetim?q=${encodeURIComponent(u.email)}` })),
  ]);
}
