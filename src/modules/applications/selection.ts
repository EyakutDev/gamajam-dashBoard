import "server-only";
import type { Category, SelectionList } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { tempPassword } from "@/lib/crypto";
import { hashPassword } from "@/lib/password";
import { notFound, rule } from "@/lib/errors";
import { formatDate, fullName } from "@/lib/utils";
import { requireOrganizer } from "@/modules/authz/policy";
import { requireUser } from "@/modules/auth/session";
import { issueToken } from "@/modules/auth/tokens";
import { readSettings } from "@/modules/events/settings";
import { queueEmail, sendEmail } from "@/modules/notify/email";
import { notify } from "@/modules/notify/notifications";
import { renderMessage } from "@/modules/notify/templates";
import { teamsChatLink } from "@/modules/notify/teams";
import { onParticipantLeft } from "@/modules/jam/teams";

export const CATEGORY_LABEL: Record<Category, string> = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" };
const quotaOf = (e: { quotaProgrammer: number; quotaDesigner: number }, c: Category) => (c === "PROGRAMMER" ? e.quotaProgrammer : e.quotaDesigner);

/** Dolu koltuk = kabul edilmiş ve daveti reddedilmemiş/süresi dolmamış başvurular. */
async function occupiedSeats(tx: Tx, eventId: string, category: Category) {
  return tx.application.count({ where: { eventId, category, status: "ACCEPTED" } });
}

/**
 * Asil/yedek listeleri puan sırasına göre hazırlar (henüz kabul yapmaz).
 * Eşitlikte: önceki yıl reddedilen > öncelikli sınıf > erken başvuru.
 */
