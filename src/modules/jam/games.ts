import "server-only";
import { unzipSync } from "fflate";
import { z } from "zod";
import type { Team } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { getCurrentUser } from "@/modules/auth/session";
import { hasEventRole, requireOrganizer } from "@/modules/authz/policy";
import { claimFile, publicFileUrl } from "@/modules/files/service";
import * as storage from "@/modules/files/storage";
import { GAME_ASSET_TYPES } from "@/modules/files/policy";
import { notify } from "@/modules/notify/notifications";
import { findHtml5Root, slugify, submissionState } from "./logic";
import { assertTeamMember } from "./teams";

/**
 * Oyun kaydı ve sürümlü teslim (PDF madde 12).
 * - Teslim ve kayıt değişikliği yalnızca jam penceresi açıkken (kabul testi 13); sonrasında yalnızca organizatör.
 * - Her yükleme yeni sürüm; eskiler silinmez. Jüriye gidecek sürüm "kesinleştirilir".
 * - HTML5 oyunlar ZIP'ten yalnızca izinli dosya türleri çıkarılarak GENEL depoya, ana siteden farklı bir
 *   origin'e yazılır ve sandbox'lı iframe'de açılır: oturum çerezine ve ana sitenin verisine erişemez (kabul testi 23).
 */

export async function ensureGame(team: Pick<Team, "id" | "eventId" | "name">) {
  const existing = await db.game.findUnique({ where: { teamId: team.id } });
  if (existing) return existing;
  const base = slugify(`${team.name}`);
  for (let i = 0; i < 5; i++) {
    try {
      return await db.game.create({ data: { eventId: team.eventId, teamId: team.id, slug: i ? `${base}-${Math.random().toString(36).slice(2, 6)}` : base, title: `${team.name} oyunu`, description: "" } });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      const again = await db.game.findUnique({ where: { teamId: team.id } });
      if (again) return again;
    }
  }
  throw rule("Oyun kaydı oluşturulamadı, tekrar deneyin.");
}

/** Takım üyesi için yazma izni: pencere açık olmalı. Organizatör her zaman düzenleyebilir. */
async function assertCanWrite(teamId: string) {
  const ctx = await assertTeamMember(teamId);
  const ev = await db.event.findUniqueOrThrow({ where: { id: ctx.team.eventId }, select: { jamStart: true, jamEnd: true } });
  const state = submissionState(Date.now(), ev);
  if (!ctx.asOrganizer && state !== "OPEN")
    throw rule(state === "CLOSED" ? "Teslim süresi doldu; oyun ve teslimler artık değiştirilemez." : state === "NOT_STARTED" ? "Jam henüz başlamadı." : "Jam tarihleri henüz belirlenmedi.");
  return { ...ctx, state };
}

export async function teamGame(teamId: string) {
  const ctx = await assertTeamMember(teamId);
  const game = await ensureGame(ctx.team);
  const [full, members, ev] = await Promise.all([
    db.game.findUniqueOrThrow({
      where: { id: game.id },
      include: {
        coverFile: { select: { key: true } },
        screenshots: { orderBy: { order: "asc" }, include: { file: { select: { key: true } } } },
        credits: true,
        submissions: { orderBy: { version: "desc" }, include: { submittedBy: { select: { firstName: true, lastName: true } }, buildFile: { select: { originalName: true, size: true } } } },
      },
    }),
    db.teamMember.findMany({ where: { teamId }, include: { user: { select: { id: true, firstName: true, lastName: true } } } }),
    db.event.findUniqueOrThrow({ where: { id: ctx.team.eventId }, select: { jamStart: true, jamEnd: true, settings: true } }),
  ]);
  return { ...ctx, game: full, members, state: submissionState(Date.now(), ev), window: ev, coverUrl: full.coverFile ? publicFileUrl(full.coverFile.key) : null };
}

const url = z.string().trim().url("Geçerli bir bağlantı girin.").startsWith("https://", "Bağlantı https:// ile başlamalı.").max(300);
export const gameSchema = z.object({
  title: z.string().trim().min(2, "En az 2 karakter.").max(80),
  description: z.string().trim().min(20, "Açıklama en az 20 karakter.").max(4000),
  genre: z.string().trim().max(60).optional(),
  engine: z.string().trim().max(60).optional(),
  technologies: z.string().trim().max(200).optional(),
  trailerUrl: url.optional(),
  repoUrl: url.optional(),
  downloadUrl: url.optional(),
  instructions: z.string().trim().max(2000).optional(),
  coverFileId: z.string().optional(),
});

