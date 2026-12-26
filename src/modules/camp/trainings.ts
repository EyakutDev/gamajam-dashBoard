import "server-only";
import type { MaterialType, StaffRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { forbidden, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { parseLocalDateTime } from "@/lib/time";
import { formatDate } from "@/lib/utils";
import { requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { claimFile } from "@/modules/files/service";
import { queueEmail } from "@/modules/notify/email";
import { notify } from "@/modules/notify/notifications";
import { requireTraining } from "./access";

const localDate = z.preprocess((v) => parseLocalDateTime(v) ?? v, z.date({ message: "Geçerli bir tarih ve saat girin." }));

export const trainingSchema = z
  .object({
    title: z.string().trim().min(3, "Başlık en az 3 karakter.").max(120),
    description: z.string().trim().max(4000).optional(),
    location: z.string().trim().max(160).optional(),
    startsAt: localDate,
    endsAt: localDate,
  })
  .refine((t) => t.endsAt > t.startsAt, { path: ["endsAt"], message: "Bitiş başlangıçtan sonra olmalı." })
  .refine((t) => t.endsAt.getTime() - t.startsAt.getTime() <= 12 * 3600e3, { path: ["endsAt"], message: "Bir eğitim en fazla 12 saat sürebilir." });

const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);

export async function createTraining(eventId: string, input: z.infer<typeof trainingSchema>) {
  const me = await requireOrganizer(eventId);
  const t = await db.training.create({ data: { eventId, ...input, plannedMinutes: minutesBetween(input.startsAt, input.endsAt) } });
  await audit({ actorId: me.id, eventId, action: "training.create", entityType: "Training", entityId: t.id, after: input });
  return t;
}

/** Katılımcılar ve atanmış personel zaman/konum değişikliğinden e-posta ve bildirimle haberdar edilir. */
async function announceChange(trainingId: string, cancelled: boolean) {
  const t = await db.training.findUniqueOrThrow({ where: { id: trainingId }, include: { staff: { include: { user: true } } } });
  const participants = await db.eventRoleAssignment.findMany({ where: { eventId: t.eventId, role: "PARTICIPANT", revokedAt: null }, include: { user: true } });
  const people = [...participants.map((p) => p.user), ...t.staff.map((s) => s.user)];
  const link = `${env.APP_URL}/panel/e/${t.eventId}/egitim/${t.id}`;
  const when = cancelled ? "İPTAL EDİLDİ" : `${formatDate(t.startsAt, true)} – ${formatDate(t.endsAt, true)}`;
  await notify(people.map((u) => u.id), { type: "training", title: cancelled ? `İptal: ${t.title}` : `Program değişti: ${t.title}`, body: when, link: `/panel/e/${t.eventId}/egitim/${t.id}`, dedupeKey: `training:${t.id}:${t.updatedAt.getTime()}` });
  for (const u of people) {
    await queueEmail({ to: u.email, key: "training.changed", eventId: t.eventId, vars: { firstName: u.firstName, title: t.title, when, location: t.location ?? "—", link }, related: { type: "Training", id: t.id } });
  }
}

export async function updateTraining(trainingId: string, input: z.infer<typeof trainingSchema>, notifyPeople: boolean) {
  const { user, training } = await requireTraining(trainingId, "manage");
  if (training.status !== "SCHEDULED") throw rule("Tamamlanmış ya da iptal edilmiş eğitim düzenlenemez.");
  const timeChanged = training.startsAt.getTime() !== input.startsAt.getTime() || training.endsAt.getTime() !== input.endsAt.getTime() || (training.location ?? "") !== (input.location ?? "");
  await db.training.update({ where: { id: trainingId }, data: { ...input, plannedMinutes: minutesBetween(input.startsAt, input.endsAt) } });
  await audit({ actorId: user.id, eventId: training.eventId, action: "training.update", entityType: "Training", entityId: trainingId, before: { startsAt: training.startsAt, endsAt: training.endsAt, location: training.location }, after: input });
  if (timeChanged && notifyPeople) await announceChange(trainingId, false);
}

export async function cancelTraining(trainingId: string, reason: string) {
  const { user, training } = await requireTraining(trainingId, "manage");
  if (training.status === "CANCELLED") throw rule("Eğitim zaten iptal edilmiş.");
  if (reason.trim().length < 5) throw rule("İptal gerekçesi yazın.");
  const paid = await db.payout.count({ where: { trainingId, status: { not: "PENDING" } } });
  if (paid) throw rule("Onaylanmış hakedişi olan eğitim iptal edilemez; önce hakedişleri düzeltin.");
  await db.$transaction([
    db.training.update({ where: { id: trainingId }, data: { status: "CANCELLED" } }),
    db.payout.deleteMany({ where: { trainingId, status: "PENDING" } }), // iptal edilen eğitim için hakediş oluşmaz
  ]);
  await audit({ actorId: user.id, eventId: training.eventId, action: "training.cancel", entityType: "Training", entityId: trainingId, reason });
  await announceChange(trainingId, true);
}

/* ── Personel ataması ── */
export async function assignTrainingStaff(trainingId: string, userId: string, role: StaffRole) {
  const { user, training } = await requireTraining(trainingId, "manage");
  const eventRole = await db.eventRoleAssignment.findFirst({ where: { eventId: training.eventId, userId, role, revokedAt: null } });
  if (!eventRole) throw rule(`Kişinin bu etkinlikte ${role === "INSTRUCTOR" ? "eğitmen" : "asistan"} rolü yok. Önce “Ekip ve roller” sayfasından rol atayın.`);
  await db.trainingStaff.upsert({ where: { trainingId_userId: { trainingId, userId } }, create: { trainingId, userId, role }, update: { role } });
  await notify([userId], { type: "training", title: "Eğitime atandınız", body: `${training.title} · ${formatDate(training.startsAt, true)}`, link: `/panel/e/${training.eventId}/egitim/${trainingId}`, dedupeKey: `staff:${trainingId}:${userId}` });
  await audit({ actorId: user.id, eventId: training.eventId, action: "training.staff_assign", entityType: "Training", entityId: trainingId, after: { userId, role } });
}

export async function removeTrainingStaff(trainingId: string, userId: string) {
  const { user, training } = await requireTraining(trainingId, "manage");
  const locked = await db.payout.count({ where: { trainingId, userId, status: { not: "PENDING" } } });
  if (locked) throw rule("Bu kişinin onaylanmış hakedişi var; atama kaldırılamaz.");
  await db.$transaction([
    db.payout.deleteMany({ where: { trainingId, userId, status: "PENDING" } }),
    db.trainingStaff.deleteMany({ where: { trainingId, userId } }),
  ]);
  await audit({ actorId: user.id, eventId: training.eventId, action: "training.staff_remove", entityType: "Training", entityId: trainingId, after: { userId } });
}

/* ── Listeleme ── */
export async function listTrainings(eventId: string) {
  await requireEventRole(eventId, ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "PARTICIPANT"]);
  return db.training.findMany({
    where: { eventId },
    orderBy: { startsAt: "asc" },
    include: { staff: { include: { user: { select: { id: true, firstName: true, lastName: true } } } }, _count: { select: { attendances: true, materials: true, questions: { where: { answer: null } } } } },
  });
}

export async function getTrainingDetail(trainingId: string) {
  const access = await requireTraining(trainingId, "view");
  const [training, myFeedback, feedbackStats] = await Promise.all([
    db.training.findUniqueOrThrow({
      where: { id: trainingId },
      include: {
        staff: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        materials: { orderBy: { createdAt: "desc" }, include: { uploader: { select: { firstName: true, lastName: true } }, file: { select: { id: true, originalName: true, size: true } } } },
        questions: { orderBy: { createdAt: "desc" }, include: { author: { select: { id: true, firstName: true, lastName: true } }, answeredBy: { select: { firstName: true, lastName: true } } } },
      },
    }),
    db.trainingFeedback.findUnique({ where: { trainingId_userId: { trainingId, userId: access.user.id } } }),
    db.trainingFeedback.aggregate({ where: { trainingId }, _avg: { rating: true }, _count: true }),
  ]);
  // Geri bildirim yorumları yalnızca organizatör ve eğitimin personeli tarafından görülür
  const feedbacks = access.isOrganizer || access.isAssigned
    ? await db.trainingFeedback.findMany({ where: { trainingId }, orderBy: { createdAt: "desc" }, select: { id: true, rating: true, comment: true, createdAt: true } })
    : [];
  return { ...access, training, myFeedback, feedbackStats, feedbacks };
}

/* ── Materyal ── */
export const materialSchema = z
  .object({
    type: z.enum(["NOTE", "SLIDE", "PDF", "CODE", "VIDEO", "LINK"]),
    title: z.string().trim().min(2).max(140),
    body: z.string().trim().max(20000).optional(),
    url: z.string().trim().url("Geçerli bir bağlantı girin.").refine((u) => /^https?:\/\//.test(u), "http(s) bağlantısı olmalı.").optional(),
    fileId: z.string().optional(),
  })
  .refine((m) => m.body || m.url || m.fileId, { message: "Not metni, bağlantı ya da dosyadan en az biri gerekli.", path: ["body"] });

export async function addMaterial(trainingId: string, input: z.infer<typeof materialSchema>) {
  const { user, training } = await requireTraining(trainingId, "teach");
  let fileId: string | undefined;
  if (input.fileId) fileId = (await claimFile(input.fileId, "MATERIAL")).id;
  const m = await db.trainingMaterial.create({ data: { trainingId, uploaderId: user.id, type: input.type as MaterialType, title: input.title, body: input.body, url: input.url, fileId } });
  if (fileId) await db.fileObject.update({ where: { id: fileId }, data: { eventId: training.eventId } });
  const participants = await db.eventRoleAssignment.findMany({ where: { eventId: training.eventId, role: "PARTICIPANT", revokedAt: null }, select: { userId: true } });
  await notify(participants.map((p) => p.userId), { type: "material", title: `Yeni materyal: ${input.title}`, body: training.title, link: `/panel/e/${training.eventId}/egitim/${trainingId}`, dedupeKey: `material:${m.id}` });
  await audit({ actorId: user.id, eventId: training.eventId, action: "material.add", entityType: "TrainingMaterial", entityId: m.id });
}

export async function deleteMaterial(materialId: string) {
  const m = await db.trainingMaterial.findUnique({ where: { id: materialId } });
  if (!m) throw notFound();
  const { user, training, isOrganizer } = await requireTraining(m.trainingId, "teach");
  if (!isOrganizer && m.uploaderId !== user.id) throw rule("Yalnızca kendi eklediğiniz materyali silebilirsiniz.");
  await db.trainingMaterial.delete({ where: { id: materialId } });
  await audit({ actorId: user.id, eventId: training.eventId, action: "material.delete", entityType: "TrainingMaterial", entityId: materialId });
}

/** Dosyalı materyal: yalnızca eğitimi görebilen kullanıcıya kısa süreli imzalı bağlantı. */
export async function materialFileUrl(materialId: string) {
  const m = await db.trainingMaterial.findUnique({ where: { id: materialId } });
  if (!m?.fileId) throw notFound();
  const { user, training } = await requireTraining(m.trainingId, "view");
  const { signedUrlFor } = await import("@/modules/files/service");
  await audit({ actorId: user.id, eventId: training.eventId, action: "material.download", entityType: "TrainingMaterial", entityId: materialId });
  return signedUrlFor(m.fileId, user.id, training.eventId);
}

/* ── Soru-cevap ── */
export async function askQuestion(trainingId: string, body: string) {
  const { user, training } = await requireTraining(trainingId, "view");
  const text = body.trim();
  if (text.length < 5 || text.length > 2000) throw rule("Soru 5–2000 karakter olmalı.");
  await enforce(`question:${user.id}`, 10, 3600, "Çok fazla soru gönderdiniz; biraz sonra tekrar deneyin.");
  const q = await db.trainingQuestion.create({ data: { trainingId, authorId: user.id, body: text } });
  const staff = await db.trainingStaff.findMany({ where: { trainingId }, select: { userId: true } });
  await notify(staff.map((s) => s.userId), { type: "question", title: "Yeni soru", body: `${training.title}: ${text.slice(0, 80)}`, link: `/panel/e/${training.eventId}/egitim/${trainingId}#sorular`, dedupeKey: `question:${q.id}` });
}

export async function answerQuestion(questionId: string, answer: string) {
  const q = await db.trainingQuestion.findUnique({ where: { id: questionId } });
  if (!q) throw notFound();
  const { user, training } = await requireTraining(q.trainingId, "teach");
  const text = answer.trim();
  if (text.length < 2 || text.length > 4000) throw rule("Yanıt 2–4000 karakter olmalı.");
  await db.trainingQuestion.update({ where: { id: questionId }, data: { answer: text, answeredById: user.id, answeredAt: new Date() } });
  await notify([q.authorId], { type: "question", title: "Sorun yanıtlandı", body: training.title, link: `/panel/e/${training.eventId}/egitim/${training.id}#sorular`, dedupeKey: `answer:${questionId}:${Date.now()}` });
  await audit({ actorId: user.id, eventId: training.eventId, action: "question.answer", entityType: "TrainingQuestion", entityId: questionId });
}

/* ── Geri bildirim: yalnızca katılımcı, yalnızca eğitim başladıktan sonra, kişi başı bir kez (güncellenebilir) ── */
export const feedbackSchema = z.object({ rating: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."), comment: z.string().trim().max(1500).optional() });

export async function giveFeedback(trainingId: string, input: z.infer<typeof feedbackSchema>) {
  const { user, training, isParticipant } = await requireTraining(trainingId, "view");
  if (!isParticipant) throw forbidden("Geri bildirimi yalnızca katılımcılar verebilir.");
  if (training.status === "CANCELLED") throw rule("İptal edilen eğitime geri bildirim verilemez.");
  if (training.startsAt > new Date()) throw rule("Geri bildirim eğitim başladıktan sonra açılır.");
  await db.trainingFeedback.upsert({
    where: { trainingId_userId: { trainingId, userId: user.id } },
    create: { trainingId, userId: user.id, rating: input.rating, comment: input.comment },
    update: { rating: input.rating, comment: input.comment },
  });
}
