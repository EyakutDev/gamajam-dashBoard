import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { money } from "@/lib/money";
import { localDate } from "@/lib/time";
import { requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { MEAL_LABEL } from "./defaults";

export const mealSchema = z
  .object({
    date: localDate,
    mealType: z.enum(Object.keys(MEAL_LABEL) as [keyof typeof MEAL_LABEL], "Öğün seçin."),
    description: z.string({ message: "Menü ya da açıklama yazın." }).trim().min(2, "En az 2 karakter.").max(300),
    location: z.string().trim().max(120).optional(),
    headcount: z.coerce.number({ message: "Kişi sayısı girin." }).int("Tam sayı girin.").min(1, "En az 1 kişi.").max(5000),
    cost: money.optional(),
    isConfirmed: z.preprocess((v) => v === "on" || v === true, z.boolean()).default(false),
  })
  .refine((v) => !v.isConfirmed || v.cost !== undefined, { path: ["cost"], message: "Kesinleşen öğünün maliyetini girin (ücretsizse 0)." });

export async function listMeals(eventId: string) {
  await requireOrganizer(eventId);
  const [items, people] = await Promise.all([
    db.mealPlan.findMany({ where: { eventId }, orderBy: { date: "asc" } }),
    db.eventRoleAssignment.findMany({ where: { eventId, revokedAt: null }, distinct: ["userId"], select: { userId: true } }),
  ]);
  return { items, people: people.length };
}

/** Katılımcı ve görevlilerin gördüğü yemek programı: maliyet ve kişi sayısı sorguya hiç girmez. */
export async function mealProgram(eventId: string) {
  await requireEventRole(eventId, ["PARTICIPANT", "INSTRUCTOR", "ASSISTANT", "JURY", "ORGANIZER"]);
  return db.mealPlan.findMany({ where: { eventId, date: { gte: new Date(Date.now() - 2 * 3600e3) } }, orderBy: { date: "asc" }, take: 30, select: { id: true, date: true, mealType: true, description: true, location: true } });
}

export async function saveMeal(eventId: string, id: string | null, input: z.infer<typeof mealSchema>) {
  const me = await requireOrganizer(eventId);
  const old = id ? await db.mealPlan.findFirst({ where: { id, eventId } }) : null;
  if (id && !old) throw notFound("Öğün bulunamadı.");
  const data = { ...input, location: input.location ?? null, cost: input.cost === undefined ? null : new Prisma.Decimal(input.cost) };
  const row = old ? await db.mealPlan.update({ where: { id: old.id }, data }) : await db.mealPlan.create({ data: { ...data, eventId } });
  await audit({ actorId: me.id, eventId, action: old ? "meal.update" : "meal.create", entityType: "MealPlan", entityId: row.id, before: old ? { headcount: old.headcount, cost: old.cost?.toString() ?? null, isConfirmed: old.isConfirmed } : undefined, after: { mealType: input.mealType, headcount: input.headcount, cost: input.cost ?? null, isConfirmed: input.isConfirmed } });
  return row;
}

export async function deleteMeal(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const old = await db.mealPlan.findFirst({ where: { id, eventId } });
  if (!old) throw notFound("Öğün bulunamadı.");
  await db.mealPlan.delete({ where: { id } });
  await audit({ actorId: me.id, eventId, action: "meal.delete", entityType: "MealPlan", entityId: id, before: { description: old.description, cost: old.cost?.toString() ?? null } });
}
