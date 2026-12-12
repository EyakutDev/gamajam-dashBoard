import "server-only";
import type { EventRole, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { localDate } from "@/lib/time";
import { getEventRoles, isAdmin, requireOrganizer } from "@/modules/authz/policy";
import { requireUser } from "@/modules/auth/session";
import { readSettings } from "@/modules/events/settings";
import { notify } from "@/modules/notify/notifications";
import { queueEmail } from "@/modules/notify/email";
import { postToTeamsChannel } from "@/modules/notify/teams";

/**
 * Duyurular (PDF madde 14): etkinlik ve rol bazlı hedefleme, planlanmış yayın, uygulama içi + e-posta + Teams kanalı,
 * okunma durumu. Yayın anı gelene kadar duyuru yalnızca organizatörlerce görülür. Gönderim tek seferliktir:
 * "dispatchedAt" koşullu güncellemeyle sahiplenilir, eşzamanlı iki cron çağrısı aynı duyuruyu iki kez göndermez.
 */

export const ROLE_LABEL: Record<EventRole, string> = {
  ORGANIZER: "Organizatörler", INSTRUCTOR: "Eğitmenler", ASSISTANT: "Yardımcı eğitmenler", JURY: "Jüri", PARTICIPANT: "Katılımcılar",
};
const ROLES = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY", "PARTICIPANT"] as const;

export const announcementSchema = z.object({
  title: z.string().trim().min(3, "Başlık en az 3 karakter.").max(140),
  body: z.string().trim().min(5, "Metin en az 5 karakter.").max(8000),
  /** Boş = etkinlikteki herkes (tüm aktif roller) */
  audience: z.array(z.enum(ROLES)).default([]),
  publishAt: localDate.optional(),
  isPublic: z.boolean().default(false),
  sendEmail: z.boolean().default(false),
  postToTeams: z.boolean().default(false),
  pinned: z.boolean().default(false),
});
export type AnnouncementInput = z.infer<typeof announcementSchema>;

const dedupe = (id: string) => `ann:${id}`;
const panelLink = (eventId: string, id: string) => `/panel/e/${eventId}/duyuru-panosu#d-${id}`;

/** Duyurunun alıcıları: hedef rollerden birine (iptal edilmemiş) sahip, aktif kullanıcılar. */
async function recipients(eventId: string, audience: EventRole[]) {
  const rows = await db.eventRoleAssignment.findMany({
    where: { eventId, revokedAt: null, ...(audience.length && { role: { in: audience } }), user: { isActive: true } },
    select: { user: { select: { id: true, email: true, firstName: true } } },
  });
  const map = new Map(rows.map((r) => [r.user.id, r.user]));
  return [...map.values()];
}

export async function createAnnouncement(eventId: string, input: AnnouncementInput) {
  const me = await requireOrganizer(eventId);
  const d = announcementSchema.parse(input);
  const publishAt = d.publishAt ?? new Date();
  if (publishAt.getTime() < Date.now() - 5 * 60e3) throw rule("Yayın zamanı geçmişte olamaz; hemen yayın için boş bırakın.");
  const a = await db.announcement.create({
    data: { eventId, title: d.title, body: d.body, audience: d.audience, publishAt, isPublic: d.isPublic, sendEmail: d.sendEmail, postToTeams: d.postToTeams, pinned: d.pinned, createdById: me.id },
  });
  await audit({ actorId: me.id, eventId, action: "announcement.create", entityType: "Announcement", entityId: a.id, after: { title: d.title, audience: d.audience, publishAt, sendEmail: d.sendEmail, isPublic: d.isPublic } });
  const sent = publishAt <= new Date() ? await dispatch(a.id) : null;
  return { id: a.id, scheduled: !sent, sent };
}

/**
 * Düzenleme: yayınlanmamış duyurunun her alanı değişebilir. Yayınlanmış duyuruda yalnızca metin/başlık/sabitleme
 * düzeltilebilir (alıcılara yeniden gönderilmez; düzeltme denetim kaydına yazılır).
 */
export async function updateAnnouncement(eventId: string, id: string, input: AnnouncementInput) {
  const me = await requireOrganizer(eventId);
  const d = announcementSchema.parse(input);
  const a = await db.announcement.findFirst({ where: { id, eventId } });
  if (!a) throw notFound();
  if (a.dispatchedAt) {
    await db.announcement.update({ where: { id }, data: { title: d.title, body: d.body, pinned: d.pinned, isPublic: d.isPublic } });
    await db.notification.updateMany({ where: { dedupeKey: dedupe(id) }, data: { title: d.title, body: d.body.slice(0, 500) } });
  } else {
    const publishAt = d.publishAt ?? new Date();
    const r = await db.announcement.updateMany({
      where: { id, dispatchedAt: null },
      data: { title: d.title, body: d.body, audience: d.audience, publishAt, isPublic: d.isPublic, sendEmail: d.sendEmail, postToTeams: d.postToTeams, pinned: d.pinned },
    });
    if (!r.count) throw rule("Duyuru bu sırada yayınlandı; yalnızca metin düzeltilebilir. Sayfayı yenileyin.");
    if (publishAt <= new Date()) await dispatch(id);
  }
  await audit({ actorId: me.id, eventId, action: "announcement.update", entityType: "Announcement", entityId: id, before: { title: a.title, body: a.body }, after: { title: d.title, body: d.body } });
}

export async function deleteAnnouncement(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const a = await db.announcement.findFirst({ where: { id, eventId } });
  if (!a) throw notFound();
  await db.$transaction([db.notification.deleteMany({ where: { dedupeKey: dedupe(id) } }), db.announcement.delete({ where: { id } })]);
  await audit({ actorId: me.id, eventId, action: "announcement.delete", entityType: "Announcement", entityId: id, before: { title: a.title, dispatchedAt: a.dispatchedAt } });
}

/** Planlanmış duyuruyu hemen yayınlar. */
export async function publishNow(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const r = await db.announcement.updateMany({ where: { id, eventId, dispatchedAt: null }, data: { publishAt: new Date() } });
  if (!r.count) throw rule("Duyuru zaten yayınlanmış.");
  await audit({ actorId: me.id, eventId, action: "announcement.publish_now", entityType: "Announcement", entityId: id });
  return dispatch(id);
}

/**
 * Gönderim: uygulama içi bildirim (dedupe ile tek kez), isteğe bağlı e-posta kuyruğu ve Teams kanalı.
 * E-posta kuyruğa yazılır; SMTP hatası duyuruyu geri almaz, cron yeniden dener.
 */
export async function dispatch(id: string) {
  const claimed = await db.announcement.updateMany({ where: { id, dispatchedAt: null, publishAt: { lte: new Date() } }, data: { dispatchedAt: new Date() } });
  if (!claimed.count) return null;
  const a = await db.announcement.findUniqueOrThrow({ where: { id }, include: { event: { select: { id: true, name: true, settings: true } } } });
  if (!a.eventId || !a.event) return null;
  const people = await recipients(a.eventId, a.audience);
  const link = panelLink(a.eventId, a.id);
  await notify(people.map((p) => p.id), { type: "announcement", title: a.title, body: a.body.slice(0, 500), link, dedupeKey: dedupe(a.id) });
  let emails = 0;
  if (a.sendEmail) {
    for (const p of people) {
      await queueEmail({ to: p.email, key: "announcement", eventId: a.eventId, vars: { eventName: a.event.name, title: a.title, body: a.body, link: `${env.APP_URL}${link}` }, related: { type: "Announcement", id: a.id } });
      emails++;
    }
  }
  let teams: "sent" | "skipped" | "failed" | "not_configured" = "skipped";
  if (a.postToTeams) {
    const hook = readSettings(a.event.settings).integrations.teamsWebhookUrl;
    if (!hook) teams = "not_configured";
    else {
      try {
        await postToTeamsChannel(hook, a.title, a.body, `${env.APP_URL}${link}`);
        teams = "sent";
      } catch (e) {
        teams = "failed";
        console.error("[duyuru] Teams", (e as Error).message);
      }
    }
  }
  const info = { recipients: people.length, emails, teams } satisfies Prisma.InputJsonObject;
  await db.announcement.update({ where: { id }, data: { dispatchInfo: info } });
  if (a.isPublic) {
    try {
      revalidatePath("/etkinlik/[slug]", "page"); // genel etkinlik sayfası önbelleği
    } catch {
      /* istek bağlamı dışında (test) önemsiz */
    }
  }
  await audit({ actorId: null, eventId: a.eventId, action: "announcement.dispatch", entityType: "Announcement", entityId: id, after: info });
  return info;
}

/** Cron: zamanı gelen duyuruları gönderir. */
export async function dispatchDue() {
  const due = await db.announcement.findMany({ where: { dispatchedAt: null, publishAt: { lte: new Date() } }, select: { id: true }, take: 50 });
  let n = 0;
  for (const d of due) if (await dispatch(d.id)) n++;
  return n;
}

/** Organizatör listesi: okunma istatistiği bildirimlerin okunma zamanından hesaplanır. */
export async function listForOrganizer(eventId: string) {
  await requireOrganizer(eventId);
  const items = await db.announcement.findMany({ where: { eventId }, orderBy: [{ publishAt: "desc" }] });
  const keys = items.map((a) => dedupe(a.id));
  const [all, read] = await Promise.all([
    db.notification.groupBy({ by: ["dedupeKey"], where: { dedupeKey: { in: keys } }, _count: { _all: true } }),
    db.notification.groupBy({ by: ["dedupeKey"], where: { dedupeKey: { in: keys }, readAt: { not: null } }, _count: { _all: true } }),
  ]);
  const total = new Map(all.map((r) => [r.dedupeKey, r._count._all]));
  const seen = new Map(read.map((r) => [r.dedupeKey, r._count._all]));
  return items.map((a) => ({ ...a, stats: { recipients: total.get(dedupe(a.id)) ?? 0, read: seen.get(dedupe(a.id)) ?? 0 } }));
}

/** Okumayan alıcılar (organizatör takip için). */
export async function unreadRecipients(eventId: string, id: string) {
  await requireOrganizer(eventId);
  const rows = await db.notification.findMany({
    where: { dedupeKey: dedupe(id), readAt: null, user: { roles: { some: { eventId } } } },
    select: { user: { select: { firstName: true, lastName: true } } },
    take: 200,
  });
  return rows.map((r) => `${r.user.firstName} ${r.user.lastName}`);
}

/**
 * Etkinlik üyesinin duyuru panosu: yalnızca yayınlanmış ve rolüne yönelik duyurular.
 * Panoyu açmak, gösterilen duyuruların bildirimlerini "okundu" yapar (okunma durumu).
 */
export async function feed(eventId: string) {
  const user = await requireUser();
  const roles = isAdmin(user) ? ([...ROLES] as EventRole[]) : await getEventRoles(user.id, eventId);
  if (!roles.length) throw notFound();
  const organizer = roles.includes("ORGANIZER");
  const items = await db.announcement.findMany({
    where: {
      eventId,
      ...(organizer ? { dispatchedAt: { not: null } } : { dispatchedAt: { not: null }, OR: [{ audience: { isEmpty: true } }, { audience: { hasSome: roles } }] }),
    },
    orderBy: [{ pinned: "desc" }, { publishAt: "desc" }],
    take: 100,
  });
  const unread = await db.notification.findMany({ where: { userId: user.id, dedupeKey: { in: items.map((a) => dedupe(a.id)) }, readAt: null }, select: { dedupeKey: true } });
  if (unread.length) await db.notification.updateMany({ where: { userId: user.id, dedupeKey: { in: unread.map((u) => u.dedupeKey!) } }, data: { readAt: new Date() } });
  const fresh = new Set(unread.map((u) => u.dedupeKey));
  return items.map((a) => ({ ...a, isNew: fresh.has(dedupe(a.id)) }));
}
