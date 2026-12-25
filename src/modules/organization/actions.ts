"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import { money } from "@/lib/money";
import * as budget from "./budget";
import * as meals from "./meals";
import * as res from "./resources";
import * as sponsors from "./sponsors";
import * as tasks from "./tasks";

type Page = "butce" | "kaynaklar" | "gorevler";
async function run<T>(eventId: string, page: Page, fn: () => Promise<T>, message?: string | ((d: T) => string)): Promise<ActionResult> {
  const r = await runAction(fn);
  revalidatePath(`/panel/e/${eventId}/${page}`, "layout");
  if (r.ok) return { ok: true, message: typeof message === "function" ? message(r.data as T) : message };
  return r;
}

/* ── Bütçe ── */
export async function createDefaultCategoriesAction(eventId: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "butce", () => budget.createDefaultCategories(eventId), "Kategoriler oluşturuldu.");
}
export async function createCategoryAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "butce", () => budget.createCategory(eventId, parse(budget.categorySchema, formToObject(fd))), "Kategori eklendi.");
}
export async function savePlanAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "butce", () => {
    const f = formToObject(fd);
    const ids = [...fd.keys()].filter((k) => k.startsWith("plan_")).map((k) => k.slice(5));
    const shape = Object.fromEntries(ids.flatMap((id) => [[`plan_${id}`, money.default("0")], [`name_${id}`, z.string({ message: "Ad girin." }).min(2, "En az 2 karakter.").max(60)]]));
    const v = parse(z.object(shape), f) as Record<string, string>;
    return budget.savePlan(eventId, ids.map((id) => ({ id, name: v[`name_${id}`], planned: v[`plan_${id}`] })));
  }, (n) => (n ? "Plan kaydedildi." : "Değişiklik yok."));
}
export async function deleteCategoryAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "butce", () => budget.deleteCategory(eventId, id));
}
export async function saveItemAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "butce", () => budget.saveItem(eventId, id, parse(budget.itemSchema, formToObject(fd))), id ? "Kayıt güncellendi." : "Kayıt eklendi.");
}
export async function deleteItemAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "butce", () => budget.deleteItem(eventId, id));
}

/* ── Sponsorlar ── */
export async function saveSponsorAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await run(eventId, "butce", () => sponsors.saveSponsor(eventId, id, parse(sponsors.sponsorSchema, formToObject(fd))), id ? "Sponsor güncellendi." : "Sponsor eklendi.");
  revalidatePath("/etkinlik/[slug]", "page");
  return r;
}
export async function deleteSponsorAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await run(eventId, "butce", () => sponsors.deleteSponsor(eventId, id));
  revalidatePath("/etkinlik/[slug]", "page");
  return r;
}
export async function collectCashAction(eventId: string, sponsorId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "butce", () => sponsors.collectCash(eventId, sponsorId, parse(sponsors.collectionSchema, formToObject(fd))), "Tahsilat bütçeye gelir olarak işlendi.");
}

/* ── Alan ve ekipman ── */
export async function saveWorkspaceAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.saveWorkspace(eventId, id, parse(res.workspaceSchema, formToObject(fd))), id ? "Alan güncellendi." : "Alan eklendi.");
}
export async function deleteWorkspaceAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.deleteWorkspace(eventId, id));
}
export async function assignWorkspaceAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.assignWorkspace(eventId, teamId, String(fd.get("workspaceId") ?? "") || null), "Kaydedildi.");
}
export async function autoPlaceAction(eventId: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.autoPlace(eventId), (r) => `${r.placed} takım yerleştirildi.${r.left.length ? ` Sığmayanlar: ${r.left.join(", ")}.` : ""}`);
}
export async function saveEquipmentAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.saveEquipment(eventId, id, parse(res.equipmentSchema, formToObject(fd))), id ? "Ekipman güncellendi." : "Ekipman eklendi.");
}
export async function deleteEquipmentAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.deleteEquipment(eventId, id));
}
export async function allocateAction(eventId: string, equipmentId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => res.allocateEquipment(eventId, equipmentId, parse(res.allocationSchema, formToObject(fd))), "Tahsis edildi.");
}
export async function returnAction(eventId: string, allocationId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const q = fd.get("quantity");
  return run(eventId, "kaynaklar", () => res.returnEquipment(eventId, allocationId, q ? Number(q) : undefined));
}

/* ── Yemek ve ikram ── */
export async function saveMealAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => meals.saveMeal(eventId, id, parse(meals.mealSchema, formToObject(fd))), id ? "Öğün güncellendi." : "Öğün eklendi.");
}
export async function deleteMealAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "kaynaklar", () => meals.deleteMeal(eventId, id));
}

/* ── Görev dağılımı ── */
export async function saveOrgTaskAction(eventId: string, id: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "gorevler", () => tasks.saveOrgTask(eventId, id, parse(tasks.orgTaskSchema, formToObject(fd))), id ? "Görev güncellendi." : "Görev eklendi.");
}
export async function setOrgTaskStatusAction(eventId: string, id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(eventId, "gorevler", () => tasks.setOrgTaskStatus(eventId, id, parse(z.enum(["TODO", "DOING", "DONE"]), fd.get("status"))));
}
export async function deleteOrgTaskAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  return run(eventId, "gorevler", () => tasks.deleteOrgTask(eventId, id));
}
