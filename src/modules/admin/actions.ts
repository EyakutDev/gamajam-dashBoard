"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import { eraseUser } from "@/modules/privacy/retention";
import * as svc from "./service";

const R = () => revalidatePath("/panel/yonetim", "layout");

export async function userActiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const v = parse(z.object({ userId: z.string(), active: z.enum(["1", "0"]), reason: z.string().trim().min(3, "Gerekçe yazın.") }), formToObject(fd));
    await svc.setUserActive(v.userId, v.active === "1", v.reason);
  }, "Hesap durumu güncellendi.");
  R();
  return r;
}
export async function eraseUserAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const v = parse(z.object({ userId: z.string(), reason: z.string().trim().min(3, "Gerekçe yazın.") }), formToObject(fd));
    await eraseUser(v.userId, v.reason);
  }, "Kişisel veriler silindi.");
  R();
  return r;
}
export async function userAdminAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.setSystemAdmin(String(fd.get("userId")), fd.get("admin") === "1"), "Sistem rolü güncellendi.");
  R();
  return r;
}
export async function addFacultyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.addFaculty(parse(svc.facultySchema, formToObject(fd))), "Fakülte eklendi.");
  R();
  return r;
}
export async function addDepartmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.addDepartment(parse(svc.departmentSchema, formToObject(fd))), "Bölüm eklendi.");
  R();
  return r;
}
export async function toggleFacultyAction(id: string, active: boolean) {
  await svc.toggleFaculty(id, active);
  R();
}
export async function toggleDepartmentAction(id: string, active: boolean) {
  await svc.toggleDepartment(id, active);
  R();
}
