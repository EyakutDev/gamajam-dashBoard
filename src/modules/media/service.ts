import "server-only";
import type { EventRole, MediaItem, Prisma, Visibility } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { fullName } from "@/lib/utils";
import { youtubeEmbed } from "@/lib/youtube";
import { getCurrentUser, type SessionUser } from "@/modules/auth/session";
import { hasEventRole, requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { claimFile } from "@/modules/files/service";
import * as storage from "@/modules/files/storage";
import { notify } from "@/modules/notify/notifications";

/**
 * Medya ve sosyal paylaşım.
 * - Dosyalar her zaman özel depodadır; tek erişim yolu mediaFileUrl'dir ve görünürlük orada denetlenir.
 * - PUBLIC: herkes (yayındaki etkinlikte). EVENT: yalnızca etkinlikte görevi olanlar.
 * - HIDDEN: yalnızca yükleyen ve organizatör görür.
 */
export const ANY_ROLE: EventRole[] = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY", "PARTICIPANT"];
export const MAX_BATCH = 10;
/** Bu kadar farklı kişinin açık şikâyeti içeriği organizatör bakana kadar gizler. */
export const AUTO_HIDE_REPORTS = 3;
const PAGE = 24;

const ids = (max: number) => z.array(z.string().min(1).max(40)).max(max).default([]);
export const createSchema = z
  .object({
    fileIds: ids(MAX_BATCH),
    videoUrl: z.string().trim().max(300).optional(),
    caption: z.string().trim().max(300, "En fazla 300 karakter.").optional(),
    albumId: z.string().optional(),
    visibility: z.enum(["EVENT", "PUBLIC"]).default("EVENT"),
    consent: z.string().optional(),
    tagUsers: ids(20),
    tagTeams: ids(10),
  })
  .superRefine((v, c) => {
    if (!v.fileIds.length && !v.videoUrl) c.addIssue({ code: "custom", path: ["fileIds"], message: "En az bir fotoğraf, video ya da YouTube bağlantısı ekleyin." });
    if (v.videoUrl && !youtubeEmbed(v.videoUrl)) c.addIssue({ code: "custom", path: ["videoUrl"], message: "Geçerli bir YouTube bağlantısı girin." });
    if (v.visibility === "PUBLIC" && !v.consent) c.addIssue({ code: "custom", path: ["consent"], message: "Herkese açık paylaşım için görünen kişilerin izni gerekli." });
  });
export const editSchema = z
  .object({ caption: z.string().trim().max(300, "En fazla 300 karakter.").optional(), albumId: z.string().optional(), visibility: z.enum(["EVENT", "PUBLIC"]), consent: z.string().optional(), tagUsers: ids(20), tagTeams: ids(10) });

const link = (eventId: string, id: string) => `/panel/e/${eventId}/galeri/${id}`;

async function writable(eventId: string) {
  const e = await db.event.findUnique({ where: { id: eventId }, select: { status: true } });
  if (!e) throw notFound();
  if (e.status === "ARCHIVED") throw rule("Etkinlik arşivlendi; galeriye yeni içerik eklenemez.");
}

/** Etiketler yalnızca bu etkinliğin takımlarına ve etkinlikte görevi olan kişilere konabilir. */
async function checkTags(eventId: string, users: string[], teams: string[]) {
  const [u, t] = await Promise.all([
    db.eventRoleAssignment.findMany({ where: { eventId, revokedAt: null, userId: { in: users } }, select: { userId: true }, distinct: ["userId"] }),
    db.team.findMany({ where: { eventId, id: { in: teams } }, select: { id: true } }),
  ]);
  if (u.length !== new Set(users).size || t.length !== new Set(teams).size) throw rule("Etiketlenen kişi ya da takım bu etkinlikte değil.");
  return [...u.map((x) => ({ userId: x.userId })), ...t.map((x) => ({ teamId: x.id }))];
}
async function checkAlbum(eventId: string, albumId?: string) {
  if (albumId && !(await db.mediaAlbum.findFirst({ where: { id: albumId, eventId } }))) throw rule("Albüm bu etkinliğe ait değil.");
  return albumId ?? null;
}

export async function createMedia(eventId: string, v: z.infer<typeof createSchema>) {
  const me = await requireEventRole(eventId, ANY_ROLE);
  await writable(eventId);
  await enforce(`media:new:${me.id}`, 60, 3600);
  const files: { id: string }[] = [];
  for (const id of new Set(v.fileIds)) files.push(await claimFile(id, "MEDIA"));
  const [albumId, tags] = [await checkAlbum(eventId, v.albumId), await checkTags(eventId, v.tagUsers, v.tagTeams)];
  const base = { eventId, uploaderId: me.id, albumId, caption: v.caption || null, visibility: v.visibility };
  let made: string[];
  try {
    made = await db.$transaction(async (tx) => {
      const out: string[] = [];
      for (const src of [...files.map((f) => ({ fileId: f.id })), ...(v.videoUrl ? [{ videoUrl: v.videoUrl }] : [])])
        out.push((await tx.mediaItem.create({ data: { ...base, ...src, tags: { create: tags } }, select: { id: true } })).id);
      return out;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw rule("Bu dosya zaten paylaşılmış.");
    throw e;
  }
  await notifyTagged(eventId, made[0], me, v.tagUsers);
  return made;
}

async function notifyTagged(eventId: string, mediaId: string, me: SessionUser, users: string[]) {
  await notify(users.filter((u) => u !== me.id), { type: "media", title: "Bir paylaşımda etiketlendin", body: `${fullName(me)} seni etiketledi. İstersen etiketi kaldırabilirsin.`, link: link(eventId, mediaId), dedupeKey: `media:tag:${mediaId}` });
}

/** Öğeyi, görmeye yetkisi varsa getirir. Yoksa varlığı da sızdırılmaz. */
async function visibleItem(id: string) {
  const m = await db.mediaItem.findUnique({ where: { id }, include: { event: { select: { status: true, name: true } } } });
  if (!m) throw notFound("Paylaşım bulunamadı.");
  const user = await getCurrentUser();
  const organizer = await hasEventRole(user, m.eventId, ["ORGANIZER"]);
  const member = organizer || (await hasEventRole(user, m.eventId, ANY_ROLE));
  const mine = !!user && m.uploaderId === user.id;
  const ok = m.status === "HIDDEN" ? organizer || mine : member || mine || (m.visibility === "PUBLIC" && m.event.status !== "DRAFT");
  if (!ok) throw notFound("Paylaşım bulunamadı.");
  return { m, user, organizer, member, mine };
}
/** Beğeni, yorum ve şikâyet: etkinlikte görevi olan, giriş yapmış kişi. */
async function interact(id: string) {
  const x = await visibleItem(id);
  if (!x.user || !x.member) throw forbidden();
  return { ...x, user: x.user };
}
/** Düzenleme ve silme: yükleyen ya da organizatör. */
async function editable(id: string) {
  const x = await visibleItem(id);
  if (!x.user || !(x.mine || x.organizer)) throw forbidden();
  return { ...x, user: x.user };
}

/** Dosyanın kısa süreli adresi. Galeri, arşiv ve duvar görselleri yalnızca buradan geçer. */
export async function mediaFileUrl(id: string, size: "k" | "b") {
  const { m } = await visibleItem(id);
  const f = m.fileId ? await db.fileObject.findUnique({ where: { id: m.fileId } }) : null;
  if (!f || f.status !== "READY") throw notFound();
  return storage.presignGet(f.visibility, size === "k" ? storage.thumbKey(f.key) : f.key, undefined, 600);
}

export async function editMedia(id: string, v: z.infer<typeof editSchema>) {
  const { m, user, mine } = await editable(id);
  if (v.visibility === "PUBLIC" && m.visibility !== "PUBLIC") {
    if (!mine) throw rule("Paylaşımı herkese yalnızca yükleyen kişi açabilir.");
    if (!v.consent) throw rule("Herkese açık paylaşım için görünen kişilerin izni gerekli.");
  }
  const [albumId, tags, before] = [await checkAlbum(m.eventId, v.albumId), await checkTags(m.eventId, v.tagUsers, v.tagTeams), await db.mediaTag.findMany({ where: { mediaId: id, userId: { not: null } }, select: { userId: true } })];
  await db.$transaction([
    db.mediaTag.deleteMany({ where: { mediaId: id } }),
    db.mediaItem.update({ where: { id }, data: { caption: v.caption || null, albumId, visibility: v.visibility, tags: { create: tags } } }),
  ]);
  if (!mine) await audit({ actorId: user.id, eventId: m.eventId, action: "media.edit", entityType: "MediaItem", entityId: id, before: { visibility: m.visibility }, after: { visibility: v.visibility } });
  await notifyTagged(m.eventId, id, user, v.tagUsers.filter((u) => !before.some((b) => b.userId === u)));
  return m.eventId;
}

export async function deleteMedia(id: string) {
  const { m, user } = await editable(id);
  await removeMedia([m]);
  await audit({ actorId: user.id, eventId: m.eventId, action: "media.delete", entityType: "MediaItem", entityId: id });
  return m.eventId;
}
/** Kayıt önce silinir (içerik hemen erişilmez olur), dosya ardından; kalan dosyayı saklama işi toplar. */
export async function removeMedia(items: Pick<MediaItem, "id" | "fileId">[]) {
  await db.mediaItem.deleteMany({ where: { id: { in: items.map((i) => i.id) } } });
  for (const f of await db.fileObject.findMany({ where: { id: { in: items.map((i) => i.fileId).filter((x): x is string => !!x) } } })) {
    try {
      await storage.deleteObject(f.visibility, f.key);
      await db.fileObject.delete({ where: { id: f.id } });
    } catch (e) {
      console.error("[media] dosya silinemedi", f.id, e instanceof Error ? e.name : "");
    }
  }
}

export async function setLike(id: string, on: boolean) {
  const { user } = await interact(id);
  await enforce(`media:like:${user.id}`, 120, 60);
  if (on) await db.mediaLike.createMany({ data: { mediaId: id, userId: user.id }, skipDuplicates: true });
  else await db.mediaLike.deleteMany({ where: { mediaId: id, userId: user.id } });
  return db.mediaLike.count({ where: { mediaId: id } });
}

export const commentSchema = z.object({ body: z.string().trim().min(1, "Yorum yazın.").max(500, "En fazla 500 karakter.") });
export async function addComment(id: string, body: string) {
  const { m, user } = await interact(id);
  await writable(m.eventId);
  await enforce(`media:comment:${user.id}`, 20, 600, "Çok hızlı yorum yapıyorsun; biraz bekle.");
  await db.mediaComment.create({ data: { mediaId: id, userId: user.id, body } });
  if (m.uploaderId !== user.id) await notify([m.uploaderId], { type: "media", title: "Paylaşımına yorum geldi", body: `${fullName(user)}: ${body.slice(0, 120)}`, link: link(m.eventId, id) });
  return m.eventId;
}
export async function deleteComment(commentId: string) {
  const c = await db.mediaComment.findUnique({ where: { id: commentId } });
  if (!c) throw notFound();
  const { m, user, organizer } = await interact(c.mediaId);
  if (c.userId !== user.id && !organizer) throw forbidden();
  await db.mediaComment.delete({ where: { id: commentId } });
  if (c.userId !== user.id) await audit({ actorId: user.id, eventId: m.eventId, action: "media.comment_delete", entityType: "MediaComment", entityId: commentId });
}

/** Etiketlenen kişi kendi etiketini her zaman kaldırabilir. */
export async function untagMe(id: string) {
  const user = await getCurrentUser();
  if (!user) throw forbidden();
  await db.mediaTag.deleteMany({ where: { mediaId: id, userId: user.id } });
}

export const reportSchema = z.object({ reason: z.string().trim().min(5, "Sorunu kısaca yazın (en az 5 karakter).").max(500), commentId: z.string().optional() });
export async function report(id: string, v: z.infer<typeof reportSchema>) {
  const { m, user, mine } = await interact(id);
  await enforce(`media:report:${user.id}`, 20, 3600);
  const c = v.commentId ? await db.mediaComment.findFirst({ where: { id: v.commentId, mediaId: id, status: "VISIBLE" } }) : null;
  if (v.commentId && !c) throw notFound();
  if (c ? c.userId === user.id : mine) throw rule("Kendi içeriğini bildirmek yerine silebilirsin.");
  const targetKey = c ? `c:${c.id}` : `m:${id}`;
  try {
    await db.mediaReport.create({ data: { mediaId: id, commentId: c?.id ?? null, targetKey, reporterId: user.id, reason: v.reason } });
  } catch (e) {
    if (isUniqueViolation(e)) throw rule("Bu içeriği zaten bildirdin; organizatörler inceleyecek.");
    throw e;
  }
  const open = await db.mediaReport.count({ where: { targetKey, status: "OPEN" } });
  if (open >= AUTO_HIDE_REPORTS) {
    const hidden = c
      ? await db.mediaComment.updateMany({ where: { id: c.id, status: "VISIBLE" }, data: { status: "HIDDEN" } })
      : await db.mediaItem.updateMany({ where: { id, status: "VISIBLE" }, data: { status: "HIDDEN" } });
    if (hidden.count) await audit({ actorId: null, eventId: m.eventId, action: "media.auto_hide", entityType: c ? "MediaComment" : "MediaItem", entityId: c?.id ?? id, after: { reports: open } });
  }
  const orgs = await db.eventRoleAssignment.findMany({ where: { eventId: m.eventId, role: "ORGANIZER", revokedAt: null }, select: { userId: true } });
  // İçerik başına tek bildirim: çok şikâyet organizatörü bildirime boğmasın
  await notify(orgs.map((o) => o.userId), { type: "media", title: "İçerik şikâyeti", body: "Galeride incelenmeyi bekleyen bir şikâyet var.", link: `/panel/e/${m.eventId}/medya`, dedupeKey: `media:report:${targetKey}` });
}

/* ── Organizatör ── */
export async function listReports(eventId: string) {
  await requireOrganizer(eventId);
  const person = { select: { firstName: true, lastName: true } };
  const rows = await db.mediaReport.findMany({
    where: { status: "OPEN", media: { eventId } }, orderBy: { createdAt: "asc" }, take: 200,
    include: { reporter: person, comment: { select: { id: true, body: true, status: true, user: person } }, media: { select: { id: true, caption: true, status: true, videoUrl: true, uploader: person, file: { select: { mimeType: true } } } } },
  });
  const groups = new Map<string, { key: string; rows: typeof rows }>();
  for (const r of rows) (groups.get(r.targetKey) ?? groups.set(r.targetKey, { key: r.targetKey, rows: [] }).get(r.targetKey)!).rows.push(r);
  return [...groups.values()];
}

/** Karar, içeriğin açık şikâyetlerinin tamamını kapatır: HIDE gizler, KEEP (yanlış alarm) yeniden gösterir. */
export async function resolveReports(eventId: string, targetKey: string, decision: "HIDE" | "KEEP") {
  const me = await requireOrganizer(eventId);
  const r = await db.mediaReport.findFirst({ where: { targetKey, media: { eventId } }, include: { media: { select: { uploaderId: true } }, comment: { select: { userId: true } } } });
  if (!r) throw notFound();
  const status = decision === "HIDE" ? "HIDDEN" : "VISIBLE";
  await db.$transaction([
    db.mediaReport.updateMany({ where: { targetKey, status: "OPEN" }, data: { status: decision === "HIDE" ? "ACTIONED" : "DISMISSED" } }),
    r.commentId ? db.mediaComment.update({ where: { id: r.commentId }, data: { status } }) : db.mediaItem.update({ where: { id: r.mediaId }, data: { status } }),
  ]);
  await audit({ actorId: me.id, eventId, action: decision === "HIDE" ? "media.hide" : "media.keep", entityType: r.commentId ? "MediaComment" : "MediaItem", entityId: r.commentId ?? r.mediaId });
  if (decision === "HIDE") await notify([r.comment?.userId ?? r.media.uploaderId], { type: "media", title: r.commentId ? "Yorumun gizlendi" : "Paylaşımın gizlendi", body: "Organizatör, şikâyet üzerine içeriği yayından kaldırdı.", link: link(eventId, r.mediaId) });
}
/** Şikâyet beklemeden gizleme ya da gizleneni geri getirme. */
export async function setHidden(id: string, hidden: boolean) {
  const m = await db.mediaItem.findUnique({ where: { id } });
  if (!m) throw notFound();
  const me = await requireOrganizer(m.eventId);
  await db.mediaItem.update({ where: { id }, data: { status: hidden ? "HIDDEN" : "VISIBLE" } });
  await audit({ actorId: me.id, eventId: m.eventId, action: hidden ? "media.hide" : "media.restore", entityType: "MediaItem", entityId: id });
}
export const albumSchema = z.object({ title: z.string().trim().min(2, "En az 2 karakter.").max(80) });
export async function saveAlbum(eventId: string, title: string, id?: string) {
  const me = await requireOrganizer(eventId);
  await writable(eventId);
  if (id) {
    if (!(await db.mediaAlbum.updateMany({ where: { id, eventId }, data: { title } })).count) throw notFound();
  } else id = (await db.mediaAlbum.create({ data: { eventId, title } })).id;
  await audit({ actorId: me.id, eventId, action: "media.album_save", entityType: "MediaAlbum", entityId: id, after: { title } });
}
/** Albüm silinince içindekiler silinmez, albümsüz kalır. */
export async function deleteAlbum(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  if (!(await db.mediaAlbum.deleteMany({ where: { id, eventId } })).count) throw notFound();
  await audit({ actorId: me.id, eventId, action: "media.album_delete", entityType: "MediaAlbum", entityId: id });
}
export const listAlbums = (eventId: string, publicOnly = false) =>
  db.mediaAlbum.findMany({ where: { eventId }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, _count: { select: { items: { where: { status: "VISIBLE", ...(publicOnly && { visibility: "PUBLIC" }) } } } } } });

/* ── Listeler ── */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export type MediaFilter = { album?: string; day?: string; kind?: string; view?: string; page?: number };

function where(eventId: string, f: MediaFilter): Prisma.MediaItemWhereInput {
  const start = f.day && DAY_RE.test(f.day) ? new Date(`${f.day}T00:00:00+03:00`) : null;
  return {
    eventId,
    ...(f.album && { albumId: f.album }),
    ...(start && !Number.isNaN(start.getTime()) && { createdAt: { gte: start, lt: new Date(start.getTime() + 864e5) } }),
    ...(f.kind === "video" && { OR: [{ videoUrl: { not: null } }, { file: { mimeType: { startsWith: "video/" } } }] }),
    ...(f.kind === "foto" && { file: { mimeType: { startsWith: "image/" } } }),
  };
}
const cardSelect = { id: true, caption: true, videoUrl: true, visibility: true, status: true, createdAt: true, file: { select: { mimeType: true, width: true, height: true } } } satisfies Prisma.MediaItemSelect;
type Row = Prisma.MediaItemGetPayload<{ select: typeof cardSelect }>;
export type MediaCard = { id: string; caption: string | null; kind: "photo" | "video" | "youtube"; embed: string | null; width: number; height: number; visibility: Visibility; hidden: boolean };
const toCard = (m: Row): MediaCard => ({
  id: m.id, caption: m.caption, kind: m.videoUrl ? "youtube" : m.file?.mimeType.startsWith("video/") ? "video" : "photo", embed: youtubeEmbed(m.videoUrl),
  width: m.file?.width ?? 16, height: m.file?.height ?? 9, visibility: m.visibility, hidden: m.status === "HIDDEN",
});

/** Etkinlik içi galeri. view: "benim" (gizlenenler dahil kendi paylaşımlarım), "etiket" (etiketlendiklerim), "gizli" (organizatör). */
export async function gallery(eventId: string, f: MediaFilter) {
  const me = await requireEventRole(eventId, ANY_ROLE);
  const organizer = await hasEventRole(me, eventId, ["ORGANIZER"]);
  const scope: Prisma.MediaItemWhereInput =
    f.view === "benim" ? { uploaderId: me.id } : f.view === "gizli" && organizer ? { status: "HIDDEN" } : { status: "VISIBLE", ...(f.view === "etiket" && { tags: { some: { OR: [{ userId: me.id }, { team: { members: { some: { userId: me.id } } } }] } } }) };
  const w = { AND: [where(eventId, f), scope] };
  const page = Math.max(1, f.page ?? 1);
  const [items, total] = await Promise.all([
    db.mediaItem.findMany({ where: w, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE, select: { ...cardSelect, uploader: { select: { firstName: true, lastName: true } }, _count: { select: { likes: true, comments: { where: { status: "VISIBLE" } } } } } }),
    db.mediaItem.count({ where: w }),
  ]);
  return { items: items.map((m) => ({ ...toCard(m), by: fullName(m.uploader), likes: m._count.likes, comments: m._count.comments })), total, page, pageSize: PAGE, organizer };
}

/** Herkese açık galeri: kişi adı ve sosyal etkileşim gösterilmez. */
export async function publicGallery(slug: string, f: MediaFilter) {
  const event = await db.event.findFirst({ where: { slug, status: { in: ["PUBLISHED", "ARCHIVED"] } }, include: { activeTheme: true } });
  if (!event) return null;
  const w = { AND: [where(event.id, f), { status: "VISIBLE" as const, visibility: "PUBLIC" as const }] };
  const page = Math.max(1, f.page ?? 1);
  const [items, total, albums] = await Promise.all([
    db.mediaItem.findMany({ where: w, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE, take: PAGE, select: cardSelect }),
    db.mediaItem.count({ where: w }),
    listAlbums(event.id, true),
  ]);
  return { event, items: items.map(toCard), total, page, pageSize: PAGE, albums: albums.filter((a) => a._count.items) };
}
/** Ana sayfa ve arşiv vitrini: en beğenilen herkese açık kareler. */
export async function publicMedia(eventId: string, take: number, only?: "photo") {
  const w: Prisma.MediaItemWhereInput = { eventId, status: "VISIBLE", visibility: "PUBLIC", ...(only && { file: { mimeType: { startsWith: "image/" } } }) };
  const [items, total] = await Promise.all([db.mediaItem.findMany({ where: w, orderBy: [{ likes: { _count: "desc" } }, { createdAt: "desc" }], take, select: cardSelect }), db.mediaItem.count({ where: w })]);
  return { items: items.map(toCard), total };
}

export async function mediaDetail(eventId: string, id: string) {
  const x = await visibleItem(id);
  if (x.m.eventId !== eventId || !x.user || !(x.member || x.mine)) throw notFound();
  const user = x.user;
  const person = { select: { id: true, firstName: true, lastName: true } } as const;
  const [full, liked, older, newer] = await Promise.all([
    db.mediaItem.findUniqueOrThrow({
      where: { id },
      select: {
        ...cardSelect, albumId: true, album: { select: { title: true } }, uploader: person,
        tags: { select: { id: true, user: person, team: { select: { id: true, name: true } } } },
        comments: { where: x.organizer ? {} : { OR: [{ status: "VISIBLE" }, { userId: user.id }] }, orderBy: { createdAt: "asc" }, take: 200, select: { id: true, body: true, status: true, createdAt: true, user: person } },
        _count: { select: { likes: true } },
      },
    }),
    db.mediaLike.findUnique({ where: { mediaId_userId: { mediaId: id, userId: user.id } } }),
    db.mediaItem.findFirst({ where: { eventId, status: "VISIBLE", createdAt: { lt: x.m.createdAt } }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    db.mediaItem.findFirst({ where: { eventId, status: "VISIBLE", createdAt: { gt: x.m.createdAt } }, orderBy: { createdAt: "asc" }, select: { id: true } }),
  ]);
  return { card: toCard(full), ...full, likes: full._count.likes, liked: !!liked, user, organizer: x.organizer, mine: x.mine, older: older?.id, newer: newer?.id };
}

/** Etiket ve albüm seçenekleri: etkinliğin takımları ve etkin kişileri. */
export async function shareOptions(eventId: string) {
  await requireEventRole(eventId, ANY_ROLE);
  const [albums, teams, roles] = await Promise.all([
    listAlbums(eventId),
    db.team.findMany({ where: { eventId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.eventRoleAssignment.findMany({ where: { eventId, revokedAt: null, user: { isActive: true } }, distinct: ["userId"], select: { user: { select: { id: true, firstName: true, lastName: true } } } }),
  ]);
  return { albums: albums.map((a) => ({ id: a.id, name: a.title })), teams, people: roles.map((r) => ({ id: r.user.id, name: fullName(r.user) })).sort((a, b) => a.name.localeCompare(b.name, "tr")) };
}

/* ── Canlı duvar ── */
export type WallItem = MediaCard & { by: string; teams: string[]; likes: number };
/** Büyük ekran: etkinliğin görünür son paylaşımları. Yetki çağıran tarafta (requireEventRole) denetlenir. */
export async function wallItems(eventId: string): Promise<WallItem[]> {
  const rows = await db.mediaItem.findMany({
    where: { eventId, status: "VISIBLE", videoUrl: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 40,
    select: { ...cardSelect, uploader: { select: { firstName: true, lastName: true } }, tags: { where: { teamId: { not: null } }, select: { team: { select: { name: true } } } }, _count: { select: { likes: true } } },
  });
  return rows.map((m) => ({ ...toCard(m), by: fullName(m.uploader), teams: m.tags.map((t) => t.team!.name), likes: m._count.likes }));
}
