import "server-only";
import type { AttendanceStatus } from "@prisma/client";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { forbidden, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { requireUser } from "@/modules/auth/session";
import { getEventRoles, requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { readSettings } from "@/modules/events/settings";
import { requireTraining } from "./access";
import { attendanceSummary, checkInOpen, CHECKIN_OPENS_BEFORE_MIN, signQr, statusForCheckIn, verifyQr } from "./logic";

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = { PRESENT: "Katıldı", LATE: "Geç kaldı", EXCUSED: "Mazeretli", ABSENT: "Gelmedi" };

async function rulesFor(eventId: string) {
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  return readSettings(ev.settings).attendance;
}

/**
 * Eğitmen/organizatör ekranında gösterilen dönen QR. Anahtar her `qrValiditySeconds` saniyede bir değişir;
 * ekran görüntüsüyle paylaşılan eski kod kısa sürede geçersizleşir (kabul testi 08).
 */
export async function currentQr(trainingId: string) {
  const { training } = await requireTraining(trainingId, "teach");
  if (training.status === "CANCELLED") throw rule("İptal edilen eğitim için yoklama alınamaz.");
  const s = await rulesFor(training.eventId);
  const now = Date.now();
  const open = checkInOpen(now, training);
  const token = signQr(training.id, now, s.qrValiditySeconds, env.APP_SECRET);
  const url = `${env.APP_URL}/yoklama?k=${encodeURIComponent(token)}`;
  const svg = open ? await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#22211F", light: "#FFFDF8" } }) : null;
  const elapsed = (now / 1000) % s.qrValiditySeconds;
  const count = await db.attendance.count({ where: { trainingId } });
  return { svg, url: open ? url : null, open, refreshInMs: Math.ceil((s.qrValiditySeconds - elapsed) * 1000), validity: s.qrValiditySeconds, count, opensAt: new Date(training.startsAt.getTime() - CHECKIN_OPENS_BEFORE_MIN * 60e3) };
}

/** Katılımcının QR okutması. Aynı kişinin ikinci okutması yeni kayıt oluşturmaz (kabul testi 09). */
export async function checkIn(token: string) {
  const user = await requireUser();
  const { ip } = await requestMeta();
  await enforce(`checkin:user:${user.id}`, 20, 600, "Çok fazla deneme yaptınız; birkaç dakika sonra tekrar deneyin.");
  await enforce(`checkin:ip:${ip}`, 120, 600);
  const trainingId = token.split(".")[0] ?? "";
  const training = await db.training.findUnique({ where: { id: trainingId } });
  if (!training) throw rule("Geçersiz yoklama kodu.");
  const s = await rulesFor(training.eventId);
  const now = Date.now();
  const check = verifyQr(token, now, s.qrValiditySeconds, env.APP_SECRET);
  if (!check.ok) {
    await audit({ actorId: user.id, eventId: training.eventId, action: "attendance.qr_rejected", entityType: "Training", entityId: training.id, after: { reason: check.reason }, ip });
    throw rule(check.reason === "expired" ? "Kodun süresi doldu. Ekrandaki güncel kodu okut." : "Geçersiz yoklama kodu.");
  }
  if (!checkInOpen(now, training)) throw rule("Bu eğitim için yoklama şu an açık değil.");
  const roles = await getEventRoles(user.id, training.eventId);
  if (!roles.includes("PARTICIPANT")) throw forbidden("Yoklama yalnızca kabul edilmiş katılımcılar içindir.");

  const existing = await db.attendance.findUnique({ where: { trainingId_userId: { trainingId: training.id, userId: user.id } } });
  if (existing) return { already: true, status: existing.status, title: training.title, eventId: training.eventId };
  const status = statusForCheckIn(now, training.startsAt, s.lateAfterMinutes);
  try {
    await db.attendance.create({ data: { trainingId: training.id, userId: user.id, status, method: "QR" } });
  } catch (e) {
    if (isUniqueViolation(e)) return { already: true, status, title: training.title, eventId: training.eventId }; // eşzamanlı çift okutma
    throw e;
  }
  await audit({ actorId: user.id, eventId: training.eventId, action: "attendance.qr", entityType: "Training", entityId: training.id, after: { status }, ip });
  return { already: false, status, title: training.title, eventId: training.eventId };
}

/** Elle yoklama/düzeltme: her değişiklik eski ve yeni durumla, kim ve neden bilgisiyle saklanır. */
export async function setAttendance(trainingId: string, userId: string, status: AttendanceStatus, reason: string) {
  const { user, training } = await requireTraining(trainingId, "teach");
  if (training.status === "CANCELLED") throw rule("İptal edilen eğitimde yoklama değiştirilemez.");
  if (training.startsAt.getTime() - CHECKIN_OPENS_BEFORE_MIN * 60e3 > Date.now()) throw rule("Henüz başlamamış eğitim için yoklama girilemez.");
  const roles = await getEventRoles(userId, training.eventId);
  if (!roles.includes("PARTICIPANT")) throw notFound("Katılımcı bulunamadı.");
  const existing = await db.attendance.findUnique({ where: { trainingId_userId: { trainingId, userId } } });
  if (existing?.status === status) return;
  if (existing && reason.trim().length < 3) throw rule("Mevcut kaydı değiştirmek için gerekçe yazın.");
  await db.$transaction(async (tx) => {
    const a = existing
      ? await tx.attendance.update({ where: { id: existing.id }, data: { status, method: "MANUAL", note: reason || existing.note } })
      : await tx.attendance.create({ data: { trainingId, userId, status, method: "MANUAL", note: reason || null } });
    await tx.attendanceChange.create({ data: { attendanceId: a.id, oldStatus: existing?.status ?? null, newStatus: status, actorId: user.id, reason: reason || null } });
  });
  await audit({ actorId: user.id, eventId: training.eventId, action: "attendance.manual", entityType: "Attendance", entityId: `${trainingId}:${userId}`, before: { status: existing?.status ?? null }, after: { status }, reason });
}

export async function attendanceHistory(trainingId: string, userId: string) {
  await requireTraining(trainingId, "teach");
  return db.attendanceChange.findMany({
    where: { attendance: { trainingId, userId } }, orderBy: { createdAt: "desc" },
    include: { actor: { select: { firstName: true, lastName: true } } },
  });
}

async function participantsOf(eventId: string) {
  const rows = await db.eventRoleAssignment.findMany({
    where: { eventId, role: "PARTICIPANT", revokedAt: null },
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true, studentNo: true } } },
    orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
  });
  return rows.map((r) => r.user);
}

