import "server-only";
import type { EventRole } from "@prisma/client";
import { db } from "@/lib/db";
import { forbidden, notFound } from "@/lib/errors";
import { requireUser } from "@/modules/auth/session";
import { getEventRoles, isAdmin } from "@/modules/authz/policy";

/**
 * Kamp yetkileri (etkinlik rolü + eğitim ataması):
 *  - view:   organizatör, etkinliğin eğitmen/asistanları, kabul edilmiş katılımcılar
 *  - teach:  organizatör ya da BU eğitime atanmış eğitmen/asistan (materyal, soru yanıtlama, QR gösterme)
 *  - manage: yalnızca organizatör (oluşturma, iptal, süre onayı, hakediş)
 * Yetkisiz kullanıcıya eğitimin varlığı da sızdırılmaz (404).
 */
export type TrainingAccess = "view" | "teach" | "manage";

export async function requireTraining(trainingId: string, mode: TrainingAccess) {
  const user = await requireUser();
  const training = await db.training.findUnique({ where: { id: trainingId }, include: { staff: true } });
  if (!training) throw notFound("Eğitim bulunamadı.");
  const roles: EventRole[] = isAdmin(user) ? ["ORGANIZER"] : await getEventRoles(user.id, training.eventId);
  const isOrganizer = roles.includes("ORGANIZER");
  const isAssigned = training.staff.some((s) => s.userId === user.id);
  const isEventStaff = roles.includes("INSTRUCTOR") || roles.includes("ASSISTANT");
  const isParticipant = roles.includes("PARTICIPANT");
  const ok =
    mode === "manage" ? isOrganizer :
    mode === "teach" ? isOrganizer || isAssigned :
    isOrganizer || isEventStaff || isParticipant;
  if (!ok) {
    if (mode === "view" || !(isOrganizer || isEventStaff || isParticipant)) throw notFound("Eğitim bulunamadı.");
    throw forbidden("Bu eğitim için yetkiniz yok.");
  }
  return { user, training, isOrganizer, isAssigned, isParticipant };
}