export async function saveGame(teamId: string, input: z.infer<typeof gameSchema>) {
  const { user, team } = await assertCanWrite(teamId);
  const d = gameSchema.parse(input);
  const game = await ensureGame(team);
  let coverFileId: string | undefined;
  if (d.coverFileId && d.coverFileId !== game.coverFileId) coverFileId = (await claimFile(d.coverFileId, "GAME_COVER")).id;
  await db.game.update({
    where: { id: game.id },
    data: {
      title: d.title, description: d.description, genre: d.genre ?? null, engine: d.engine ?? null, technologies: d.technologies ?? null,
      trailerUrl: d.trailerUrl ?? null, repoUrl: d.repoUrl ?? null, downloadUrl: d.downloadUrl ?? null, instructions: d.instructions ?? null,
      ...(coverFileId && { coverFileId }),
    },
  });
  await audit({ actorId: user.id, eventId: team.eventId, action: "game.save", entityType: "Game", entityId: game.id });
}

export async function addScreenshot(teamId: string, fileId: string) {
  const { team } = await assertCanWrite(teamId);
  const game = await ensureGame(team);
  const count = await db.gameScreenshot.count({ where: { gameId: game.id } });
  if (count >= 6) throw rule("En fazla 6 ekran görüntüsü eklenebilir.");
  const f = await claimFile(fileId, "GAME_SCREENSHOT");
  await db.gameScreenshot.create({ data: { gameId: game.id, fileId: f.id, order: count } });
}

export async function removeScreenshot(teamId: string, id: string) {
  const { team } = await assertCanWrite(teamId);
  const game = await ensureGame(team);
  const r = await db.gameScreenshot.deleteMany({ where: { id, gameId: game.id } });
  if (!r.count) throw notFound();
}

/** Üyelerin oyundaki görevleri ("Programlama, seviye tasarımı"). */
export async function saveCredits(teamId: string, credits: Record<string, string>) {
  const { team } = await assertCanWrite(teamId);
  const game = await ensureGame(team);
  const members = await db.teamMember.findMany({ where: { teamId }, select: { userId: true } });
  await db.$transaction([
    db.gameCredit.deleteMany({ where: { gameId: game.id } }),
    db.gameCredit.createMany({
      data: members.filter((m) => credits[m.userId]?.trim()).map((m) => ({ gameId: game.id, userId: m.userId, roleText: credits[m.userId].trim().slice(0, 120) })),
    }),
  ]);
}

/* ── Sürümlü teslim ── */
export const submissionSchema = z.object({ fileId: z.string().optional(), notes: z.string().trim().max(1000).optional(), html5: z.boolean().default(false) });

