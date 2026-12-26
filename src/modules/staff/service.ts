import "server-only";
import type { EventRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { formatDate, formatMoney, fullName } from "@/lib/utils";
import { requireOrganizer } from "@/modules/authz/policy";
import { issueToken } from "@/modules/auth/tokens";
import { queueAndSend } from "@/modules/notify/email";
import { renderMessage } from "@/modules/notify/templates";
import { teamsChatLink } from "@/modules/notify/teams";
import { onParticipantLeft } from "@/modules/jam/teams";

export const ROLE_LABEL: Record<EventRole, string> = {
  ORGANIZER: "Organizatör",
  INSTRUCTOR: "Eğitmen",
  ASSISTANT: "Yardımcı eğitmen",
  JURY: "Jüri üyesi",
  PARTICIPANT: "Katılımcı",
};

export const assignSchema = z.object({
  email: z.string().trim().toLowerCase().email("Geçerli bir e-posta girin."),
  firstName: z.string().trim().min(2).max(60).optional(),
  lastName: z.string().trim().min(2).max(60).optional(),
  role: z.enum(["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY"]),
});

/**
 * Personel rolü atar. Hesap yoksa oluşturulur ve süreli aktivasyon bağlantısı e-postayla gönderilir.
 * Aynı kişide birden fazla rol olabilir; aynı rol iki kez atanamaz (DB kısıtı).
 */
export async function assignStaff(eventId: string, input: z.infer<typeof assignSchema>) {
  const actor = await requireOrganizer(eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  let user = await db.user.findUnique({ where: { email: input.email } });
  let activationLink: string | null = null;
  if (!user) {
    if (!input.firstName || !input.lastName) throw rule("Yeni kişi için ad ve soyad gerekli.");
    user = await db.user.create({ data: { email: input.email, firstName: input.firstName, lastName: input.lastName } });
    const token = await issueToken("ACCOUNT_ACTIVATION", 7 * 24 * 60, { userId: user.id });
    activationLink = `${env.APP_URL}/hesap/aktivasyon?token=${token}`;
  }
  const existing = await db.eventRoleAssignment.findUnique({ where: { eventId_userId_role: { eventId, userId: user.id, role: input.role } } });
  if (existing && !existing.revokedAt) throw rule("Bu kişi bu role zaten atanmış.");
  if (existing) await db.eventRoleAssignment.update({ where: { id: existing.id }, data: { revokedAt: null } });
  else await db.eventRoleAssignment.create({ data: { eventId, userId: user.id, role: input.role } });

  await queueAndSend({
    to: user.email,
    key: "staff.invite",
    eventId,
    vars: { firstName: user.firstName, eventName: event.name, role: ROLE_LABEL[input.role], link: activationLink ?? `${env.APP_URL}/panel/e/${eventId}` },
    related: { type: "User", id: user.id },
  });
  await audit({ actorId: actor.id, eventId, action: "role.assign", entityType: "User", entityId: user.id, after: { role: input.role } });
  return { userId: user.id, activationLink };
}

/** Rol geri alma: yetkiler anında düşer (her istekte DB'den okunur). */
export async function revokeRole(eventId: string, assignmentId: string, reason: string) {
  const actor = await requireOrganizer(eventId);
  const a = await db.eventRoleAssignment.findFirst({ where: { id: assignmentId, eventId, revokedAt: null } });
  if (!a) throw rule("Atama bulunamadı.");
  if (a.userId === actor.id && a.role === "ORGANIZER") {
    const others = await db.eventRoleAssignment.count({ where: { eventId, role: "ORGANIZER", revokedAt: null, NOT: { userId: actor.id } } });
    if (!others) throw rule("Etkinliğin son organizatörü kendini çıkaramaz.");
  }
  await db.$transaction(async (tx) => {
    await tx.eventRoleAssignment.update({ where: { id: a.id }, data: { revokedAt: new Date() } });
    // Katılımcı rolü geri alınınca takım üyeliği ve çalışma alanı erişimi de kalkar (kabul testi 12)
    if (a.role === "ORGANIZER") await tx.organizerTask.updateMany({ where: { eventId, assigneeId: a.userId, status: { not: "DONE" } }, data: { assigneeId: null } });
    if (a.role === "PARTICIPANT") await onParticipantLeft(eventId, a.userId, reason, actor.id, tx);
  });
  await audit({ actorId: actor.id, eventId, action: "role.revoke", entityType: "User", entityId: a.userId, before: { role: a.role }, reason });
}

/**
 * Eğitmen / yardımcı eğitmen için Teams davet mesajını şablondan üretir (atanan eğitimler ve ücret dahil)
 * ve Teams sohbet derin bağlantısı döndürür.
 *
 * Mesaj organizatörün ekranına düştüğü için içindeki etkinleştirme bağlantısı hesabı ele geçirmeye yeter. Bu yüzden
 * kişi BU etkinlikte görevli olmalı, bağlantı da yalnızca bu davetle açılmış hesaba verilmelidir; şifresi, başka
 * etkinlikte rolü ya da başvurusu olan kişi bağlantısını yalnızca kendi e-postasından alır.
 */
export async function buildInstructorTeamsMessage(eventId: string, userId: string) {
  const actor = await requireOrganizer(eventId);
  const roles = await db.eventRoleAssignment.findMany({ where: { eventId, userId, revokedAt: null, role: { in: ["INSTRUCTOR", "ASSISTANT"] } } });
  if (!roles.length) throw notFound("Bu etkinlikte böyle bir eğitmen yok.");
  const [event, user, staff, rate] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId } }),
    db.user.findUniqueOrThrow({ where: { id: userId }, include: { _count: { select: { applications: true, roles: { where: { NOT: { eventId } } } } } } }),
    db.trainingStaff.findMany({ where: { userId, training: { eventId } }, include: { training: true }, orderBy: { training: { startsAt: "asc" } } }),
    db.rateCard.findFirst({ where: { eventId, isActive: true, OR: [{ userId }, { userId: null, trainingId: null }] }, orderBy: [{ userId: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] }),
  ]);
  const roleLabel = roles.map((r) => ROLE_LABEL[r.role]).join(" / ") || "eğitmen";
  const trainings = staff.length
    ? staff.map((s) => `• ${s.training.title} – ${formatDate(s.training.startsAt, true)} (${s.training.location ?? "konum belirlenecek"})`).join("\n")
    : "• Program kesinleşince paylaşılacak";
  let link = `${env.APP_URL}/panel/e/${eventId}/egitmen`;
  if (!user.passwordHash && user.systemRole !== "ADMIN" && !user._count.applications && !user._count.roles) {
    const token = await issueToken("ACCOUNT_ACTIVATION", 7 * 24 * 60, { userId });
    link = `${env.APP_URL}/hesap/aktivasyon?token=${token}`;
  }
  const { text } = await renderMessage(eventId, "TEAMS", "teams.instructor.invite", {
    firstName: user.firstName,
    eventName: event.name,
    role: roleLabel.toLocaleLowerCase("tr-TR"),
    trainings,
    rate: rate ? `saatlik ${formatMoney(rate.hourlyRate)}` : "organizatörle görüşülecek",
    link,
    senderName: fullName(actor),
  });
  await audit({ actorId: actor.id, eventId, action: "teams.instructor_message", entityType: "User", entityId: userId });
  return { text, url: teamsChatLink(user.email, text), email: user.email };
}
