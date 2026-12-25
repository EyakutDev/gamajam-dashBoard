import "server-only";
import { z } from "zod";
import type { TaskStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { requireEventRole } from "@/modules/authz/policy";
import { notify } from "@/modules/notify/notifications";
import { teamCreative } from "./creative";
import { readTheme } from "./control";
import { assertTeamMember } from "./teams";
import { submissionState } from "./logic";

/**
 * Takımın özel çalışma alanı (PDF madde 10–11): üyeler, yaratıcı girdiler, tema ve geri sayım,
 * görevler, devlog, GitHub deposu ve eğitmen destek talepleri. Yalnızca takım üyeleri ve organizatörler girer.
 */
export async function getWorkspace(teamId: string) {
  const { user, team, asOrganizer } = await assertTeamMember(teamId);
  const [event, members, creative, tasks, devlogs, support, game, theme] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: team.eventId }, select: { id: true, name: true, jamStart: true, jamEnd: true, rules: true } }),
    db.teamMember.findMany({ where: { teamId }, include: { user: { select: { id: true, firstName: true, lastName: true, githubUsername: true, email: true } } }, orderBy: { category: "asc" } }),
    teamCreative(teamId),
    db.teamTask.findMany({ where: { teamId }, orderBy: [{ status: "asc" }, { order: "asc" }, { createdAt: "asc" }], include: { assignee: { select: { id: true, firstName: true } } } }),
    db.devlogPost.findMany({ where: { teamId }, orderBy: { createdAt: "desc" }, take: 30, include: { author: { select: { id: true, firstName: true, lastName: true } } } }),
    db.supportRequest.findMany({ where: { teamId }, orderBy: { createdAt: "desc" }, include: { requester: { select: { firstName: true } }, assignee: { select: { firstName: true, lastName: true } } } }),
    db.game.findUnique({ where: { teamId }, select: { id: true, title: true, repoUrl: true, finalSubmissionId: true, isPublished: true, slug: true, _count: { select: { submissions: true } } } }),
    readTheme(team.eventId),
  ]);
  return { me: user, team, asOrganizer, event, members, creative, tasks, devlogs, support, game, theme, state: submissionState(Date.now(), event) };
}

/* ── Görevler ── */
export const taskSchema = z.object({
  title: z.string().trim().min(2, "En az 2 karakter.").max(120),
  description: z.string().trim().max(1000).optional(),
  assigneeId: z.string().optional(),
});

async function assertAssignee(teamId: string, assigneeId?: string) {
  if (!assigneeId) return null;
  const m = await db.teamMember.findFirst({ where: { teamId, userId: assigneeId } });
  if (!m) throw rule("Görev yalnızca takım üyelerine atanabilir.");
  return assigneeId;
}

export async function createTask(teamId: string, input: z.infer<typeof taskSchema>) {
  const { user } = await assertTeamMember(teamId);
  await enforce(`task:${user.id}`, 120, 3600);
  const assigneeId = await assertAssignee(teamId, input.assigneeId);
  const max = await db.teamTask.aggregate({ where: { teamId }, _max: { order: true } });
  return db.teamTask.create({ data: { teamId, title: input.title, description: input.description ?? null, assigneeId, order: (max._max.order ?? 0) + 1 } });
}

export async function updateTask(teamId: string, taskId: string, patch: { status?: TaskStatus; assigneeId?: string | null }) {
  await assertTeamMember(teamId);
  const data: { status?: TaskStatus; assigneeId?: string | null } = {};
  if (patch.status) data.status = patch.status;
  if (patch.assigneeId !== undefined) data.assigneeId = patch.assigneeId ? await assertAssignee(teamId, patch.assigneeId) : null;
  const r = await db.teamTask.updateMany({ where: { id: taskId, teamId }, data });
  if (!r.count) throw notFound("Görev bulunamadı.");
}

export async function deleteTask(teamId: string, taskId: string) {
  await assertTeamMember(teamId);
  const r = await db.teamTask.deleteMany({ where: { id: taskId, teamId } });
  if (!r.count) throw notFound("Görev bulunamadı.");
}

/* ── Devlog ── */
export const devlogSchema = z.object({ title: z.string().trim().min(3).max(120), body: z.string().trim().min(10, "En az 10 karakter.").max(5000) });

export async function addDevlog(teamId: string, input: z.infer<typeof devlogSchema>) {
  const { user, team } = await assertTeamMember(teamId);
  await enforce(`devlog:${user.id}`, 30, 3600);
  const post = await db.devlogPost.create({ data: { teamId, authorId: user.id, title: input.title, body: input.body } });
  await audit({ actorId: user.id, eventId: team.eventId, action: "devlog.create", entityType: "DevlogPost", entityId: post.id });
  return post;
}

