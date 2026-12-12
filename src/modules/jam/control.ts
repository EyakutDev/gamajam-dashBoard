import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { rule } from "@/lib/errors";
import { getCurrentUser } from "@/modules/auth/session";
import { hasEventRole, requireOrganizer } from "@/modules/authz/policy";
import { notify } from "@/modules/notify/notifications";
import { localDate } from "@/lib/time";
import { submissionState, themeRevealed } from "./logic";

/**
 * Yarışma teması ve süre yönetimi (PDF madde 11).
 * Tema metni yalnızca bu dosyadaki `readTheme` üzerinden okunur ve açıklama anından önce organizatör
 * dışındaki hiç kimseye dönmez (kabul testi 11). Açıklama zamana bağlı olduğu için "otomatik"tir;
 * cron yalnızca bildirim gönderir.
 */
export type ThemeView = { state: "NONE" } | { state: "HIDDEN"; revealAt: Date } | { state: "REVEALED"; title: string; description: string | null; revealAt: Date };

export async function readTheme(eventId: string, now = Date.now()): Promise<ThemeView> {
  const t = await db.jamTheme.findUnique({ where: { eventId }, select: { revealAt: true } });
  if (!t) return { state: "NONE" };
  if (!themeRevealed(now, t.revealAt)) {
    const user = await getCurrentUser();
    if (!(await hasEventRole(user, eventId, ["ORGANIZER"]))) return { state: "HIDDEN", revealAt: t.revealAt };
  }
  // Metin ancak burada, yetki/zaman kontrolünden sonra veritabanından çekilir
  const full = await db.jamTheme.findUniqueOrThrow({ where: { eventId } });
  return { state: "REVEALED", title: full.title, description: full.description, revealAt: full.revealAt };
}

export const themeSchema = z.object({
  title: z.string().trim().min(2, "Tema en az 2 karakter.").max(120),
  description: z.string().trim().max(2000).optional(),
  revealAt: localDate,
});

export async function saveTheme(eventId: string, input: z.infer<typeof themeSchema>) {
  const me = await requireOrganizer(eventId);
  const before = await db.jamTheme.findUnique({ where: { eventId } });
  const data = { title: input.title, description: input.description ?? null, revealAt: input.revealAt };
  await db.jamTheme.upsert({ where: { eventId }, create: { eventId, ...data }, update: data });
  // Tema metni denetim kaydına yazılmaz (kayıtlar başka organizatörlerce erken okunmasın diye yalnızca zaman)
  await audit({ actorId: me.id, eventId, action: "jam.theme", entityType: "JamTheme", entityId: eventId, before: before ? { revealAt: before.revealAt } : null, after: { revealAt: input.revealAt, changedText: before ? before.title !== input.title : true } });
}

export const windowSchema = z
  .object({ jamStart: localDate, jamEnd: localDate, reason: z.string().trim().max(300).optional() })
  .refine((w) => w.jamEnd > w.jamStart, { path: ["jamEnd"], message: "Bitiş başlangıçtan sonra olmalı." });

/** Jam başlangıç/bitişi. Bitişin ileri alınması "süre uzatma"dır: gerekçe ister, katılımcılara bildirilir. */
export async function setJamWindow(eventId: string, input: z.infer<typeof windowSchema>) {
  const me = await requireOrganizer(eventId);
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { jamStart: true, jamEnd: true } });
  const extension = !!ev.jamEnd && input.jamEnd > ev.jamEnd;
  if (extension && (!input.reason || input.reason.length < 5)) throw rule("Süre uzatma için gerekçe yazın (en az 5 karakter).");
  await db.event.update({ where: { id: eventId }, data: { jamStart: input.jamStart, jamEnd: input.jamEnd } });
  await audit({ actorId: me.id, eventId, action: extension ? "jam.extend" : "jam.window", entityType: "Event", entityId: eventId, before: { jamStart: ev.jamStart, jamEnd: ev.jamEnd }, after: { jamStart: input.jamStart, jamEnd: input.jamEnd }, reason: input.reason });
  if (extension) {
    const members = await db.teamMember.findMany({ where: { eventId }, select: { userId: true } });
    const mins = Math.round((input.jamEnd.getTime() - ev.jamEnd!.getTime()) / 60000);
    await notify(members.map((m) => m.userId), { type: "jam", title: `Jam süresi ${mins} dakika uzatıldı`, body: input.reason ?? "", link: `/panel/e/${eventId}/takim`, dedupeKey: `jam:extend:${eventId}:${input.jamEnd.toISOString()}` });
  }
  return { extension };
}

/** Organizatör izleme ekranı: takım bazında ilerleme ve teslim durumu. */
export async function jamMonitor(eventId: string) {
  await requireOrganizer(eventId);
  const [ev, teams, support] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { jamStart: true, jamEnd: true, resultsAt: true, rules: true } }),
    db.team.findMany({
      where: { eventId },
      orderBy: { name: "asc" },
      include: {
        members: { select: { userId: true } },
        tasks: { select: { status: true, updatedAt: true } },
        devlogs: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { devlogs: true } },
        supportRequests: { where: { status: { not: "RESOLVED" } }, select: { id: true } },
        game: { select: { id: true, title: true, slug: true, isPublished: true, finalSubmissionId: true, finalizedAt: true, repoUrl: true, submissions: { orderBy: { version: "desc" }, take: 1, select: { version: true, createdAt: true, isHtml5: true } } } },
      },
    }),
    db.supportRequest.count({ where: { eventId, status: { not: "RESOLVED" } } }),
  ]);
  const rows = teams.map((t) => {
    const last = [t.devlogs[0]?.createdAt, ...t.tasks.map((x) => x.updatedAt), t.game?.submissions[0]?.createdAt].filter(Boolean) as Date[];
    return {
      id: t.id, name: t.name, members: t.members.length,
      tasks: { done: t.tasks.filter((x) => x.status === "DONE").length, total: t.tasks.length },
      devlogs: t._count.devlogs, openSupport: t.supportRequests.length,
      lastActivity: last.length ? new Date(Math.max(...last.map((d) => d.getTime()))) : null,
      game: t.game,
    };
  });
  return { window: ev, state: submissionState(Date.now(), ev), rows, openSupport: support };
}

/** Kurallar metni (Event.rules) – ayarlar ekranındaki temel alanlardan da düzenlenebilir. */
export async function saveRules(eventId: string, rules: string) {
  const me = await requireOrganizer(eventId);
  await db.event.update({ where: { id: eventId }, data: { rules: rules.trim().slice(0, 8000) || null } });
  await audit({ actorId: me.id, eventId, action: "jam.rules", entityType: "Event", entityId: eventId });
}

/** Cron: açıklanan temayı takımlara bildirir (dedupe anahtarıyla bir kez). */
export async function announceRevealedThemes() {
  const due = await db.jamTheme.findMany({ where: { revealAt: { lte: new Date(), gte: new Date(Date.now() - 6 * 3600e3) } }, select: { eventId: true, revealAt: true } });
  let n = 0;
  for (const t of due) {
    const members = await db.teamMember.findMany({ where: { eventId: t.eventId }, select: { userId: true } });
    await notify(members.map((m) => m.userId), { type: "jam", title: "Jam teması açıklandı!", body: "Takım sayfanda temayı gör; geri sayım başladı.", link: `/panel/e/${t.eventId}/takim`, dedupeKey: `jam:theme:${t.eventId}:${t.revealAt.toISOString()}` });
    n++;
  }
  return n;
}
