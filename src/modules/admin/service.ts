import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { rule } from "@/lib/errors";
import { requireAdmin, revokeAllSessions } from "@/modules/auth/session";

export async function setUserActive(userId: string, active: boolean, reason: string) {
  const admin = await requireAdmin();
  if (userId === admin.id) throw rule("Kendi hesabınızı pasifleştiremezsiniz.");
  await db.user.update({ where: { id: userId }, data: { isActive: active } });
  if (!active) await revokeAllSessions(userId); // pasif hesabın oturumları hemen düşer
  await audit({ actorId: admin.id, action: active ? "user.activate" : "user.deactivate", entityType: "User", entityId: userId, reason });
}

export async function setSystemAdmin(userId: string, makeAdmin: boolean) {
  const admin = await requireAdmin();
  if (userId === admin.id && !makeAdmin) throw rule("Kendi yöneticiliğinizi kaldıramazsınız.");
  await db.user.update({ where: { id: userId }, data: { systemRole: makeAdmin ? "ADMIN" : "USER" } });
  await audit({ actorId: admin.id, action: "user.system_role", entityType: "User", entityId: userId, after: { admin: makeAdmin } });
}

export const facultySchema = z.object({ name: z.string().trim().min(3).max(150) });
export const departmentSchema = z.object({ facultyId: z.string().min(1), name: z.string().trim().min(2).max(150) });

export async function addFaculty(input: z.infer<typeof facultySchema>) {
  const admin = await requireAdmin();
  const f = await db.faculty.create({ data: input });
  await audit({ actorId: admin.id, action: "faculty.create", entityType: "Faculty", entityId: f.id, after: input });
}
export async function addDepartment(input: z.infer<typeof departmentSchema>) {
  const admin = await requireAdmin();
  const d = await db.department.create({ data: input });
  await audit({ actorId: admin.id, action: "department.create", entityType: "Department", entityId: d.id, after: input });
}
export async function toggleFaculty(id: string, isActive: boolean) {
  const admin = await requireAdmin();
  await db.faculty.update({ where: { id }, data: { isActive } });
  await audit({ actorId: admin.id, action: "faculty.toggle", entityType: "Faculty", entityId: id, after: { isActive } });
}
export async function toggleDepartment(id: string, isActive: boolean) {
  const admin = await requireAdmin();
  await db.department.update({ where: { id }, data: { isActive } });
  await audit({ actorId: admin.id, action: "department.toggle", entityType: "Department", entityId: id, after: { isActive } });
}

export async function searchUsers(q: string, page: number, pageSize = 25) {
  await requireAdmin();
  const where = q
    ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { firstName: { contains: q, mode: "insensitive" as const } }, { lastName: { contains: q, mode: "insensitive" as const } }] }
    : {};
  const [items, total] = await Promise.all([
    db.user.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, email: true, firstName: true, lastName: true, isActive: true, systemRole: true, lastLoginAt: true } }),
    db.user.count({ where }),
  ]);
  return { items, total };
}