export async function deleteDevlog(teamId: string, postId: string) {
  const { user, team, asOrganizer } = await assertTeamMember(teamId);
  const r = await db.devlogPost.deleteMany({ where: { id: postId, teamId, ...(asOrganizer ? {} : { authorId: user.id }) } });
  if (!r.count) throw notFound("Yalnızca kendi yazınızı silebilirsiniz.");
  await audit({ actorId: user.id, eventId: team.eventId, action: "devlog.delete", entityType: "DevlogPost", entityId: postId });
}

/* ── GitHub deposu (oyun kaydına yazılır; oyun taslağı yoksa oluşturulur) ── */
export const repoSchema = z.object({
  repoUrl: z.string().trim().regex(/^https:\/\/(github\.com|gitlab\.com)\/[\w.-]+\/[\w.-]+\/?$/, "https://github.com/kullanici/depo biçiminde olmalı.").optional(),
});

export async function saveRepo(teamId: string, repoUrl: string | undefined) {
  const { user, team } = await assertTeamMember(teamId);
  const { ensureGame } = await import("./games");
  const game = await ensureGame(team);
  await db.game.update({ where: { id: game.id }, data: { repoUrl: repoUrl ?? null } });
  await audit({ actorId: user.id, eventId: team.eventId, action: "game.repo", entityType: "Game", entityId: game.id, after: { repoUrl } });
}

/* ── Destek talepleri ── */
export const supportSchema = z.object({ title: z.string().trim().min(3).max(120), body: z.string().trim().min(10, "Sorunu biraz daha açıklayın (en az 10 karakter).").max(2000) });

export async function createSupport(teamId: string, input: z.infer<typeof supportSchema>) {
  const { user, team } = await assertTeamMember(teamId);
  await enforce(`support:${teamId}`, 10, 3600, "Bir saatte en fazla 10 destek talebi açılabilir.");
  const req = await db.supportRequest.create({ data: { eventId: team.eventId, teamId, requesterId: user.id, title: input.title, body: input.body } });
  const staff = await db.eventRoleAssignment.findMany({ where: { eventId: team.eventId, role: { in: ["INSTRUCTOR", "ASSISTANT", "ORGANIZER"] }, revokedAt: null }, select: { userId: true } });
  await notify(staff.map((s) => s.userId), { type: "support", title: `Destek talebi: ${team.name}`, body: input.title, link: `/panel/e/${team.eventId}/destek` });
  return req;
}

/** Eğitmen, asistan ve organizatörler tüm talepleri görür. */
export async function listSupport(eventId: string, status?: "OPEN" | "IN_PROGRESS" | "RESOLVED") {
  await requireEventRole(eventId, ["ORGANIZER", "INSTRUCTOR", "ASSISTANT"]);
  return db.supportRequest.findMany({
    where: { eventId, ...(status && { status }) },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: { team: { select: { id: true, name: true } }, requester: { select: { firstName: true, lastName: true } }, assignee: { select: { id: true, firstName: true, lastName: true } } },
  });
}

export async function claimSupport(eventId: string, id: string) {
  const me = await requireEventRole(eventId, ["ORGANIZER", "INSTRUCTOR", "ASSISTANT"]);
  const r = await db.supportRequest.updateMany({ where: { id, eventId, status: "OPEN" }, data: { assigneeId: me.id, status: "IN_PROGRESS" } });
  if (!r.count) throw rule("Talep başka biri tarafından üstlenilmiş ya da kapanmış.");
  const s = await db.supportRequest.findUniqueOrThrow({ where: { id }, select: { requesterId: true, title: true } });
  await notify([s.requesterId], { type: "support", title: `${me.firstName} ${me.lastName} talebinle ilgileniyor`, body: s.title, link: `/panel/e/${eventId}/takim#destek` });
}

export async function resolveSupport(eventId: string, id: string, response: string) {
  const me = await requireEventRole(eventId, ["ORGANIZER", "INSTRUCTOR", "ASSISTANT"]);
  if (response.trim().length < 3) throw rule("Kısa bir yanıt yazın.");
  const r = await db.supportRequest.updateMany({ where: { id, eventId, status: { not: "RESOLVED" } }, data: { response: response.trim().slice(0, 2000), status: "RESOLVED", resolvedAt: new Date(), assigneeId: me.id } });
  if (!r.count) throw rule("Talep zaten kapanmış.");
  const s = await db.supportRequest.findUniqueOrThrow({ where: { id }, select: { requesterId: true, title: true, teamId: true } });
  const members = await db.teamMember.findMany({ where: { teamId: s.teamId }, select: { userId: true } });
  await notify(members.map((m) => m.userId), { type: "support", title: "Destek talebin yanıtlandı", body: s.title, link: `/panel/e/${eventId}/takim#destek` });
  await audit({ actorId: me.id, eventId, action: "support.resolve", entityType: "SupportRequest", entityId: id });
}