export async function buildLists(eventId: string) {
  const me = await requireOrganizer(eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const s = readSettings(event.settings).selection;
  const result: Record<Category, { principal: number; reserve: number }> = { PROGRAMMER: { principal: 0, reserve: 0 }, DESIGNER: { principal: 0, reserve: 0 } };
  await db.$transaction(async (tx) => {
    for (const category of ["PROGRAMMER", "DESIGNER"] as Category[]) {
      const seatsLeft = Math.max(0, quotaOf(event, category) - (await occupiedSeats(tx, eventId, category)));
      const pool = await tx.application.findMany({ where: { eventId, category, status: { in: ["SUBMITTED", "WAITLISTED"] } } });
      pool.sort((a, b) => {
        const d = Number(b.finalScore ?? -1) - Number(a.finalScore ?? -1);
        if (d) return d;
        if (a.previouslyRejected !== b.previouslyRejected) return a.previouslyRejected ? -1 : 1;
        const pa = s.priorityClassYears.includes(a.classYear), pb = s.priorityClassYears.includes(b.classYear);
        if (pa !== pb) return pa ? -1 : 1;
        return (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0);
      });
      // Elle yapılmış (gerekçeli) değişiklikler korunur
      const rows = pool.flatMap((a, i) => {
        const list: SelectionList = a.finalScore == null ? "NONE" : i < seatsLeft ? "PRINCIPAL" : i < seatsLeft + s.reserveCount ? "RESERVE" : "NONE";
        return a.manualReason ? [] : [{ id: a.id, list, rank: i + 1 }];
      });
      // Tek cümle: bin başvuruda satır satır güncelleme saniyeler sürer
      await tx.$executeRaw`UPDATE "Application" a SET "selectionList" = v.list::"SelectionList", "rank" = v.rank, "updatedAt" = now()
        FROM unnest(${rows.map((r) => r.id)}::text[], ${rows.map((r) => r.list)}::text[], ${rows.map((r) => r.rank)}::int[]) AS v(id, list, rank) WHERE a."id" = v.id`;
      result[category].principal = await tx.application.count({ where: { eventId, category, selectionList: "PRINCIPAL", status: { in: ["SUBMITTED", "WAITLISTED"] } } });
      result[category].reserve = await tx.application.count({ where: { eventId, category, selectionList: "RESERVE", status: { in: ["SUBMITTED", "WAITLISTED"] } } });
    }
  });
  await audit({ actorId: me.id, eventId, action: "selection.build_lists", entityType: "Event", entityId: eventId, after: result });
  return result;
}

export async function manualMove(eventId: string, appId: string, list: SelectionList, reason: string) {
  const me = await requireOrganizer(eventId);
  if (reason.trim().length < 5) throw rule("Elle değişiklik için gerekçe yazın (en az 5 karakter).");
  const app = await db.application.findFirst({ where: { id: appId, eventId } });
  if (!app) throw notFound();
  if (!["SUBMITTED", "WAITLISTED"].includes(app.status)) throw rule("Karar verilmiş başvuru listeler arasında taşınamaz.");
  await db.application.update({ where: { id: appId }, data: { selectionList: list, manualReason: reason } });
  await audit({ actorId: me.id, eventId, action: "selection.manual_move", entityType: "Application", entityId: appId, before: { list: app.selectionList }, after: { list }, reason });
}

/**
 * Tek başvuruyu kabul eder. Etkinlik satırı FOR UPDATE ile kilitlenir; böylece son koltuğa gelen
 * eşzamanlı iki kabulden yalnızca biri geçer (kabul testi 02). E-posta hatası kabulü geri almaz (kabul testi 04).
 */
export async function acceptApplication(eventId: string, appId: string, opts: { fromReserve?: boolean; actorId?: string } = {}) {
  const actorId = opts.actorId ?? (await requireOrganizer(eventId)).id;
  const outcome = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      const app = await tx.application.findFirst({ where: { id: appId, eventId } });
      if (!app) throw notFound("Başvuru bulunamadı.");
      if (!["SUBMITTED", "WAITLISTED"].includes(app.status)) throw rule(`${fullName(app)} için zaten karar verilmiş.`);
      const used = await occupiedSeats(tx, eventId, app.category);
      if (used >= quotaOf(event, app.category)) throw rule(`${CATEGORY_LABEL[app.category]} kontenjanı dolu (${used}/${quotaOf(event, app.category)}).`);
      const settings = readSettings(event.settings).selection;

      // Kullanıcı hesabı: e-postaya göre bul ya da oluştur (önceki yıllardan hesabı olabilir)
      let user = await tx.user.findUnique({ where: { email: app.email } });
      let credential: { kind: "link" | "temp"; value: string } | null = null;
      if (!user) {
        const clash = await tx.user.findUnique({ where: { studentNo: app.studentNo } });
        user = await tx.user.create({
          data: { email: app.email, firstName: app.firstName, lastName: app.lastName, phone: app.phone, studentNo: clash ? null : app.studentNo, githubUsername: app.githubUsername, emailVerifiedAt: app.emailVerifiedAt },
        });
      }
      if (!user.passwordHash || user.mustChangePassword) {
        if (settings.acceptanceMethod === "TEMP_PASSWORD") {
          const pw = tempPassword();
          await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(pw), mustChangePassword: true } });
          await issueTokenWithValue(tx, user.id, pw, settings.confirmationDays);
          credential = { kind: "temp", value: pw };
        } else {
          const token = await issueToken("ACCOUNT_ACTIVATION", settings.confirmationDays * 24 * 60, { userId: user.id }, tx);
          credential = { kind: "link", value: `${env.APP_URL}/hesap/aktivasyon?token=${token}` };
        }
      }
      await tx.application.update({ where: { id: app.id }, data: { status: "ACCEPTED", selectionList: "PRINCIPAL", userId: user.id, decidedAt: new Date(), decidedById: actorId } });
      await tx.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId, userId: user.id, role: "PARTICIPANT" } },
        create: { eventId, userId: user.id, role: "PARTICIPANT" },
        update: { revokedAt: null },
      });
      const deadline = new Date(Date.now() + settings.confirmationDays * 864e5);
      await tx.participationInvite.create({ data: { eventId, applicationId: app.id, userId: user.id, deadline, fromReserve: !!opts.fromReserve } });
      await notify([user.id], { type: "invite", title: "Kabul edildin!", body: `${event.name} katılımını ${formatDate(deadline, true)} tarihine kadar onayla.`, link: `/panel/e/${eventId}/katilimci`, dedupeKey: `invite:${app.id}` }, tx);
      await audit({ actorId, eventId, action: "application.accept", entityType: "Application", entityId: app.id, after: { fromReserve: !!opts.fromReserve } }, tx);
      // E-posta kuyruğa İŞLEM İÇİNDE yazılır: kabul kaydıyla birlikte ya hep ya hiç.
      const link = credential?.kind === "link" ? credential.value : `${env.APP_URL}/giris?next=/panel/e/${eventId}/katilimci`;
      const msg = await renderMessage(eventId, "EMAIL", "application.accepted", {
        firstName: app.firstName, eventName: event.name, category: CATEGORY_LABEL[app.category].toLocaleLowerCase("tr-TR"), deadline: formatDate(deadline, true),
        link: credential?.kind === "temp" ? `${link}\n\nKullanıcı adı: ${app.email}\nTek kullanımlık geçici şifre: ${credential.value}\n(İlk girişte değiştirmen istenecek.)` : link,
      }, tx);
      const mail = await tx.emailMessage.create({
        data: { to: app.email, subject: msg.subject, html: msg.html, text: msg.text, templateKey: "application.accepted", eventId, relatedType: "Application", relatedId: app.id },
      });
      return { mailId: mail.id, appId: app.id, name: fullName(app) };
    },
    { timeout: 20000 },
  );
  // İşlem tamamlandıktan sonra gönderim denenir; başarısızsa kayıt FAILED olur ve cron tekrar dener.
  await sendEmail(outcome.mailId).catch(() => false);
  return outcome;
}

