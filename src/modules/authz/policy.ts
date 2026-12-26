import "server-only";
import type { EventRole } from "@prisma/client";
import { cache } from "react";
import { db } from "@/lib/db";
import { forbidden, notFound } from "@/lib/errors";
import { requireUser, getCurrentUser, type SessionUser } from "@/modules/auth/session";

/**
 * Sunucu tarafı yetkilendirmenin tek kaynağı.
 * Üç katman: (1) sistem rolü, (2) etkinlik bazlı rol, (3) kaynak sahipliği.
 * Her servis fonksiyonu bu yardımcıları çağırır; istemciden gelen hiçbir rol bilgisine güvenilmez.
 */

export const getEventRoles = cache(async (userId: string, eventId: string): Promise<EventRole[]> => {
  const rows = await db.eventRoleAssignment.findMany({
    where: { userId, eventId, revokedAt: null },
    select: { role: true },
  });
  return rows.map((r) => r.role);
});

export const isAdmin = (u: Pick<SessionUser, "systemRole"> | null) => u?.systemRole === "ADMIN";

/**
 * Yönetici her etkinlikte organizatör sayılır, ama jüri, eğitmen ya da katılımcı yerine geçmez:
 * o rollerin işlemleri kişiye bağlıdır (ör. atanmamış birinin puanı yarışma sonucunu değiştirmemeli).
 */
export async function hasEventRole(user: SessionUser | null, eventId: string, roles: EventRole[]) {
  if (!user) return false;
  if (isAdmin(user) && roles.includes("ORGANIZER")) return true;
  const mine = await getEventRoles(user.id, eventId);
  return mine.some((r) => roles.includes(r));
}

/** Rol yoksa 403. Organizatör olmayan biri için etkinliğin var olup olmadığı da sızdırılmaz. */
export async function requireEventRole(eventId: string, roles: EventRole[]) {
  const user = await requireUser();
  if (!(await hasEventRole(user, eventId, roles))) throw forbidden();
  return user;
}

export const requireOrganizer = (eventId: string) => requireEventRole(eventId, ["ORGANIZER"]);

/** Etkinliği bulur; yayında değilse yalnızca organizatör görebilir. */
export async function getVisibleEvent(slugOrId: string) {
  const event = await db.event.findFirst({ where: { OR: [{ slug: slugOrId }, { id: slugOrId }] } });
  if (!event) throw notFound("Etkinlik bulunamadı.");
  if (event.status === "DRAFT") {
    const user = await getCurrentUser();
    if (!(await hasEventRole(user, event.id, ["ORGANIZER"]))) throw notFound("Etkinlik bulunamadı.");
  }
  return event;
}

/** Kullanıcının etkinlikteki aktif takımı. */
export async function getMyTeamId(userId: string, eventId: string) {
  const m = await db.teamMember.findUnique({ where: { eventId_userId: { eventId, userId } } });
  return m?.teamId ?? null;
}

export async function requireTeamMember(teamId: string) {
  const user = await requireUser();
  const team = await db.team.findUnique({ where: { id: teamId } });
  if (!team) throw notFound();
  if (await hasEventRole(user, team.eventId, ["ORGANIZER"])) return { user, team, asOrganizer: true };
  const member = await db.teamMember.findFirst({ where: { teamId, userId: user.id } });
  if (!member) throw forbidden();
  return { user, team, asOrganizer: false };
}
