import "server-only";
import type { TaskStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { localDate } from "@/lib/time";
import { formatDate, fullName } from "@/lib/utils";
import { requireOrganizer } from "@/modules/authz/policy";
import { notify } from "@/modules/notify/notifications";

/** Organizatörler arasında görev dağılımı. Görev yalnızca etkinliğin aktif organizatörüne atanabilir. */
export const orgTaskSchema = z.object({
  title: z.string({ message: "Başlık yazın." }).trim().min(3, "En az 3 karakter.").max(150),
  description: z.string().trim().max(1000).optional(),
  assigneeId: z.string().optional(),
  dueAt: localDate.optional(),
});

export async function listOrgTasks(eventId: string, onlyMine = false) {
  const me = await requireOrganizer(eventId);
  const [tasks, organizers] = await Promise.all([
    db.organizerTask.findMany({ where: { eventId, ...(onlyMine && { assigneeId: me.id }) }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], include: { assignee: { select: { id: true, firstName: true, lastName: true } } } }),
    db.eventRoleAssignment.findMany({ where: { eventId, role: "ORGANIZER", revokedAt: null }, select: { user: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { user: { firstName: "asc" } } }),
  ]);
  return { me, tasks, organizers: organizers.map((o) => ({ id: o.user.id, name: fullName(o.user) })) };
}

export async function saveOrgTask(eventId: string, id: string | null, input: z.infer<typeof orgTaskSchema>) {
  const me = await requireOrganizer(eventId);
  const old = id ? await db.organizerTask.findFirst({ where: { id, eventId } }) : null;
  if (id && !old) throw notFound("Görev bulunamadı.");
  const assigneeId = input.assigneeId ?? null;
  if (assigneeId && !(await db.eventRoleAssignment.findFirst({ where: { eventId, userId: assigneeId, role: "ORGANIZER", revokedAt: null } }))) throw rule("Görev yalnızca bu etkinliğin organizatörlerine atanabilir.");
  const data = { title: input.title, description: input.description ?? null, assigneeId, dueAt: input.dueAt ?? null };
  const row = old ? await db.organizerTask.update({ where: { id: old.id }, data }) : await db.organizerTask.create({ data: { ...data, eventId } });
  await audit({ actorId: me.id, eventId, action: old ? "orgtask.update" : "orgtask.create", entityType: "OrganizerTask", entityId: row.id, before: old ? { title: old.title, assigneeId: old.assigneeId, dueAt: old.dueAt } : undefined, after: data });
  if (assigneeId && assigneeId !== me.id && assigneeId !== old?.assigneeId)
    await notify([assigneeId], { type: "task", title: `Sana görev verildi: ${row.title}`, body: row.dueAt ? `Son tarih: ${formatDate(row.dueAt, true)}` : "Son tarih belirtilmedi.", link: `/panel/e/${eventId}/gorevler` });
  return row;
}

export async function setOrgTaskStatus(eventId: string, id: string, status: TaskStatus) {
  const me = await requireOrganizer(eventId);
  const old = await db.organizerTask.findFirst({ where: { id, eventId } });
  if (!old) throw notFound("Görev bulunamadı.");
  if (old.status === status) return;
  await db.organizerTask.update({ where: { id }, data: { status, completedAt: status === "DONE" ? new Date() : null } });
  await audit({ actorId: me.id, eventId, action: "orgtask.status", entityType: "OrganizerTask", entityId: id, before: { status: old.status }, after: { status } });
}

export async function deleteOrgTask(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const old = await db.organizerTask.findFirst({ where: { id, eventId } });
  if (!old) throw notFound("Görev bulunamadı.");
  await db.organizerTask.delete({ where: { id } });
  await audit({ actorId: me.id, eventId, action: "orgtask.delete", entityType: "OrganizerTask", entityId: id, before: { title: old.title, status: old.status } });
}