/** Geçici şifreyi tek kullanımlık token olarak da saklar; ilk girişte tüketilir (kabul testi 05). */
async function issueTokenWithValue(tx: Tx, userId: string, pw: string, days: number) {
  const { sha256 } = await import("@/lib/crypto");
  await tx.authToken.updateMany({ where: { userId, purpose: "TEMP_PASSWORD", usedAt: null }, data: { usedAt: new Date() } });
  await tx.authToken.create({ data: { userId, purpose: "TEMP_PASSWORD", tokenHash: sha256(pw), expiresAt: new Date(Date.now() + days * 864e5) } });
}

/** Asil listedekilerin hepsini kabul eder; her biri ayrı işlemdir, biri başarısız olursa diğerleri etkilenmez. */
export async function acceptPrincipals(eventId: string) {
  const me = await requireOrganizer(eventId);
  const apps = await db.application.findMany({ where: { eventId, selectionList: "PRINCIPAL", status: { in: ["SUBMITTED", "WAITLISTED"] } }, orderBy: [{ category: "asc" }, { rank: "asc" }] });
  const ok: string[] = [], failed: string[] = [];
  for (const a of apps) {
    try {
      await acceptApplication(eventId, a.id, { actorId: me.id });
      ok.push(fullName(a));
    } catch (e) {
      failed.push(`${fullName(a)}: ${e instanceof Error ? e.message : "hata"}`);
    }
  }
  return { ok, failed };
}

