import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { rule } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";

/** İsteğe bağlı çekirdek alanlar – organizatör zorunlu yapabilir ya da gizleyebilir. */
export const CORE_OPTIONAL = {
  githubUsername: "GitHub profil bağlantısı",
  portfolioUrl: "Portfolyo bağlantısı",
  experience: "Önceki oyun geliştirme deneyimi",
  technologies: "Bilinen teknoloji ve araçlar",
  motivation: "Neden kampa katılmak istiyorsun?",
} as const;
export type CoreKey = keyof typeof CORE_OPTIONAL;
/** Organizatör ayrıca belirtmediyse zorunlu olan alanlar */
const REQUIRED_BY_DEFAULT: CoreKey[] = ["motivation"];

export async function getFormConfig(eventId: string) {
  const rows = await db.applicationFormField.findMany({ where: { eventId }, orderBy: { order: "asc" } });
  const core = Object.fromEntries(
    (Object.keys(CORE_OPTIONAL) as CoreKey[]).map((k) => {
      const r = rows.find((x) => x.isCore && x.key === k);
      return [k, { visible: r ? r.isActive : true, required: r ? r.required : REQUIRED_BY_DEFAULT.includes(k), label: r?.label ?? CORE_OPTIONAL[k] }];
    }),
  ) as Record<CoreKey, { visible: boolean; required: boolean; label: string }>;
  const custom = rows.filter((r) => !r.isCore);
  return { core, custom };
}

export const customFieldSchema = z.object({
  label: z.string().trim().min(2).max(120),
  type: z.enum(["TEXT", "TEXTAREA", "URL", "NUMBER", "SELECT", "CHECKBOX"]),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  helpText: z.string().trim().max(200).optional(),
  order: z.number().int().min(0).max(999).default(0),
});

export async function addCustomField(eventId: string, input: z.infer<typeof customFieldSchema>) {
  const u = await requireOrganizer(eventId);
  if (input.type === "SELECT" && !input.options?.length) throw rule("Seçim alanı için en az bir seçenek girin.");
  const key = `f_${Date.now().toString(36)}`;
  const f = await db.applicationFormField.create({
    data: { eventId, key, label: input.label, type: input.type, required: input.required, helpText: input.helpText, order: input.order, options: input.options ? input.options : Prisma.JsonNull },
  });
  await audit({ actorId: u.id, eventId, action: "form.field_add", entityType: "ApplicationFormField", entityId: f.id, after: input });
}

export async function setCustomFieldActive(eventId: string, id: string, isActive: boolean) {
  const u = await requireOrganizer(eventId);
  await db.applicationFormField.updateMany({ where: { id, eventId, isCore: false }, data: { isActive } });
  await audit({ actorId: u.id, eventId, action: "form.field_toggle", entityType: "ApplicationFormField", entityId: id, after: { isActive } });
}

export async function saveCoreConfig(eventId: string, cfg: Record<CoreKey, { visible: boolean; required: boolean }>) {
  const u = await requireOrganizer(eventId);
  for (const k of Object.keys(CORE_OPTIONAL) as CoreKey[]) {
    const c = cfg[k];
    if (c.required && !c.visible) throw rule(`“${CORE_OPTIONAL[k]}” zorunluysa gizlenemez.`);
    await db.applicationFormField.upsert({
      where: { eventId_key: { eventId, key: k } },
      create: { eventId, key: k, label: CORE_OPTIONAL[k], isCore: true, required: c.required, isActive: c.visible },
      update: { required: c.required, isActive: c.visible },
    });
  }
  await audit({ actorId: u.id, eventId, action: "form.core_config", entityType: "Event", entityId: eventId, after: cfg });
}