export async function submitVersion(teamId: string, input: z.infer<typeof submissionSchema>) {
  const { user, team } = await assertCanWrite(teamId);
  await enforce(`submit:${teamId}`, 30, 3600, "Bir saatte en fazla 30 sürüm yüklenebilir.");
  const d = submissionSchema.parse(input);
  const game = await ensureGame(team);
  if (!d.fileId && !game.downloadUrl) throw rule("Oyun dosyası (ZIP) yükleyin ya da oyun bilgilerine indirme bağlantısı ekleyin.");
  if (d.html5 && !d.fileId) throw rule("HTML5 oynatma için ZIP dosyası gerekli.");
  const file = d.fileId ? await claimFile(d.fileId, "GAME_BUILD") : null;
  const ev = await db.event.findUniqueOrThrow({ where: { id: team.eventId }, select: { settings: true } });
  const { readSettings } = await import("@/modules/events/settings");
  const maxMb = readSettings(ev.settings).jam.maxBuildSizeMb;
  if (file && file.size > maxMb * 1024 * 1024) throw rule(`Oyun dosyası en fazla ${maxMb} MB olabilir.`);

  // Sürüm numarası: eşzamanlı iki yüklemede benzersizlik kısıtı çakışırsa yeniden dene
  let sub = null;
  for (let attempt = 0; attempt < 3 && !sub; attempt++) {
    const max = await db.gameSubmission.aggregate({ where: { gameId: game.id }, _max: { version: true } });
    try {
      sub = await db.gameSubmission.create({ data: { gameId: game.id, version: (max._max.version ?? 0) + 1, notes: d.notes ?? null, buildFileId: file?.id ?? null, submittedById: user.id } });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  if (!sub) throw rule("Aynı anda başka bir yükleme yapıldı; tekrar deneyin.");
  if (d.html5 && file) {
    try {
      const prefix = await extractHtml5(sub.id, file.visibility, file.key);
      await db.gameSubmission.update({ where: { id: sub.id }, data: { isHtml5: true, html5Prefix: prefix } });
    } catch (e) {
      await audit({ actorId: user.id, eventId: team.eventId, action: "game.html5_rejected", entityType: "GameSubmission", entityId: sub.id, after: { reason: (e as Error).message } });
      throw rule(`Sürüm ${sub.version} kaydedildi ama tarayıcıda oynatma hazırlanamadı: ${(e as Error).message}`);
    }
  }
  await audit({ actorId: user.id, eventId: team.eventId, action: "game.submit", entityType: "GameSubmission", entityId: sub.id, after: { version: sub.version, html5: d.html5 } });
  return sub;
}

/** ZIP'ten yalnızca izinli türleri, güvenli yollarla çıkarır. Sunucu tarafında hiçbir dosya ÇALIŞTIRILMAZ. */
async function extractHtml5(submissionId: string, v: "PRIVATE" | "PUBLIC", key: string) {
  const buf = await storage.readAll(v, key);
  const LIMIT = 150 * 1024 * 1024;
  let total = 0;
  const files = unzipSync(buf, {
    filter(f) {
      const n = f.name.replace(/\\/g, "/");
      if (n.endsWith("/") || n.startsWith("__MACOSX/") || n.split("/").some((p) => p.startsWith(".") || p === "..")) return false;
      const ext = n.split(".").pop()?.toLowerCase() ?? "";
      if (!GAME_ASSET_TYPES[ext]) return false;
      total += f.originalSize;
      if (total > LIMIT) throw new Error("açılmış oyun 150 MB'ı aşıyor");
      return true;
    },
  });
  const paths = Object.keys(files).map((p) => p.replace(/\\/g, "/"));
  const root = findHtml5Root(paths);
  if (root === null) throw new Error("arşivin kökünde (ya da tek klasörde) index.html bulunamadı");
  const prefix = `games/${submissionId}/`;
  for (const [name, data] of Object.entries(files)) {
    const rel = name.replace(/\\/g, "/");
    if (!rel.startsWith(root)) continue;
    const out = rel.slice(root.length);
    const ext = out.split(".").pop()!.toLowerCase();
    await storage.putObject("PUBLIC", prefix + out, data, GAME_ASSET_TYPES[ext], "public, max-age=31536000, immutable");
  }
  return prefix;
}

/** Oyunun oynatma adresi: ana siteden ayrı origin (GAMES_ORIGIN). */
export function html5Url(prefix: string) {
  return storage.gamesUrl(`${prefix}index.html`);
}

export async function finalizeSubmission(teamId: string, submissionId: string) {
  const { user, team } = await assertCanWrite(teamId);
  const game = await ensureGame(team);
  const sub = await db.gameSubmission.findFirst({ where: { id: submissionId, gameId: game.id } });
  if (!sub) throw notFound("Sürüm bulunamadı.");
  if (!game.description || game.description.length < 20) throw rule("Kesinleştirmeden önce oyun bilgilerini (ad, açıklama) doldurun.");
  await db.game.update({ where: { id: game.id }, data: { finalSubmissionId: sub.id, finalizedAt: new Date() } });
  await audit({ actorId: user.id, eventId: team.eventId, action: "game.finalize", entityType: "Game", entityId: game.id, after: { version: sub.version } });
}

/** Cron: süre bitince kesinleştirilmemiş oyunlarda son sürüm jüri sürümü olur. */
export async function autoFinalize() {
  const games = await db.game.findMany({
    where: { finalSubmissionId: null, event: { status: { not: "ARCHIVED" }, jamEnd: { lt: new Date() } }, submissions: { some: {} } },
    select: { id: true, eventId: true, submissions: { orderBy: { version: "desc" }, take: 1, select: { id: true, version: true } } },
  });
  for (const g of games) {
    const r = await db.game.updateMany({ where: { id: g.id, finalSubmissionId: null }, data: { finalSubmissionId: g.submissions[0].id, finalizedAt: new Date() } });
    if (r.count) await audit({ actorId: null, eventId: g.eventId, action: "game.auto_finalize", entityType: "Game", entityId: g.id, after: { version: g.submissions[0].version } });
  }
  return games.length;
}

/* ── Organizatör: liste ve yayın onayı ── */
export async function listGamesAdmin(eventId: string) {
  await requireOrganizer(eventId);
  return db.game.findMany({
    where: { eventId },
    orderBy: { title: "asc" },
    include: {
      team: { select: { name: true } },
      finalSubmission: { select: { version: true, isHtml5: true, createdAt: true } },
      _count: { select: { submissions: true, votes: true, evaluations: { where: { status: "SUBMITTED" } } } },
    },
  });
}

export async function setPublished(eventId: string, gameId: string, publish: boolean) {
  const me = await requireOrganizer(eventId);
  const g = await db.game.findFirst({ where: { id: gameId, eventId }, include: { team: { select: { members: { select: { userId: true } } } } } });
  if (!g) throw notFound();
  if (publish && (!g.finalSubmissionId || g.description.length < 20)) throw rule("Yayın için kesinleşmiş sürüm ve açıklama gerekli.");
  await db.game.update({ where: { id: gameId }, data: publish ? { isPublished: true, publishedAt: new Date(), publishedById: me.id } : { isPublished: false } });
  await audit({ actorId: me.id, eventId, action: publish ? "game.publish" : "game.unpublish", entityType: "Game", entityId: gameId });
  if (publish) await notify(g.team.members.map((m) => m.userId), { type: "game", title: `${g.title} yayında!`, body: "Oyun sayfan herkese açık.", link: `/oyun/${g.slug}`, dedupeKey: `game:${gameId}:published` });
}

/* ── Herkese açık oyun sayfaları ── */
export async function publicGame(slug: string) {
  const g = await db.game.findUnique({
    where: { slug },
    include: {
      event: { select: { id: true, name: true, slug: true, year: true, resultsAt: true, settings: true } },
      team: { select: { id: true, name: true, logoUrl: true, members: { select: { userId: true } } } },
      coverFile: { select: { key: true } },
      screenshots: { orderBy: { order: "asc" }, include: { file: { select: { key: true } } } },
      credits: { include: { user: { select: { firstName: true, lastName: true, githubUsername: true } } } },
      finalSubmission: { select: { id: true, version: true, isHtml5: true, html5Prefix: true, buildFileId: true, createdAt: true } },
      awards: { include: { category: { select: { name: true } } } },
      _count: { select: { votes: true } },
    },
  });
  if (!g) throw notFound("Oyun bulunamadı.");
  const user = await getCurrentUser();
  const isMember = !!user && g.team.members.some((m) => m.userId === user.id);
  if (!g.isPublished && !isMember && !(await hasEventRole(user, g.eventId, ["ORGANIZER", "JURY"]))) throw notFound("Oyun bulunamadı.");
  const resultsVisible = !!g.event.resultsAt && g.event.resultsAt <= new Date();
  // Ödüller sonuç açıklama anından önce sızmasın
  if (!resultsVisible) g.awards = [];
  return {
    game: g, user, isMember, resultsVisible,
    coverUrl: g.coverFile ? publicFileUrl(g.coverFile.key) : null,
    shots: g.screenshots.map((s) => ({ id: s.id, url: publicFileUrl(s.file.key) })),
    playUrl: g.finalSubmission?.isHtml5 && g.finalSubmission.html5Prefix ? html5Url(g.finalSubmission.html5Prefix) : null,
  };
}

/** Kesinleşmiş oyun dosyasını indirme bağlantısı: yayındaki oyunlar herkese, diğerleri ekip/jüri/organizatöre. */
export async function buildDownloadUrl(gameId: string) {
  const g = await db.game.findUnique({ where: { id: gameId }, include: { finalSubmission: { select: { buildFileId: true } }, team: { select: { members: { select: { userId: true } } } } } });
  if (!g?.finalSubmission?.buildFileId) throw notFound("İndirilebilir dosya yok.");
  const user = await getCurrentUser();
  if (!g.isPublished && !(user && g.team.members.some((m) => m.userId === user.id)) && !(await hasEventRole(user, g.eventId, ["ORGANIZER", "JURY"]))) throw forbidden();
  const { signedUrlFor } = await import("@/modules/files/service");
  return signedUrlFor(g.finalSubmission.buildFileId, user?.id ?? null, g.eventId);
}

export async function publicGames(opts: { year?: number; q?: string; page?: number; event?: string }) {
  const where = {
    isPublished: true,
    event: { status: { in: ["PUBLISHED" as const, "ARCHIVED" as const] }, ...(opts.year && { year: opts.year }), ...(opts.event && { slug: opts.event }) },
    ...(opts.q && { OR: [{ title: { contains: opts.q, mode: "insensitive" as const } }, { genre: { contains: opts.q, mode: "insensitive" as const } }] }),
  };
  const page = Math.max(1, opts.page ?? 1);
  const [items, total, years] = await Promise.all([
    db.game.findMany({
      where, orderBy: [{ event: { year: "desc" } }, { publishedAt: "desc" }], skip: (page - 1) * 24, take: 24,
      include: { coverFile: { select: { key: true } }, team: { select: { name: true } }, event: { select: { name: true, year: true, resultsAt: true } }, finalSubmission: { select: { isHtml5: true } }, awards: { select: { place: true, category: { select: { name: true } } } } },
    }),
    db.game.count({ where }),
    db.event.findMany({ where: { games: { some: { isPublished: true } } }, select: { year: true }, distinct: ["year"], orderBy: { year: "desc" } }),
  ]);
  const now = new Date();
  return {
    items: items.map((g) => ({
      ...g,
      // Ödüller etkinliğin sonuç açıklama anına kadar galeride de görünmez
      awards: g.event.resultsAt && g.event.resultsAt <= now ? g.awards : [],
      coverUrl: g.coverFile ? publicFileUrl(g.coverFile.key) : null,
    })),
    total, page, pages: Math.ceil(total / 24), years: years.map((y) => y.year) };
}