/** Kalanları sonuçlandırır: yedekler WAITLISTED, diğerleri REJECTED; bilgilendirme e-postaları kuyruğa alınır. */
export async function finalizeOthers(eventId: string) {
  const me = await requireOrganizer(eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const pending = await db.application.findMany({ where: { eventId, status: "SUBMITTED" } });
  let waitlisted = 0, rejected = 0;
  for (const a of pending) {
    if (a.selectionList === "PRINCIPAL") continue;
    const reserve = a.selectionList === "RESERVE";
    await db.application.update({ where: { id: a.id }, data: { status: reserve ? "WAITLISTED" : "REJECTED", decidedAt: new Date(), decidedById: me.id } });
    if (reserve) waitlisted++;
    else rejected++;
    await queueEmail({ to: a.email, key: reserve ? "application.waitlisted" : "application.rejected", eventId, vars: { firstName: a.firstName, eventName: event.name, rank: a.rank ?? "" }, related: { type: "Application", id: a.id } });
  }
  await audit({ actorId: me.id, eventId, action: "selection.finalize", entityType: "Event", entityId: eventId, after: { waitlisted, rejected } });
  return { waitlisted, rejected };
}

/** Boşalan koltuğa sıradaki yedeği davet eder. Yedek listesi hazırsa "Sonuçlandır" adımını beklemez. */
export async function inviteNextReserve(eventId: string, category: Category, actorId: string | null) {
  const next = await db.application.findFirst({
    where: { eventId, category, status: { in: ["SUBMITTED", "WAITLISTED"] }, selectionList: "RESERVE" },
    orderBy: [{ rank: "asc" }, { finalScore: { sort: "desc", nulls: "last" } }],
  });
  if (!next) return null;
  try {
    return await acceptApplication(eventId, next.id, { fromReserve: true, actorId: actorId ?? undefined });
  } catch {
    return null;
  }
}

/** Katılımcı davetine yanıt verir. Ret durumunda koltuk boşalır ve sıradaki yedek otomatik davet edilir. */
export async function respondInvite(eventId: string, accept: boolean) {
  const user = await requireUser();
  const invite = await db.participationInvite.findFirst({ where: { eventId, userId: user.id }, include: { application: true } });
  if (!invite) throw notFound("Davet bulunamadı.");
  if (invite.status !== "PENDING") throw rule("Bu davete zaten yanıt verilmiş.");
  if (invite.deadline < new Date()) throw rule("Onay süresi doldu.");
  if (accept) {
    await db.participationInvite.update({ where: { id: invite.id }, data: { status: "CONFIRMED", respondedAt: new Date() } });
  } else {
    await releaseSeat(invite.id, "DECLINED", user.id);
  }
  await audit({ actorId: user.id, eventId, action: accept ? "invite.confirm" : "invite.decline", entityType: "ParticipationInvite", entityId: invite.id });
}

async function releaseSeat(inviteId: string, status: "DECLINED" | "EXPIRED", actorId: string | null) {
  const invite = await db.participationInvite.findUniqueOrThrow({ where: { id: inviteId }, include: { application: true } });
  await db.$transaction(async (tx) => {
    await tx.participationInvite.update({ where: { id: inviteId }, data: { status, respondedAt: new Date() } });
    await tx.application.update({ where: { id: invite.applicationId }, data: { status: "WITHDRAWN" } });
    await tx.eventRoleAssignment.updateMany({ where: { eventId: invite.eventId, userId: invite.userId, role: "PARTICIPANT" }, data: { revokedAt: new Date() } });
    await onParticipantLeft(invite.eventId, invite.userId, status === "DECLINED" ? "Katılımdan vazgeçti" : "Katılım onayı süresi doldu", actorId, tx);
    if (status === "EXPIRED") await audit({ actorId, eventId: invite.eventId, action: "invite.expired", entityType: "ParticipationInvite", entityId: inviteId }, tx);
  });
  await inviteNextReserve(invite.eventId, invite.application.category, actorId);
}

/** Cron: süresi dolan davetleri kapatır, yaklaşanlara hatırlatma gönderir. */
export async function processInvites() {
  const expired = await db.participationInvite.findMany({ where: { status: "PENDING", deadline: { lt: new Date() } } });
  for (const inv of expired) await releaseSeat(inv.id, "EXPIRED", null).catch((e) => console.error("[invite] expire", e));
  const soon = await db.participationInvite.findMany({
    where: { status: "PENDING", deadline: { gt: new Date(), lt: new Date(Date.now() + 24 * 3600e3) } },
    include: { user: true, event: true },
  });
  for (const inv of soon) {
    const key = `invite-reminder:${inv.id}`;
    const exists = await db.notification.findUnique({ where: { userId_dedupeKey: { userId: inv.userId, dedupeKey: key } } });
    if (exists) continue;
    await notify([inv.userId], { type: "reminder", title: "Katılım onayın bekleniyor", body: `Son tarih: ${formatDate(inv.deadline, true)}`, link: `/panel/e/${inv.eventId}/katilimci`, dedupeKey: key });
    await queueEmail({ to: inv.user.email, key: "invite.reminder", eventId: inv.eventId, vars: { firstName: inv.user.firstName, eventName: inv.event.name, deadline: formatDate(inv.deadline, true), link: `${env.APP_URL}/panel/e/${inv.eventId}/katilimci` } });
  }
  return { expired: expired.length, reminded: soon.length };
}

/** Kabul edilen öğrenci için Teams mesajı (şablondan) ve derin bağlantı. */
export async function participantTeamsMessage(eventId: string, appId: string) {
  const me = await requireOrganizer(eventId);
  const app = await db.application.findFirst({ where: { id: appId, eventId }, include: { event: true, invite: true } });
  if (!app) throw notFound();
  if (app.status !== "ACCEPTED" || !app.invite) throw rule("Teams mesajı yalnızca kabul edilen adaylar için oluşturulur.");
  const { text } = await renderMessage(eventId, "TEAMS", "teams.participant.accepted", {
    firstName: app.firstName, eventName: app.event.name, category: CATEGORY_LABEL[app.category].toLocaleLowerCase("tr-TR"),
    deadline: formatDate(app.invite.deadline, true), link: `${env.APP_URL}/panel/e/${eventId}/katilimci`,
    trainingStart: app.event.trainingStart ? `${formatDate(app.event.trainingStart)} tarihinde` : "yakında", senderName: fullName(me),
  });
  await audit({ actorId: me.id, eventId, action: "teams.participant_message", entityType: "Application", entityId: appId });
  return { text, url: teamsChatLink(app.email, text), email: app.email };
}

export async function resendAcceptance(eventId: string, appId: string) {
  const me = await requireOrganizer(eventId);
  const mail = await db.emailMessage.findFirst({ where: { relatedType: "Application", relatedId: appId, templateKey: "application.accepted", event: { id: eventId } }, orderBy: { createdAt: "desc" } });
  if (!mail) throw notFound("Kabul e-postası bulunamadı.");
  await db.emailMessage.update({ where: { id: mail.id }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() } });
  const ok = await sendEmail(mail.id);
  await audit({ actorId: me.id, eventId, action: "email.resend", entityType: "EmailMessage", entityId: mail.id, after: { ok } });
  return ok;
}

export async function selectionOverview(eventId: string) {
  await requireOrganizer(eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  const apps = await db.application.findMany({
    where: { eventId, status: { not: "PENDING_VERIFICATION" } },
    orderBy: [{ category: "asc" }, { rank: { sort: "asc", nulls: "last" } }],
    include: { invite: true, department: { select: { name: true } } },
  });
  const mails = await db.emailMessage.findMany({ where: { eventId, templateKey: "application.accepted" }, select: { relatedId: true, status: true, lastError: true } });
  const mailBy = new Map(mails.map((m) => [m.relatedId, m]));
  return { event, apps: apps.map((a) => ({ ...a, mail: mailBy.get(a.id) ?? null })) };
}

export type SelectionApp = Awaited<ReturnType<typeof selectionOverview>>["apps"][number];