/** Organizatör yoklama matrisi: katılımcı × eğitim, kişi başı devam oranı ve uygunluk. */
export async function attendanceMatrix(eventId: string) {
  await requireOrganizer(eventId);
  const [rules, trainings, people, records] = await Promise.all([
    rulesFor(eventId),
    db.training.findMany({ where: { eventId }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, endsAt: true, status: true } }),
    participantsOf(eventId),
    db.attendance.findMany({ where: { training: { eventId } }, select: { trainingId: true, userId: true, status: true, method: true } }),
  ]);
  const byUser = new Map<string, typeof records>();
  for (const r of records) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  const rows = people.map((p) => {
    const recs = byUser.get(p.id) ?? [];
    return { user: p, cells: new Map(recs.map((r) => [r.trainingId, r])), summary: attendanceSummary(trainings, recs, rules) };
  });
  return { rules, trainings, rows };
}

/** Katılımcının kendi pasaportu. */
export async function myPassport(eventId: string) {
  const user = await requireEventRole(eventId, ["PARTICIPANT"]);
  const [rules, trainings, records] = await Promise.all([
    rulesFor(eventId),
    db.training.findMany({ where: { eventId }, orderBy: { startsAt: "asc" }, select: { id: true, title: true, startsAt: true, endsAt: true, status: true, location: true } }),
    db.attendance.findMany({ where: { userId: user.id, training: { eventId } }, select: { trainingId: true, status: true, checkedInAt: true, method: true } }),
  ]);
  return { user, rules, trainings, records: new Map(records.map((r) => [r.trainingId, r])), summary: attendanceSummary(trainings, records, rules) };
}

/** Devam şartı (sertifika ve jam katılımı için diğer modüller kullanır). */
export async function attendanceEligibility(eventId: string, userId: string) {
  const [rules, trainings, records] = await Promise.all([
    rulesFor(eventId),
    db.training.findMany({ where: { eventId }, select: { id: true, startsAt: true, status: true } }),
    db.attendance.findMany({ where: { userId, training: { eventId } }, select: { trainingId: true, status: true } }),
  ]);
  return attendanceSummary(trainings, records, rules);
}
