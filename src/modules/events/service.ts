import "server-only";
import { Prisma, type EventPhase, type EventStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, rule } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { parseLocalDateTime } from "@/lib/time";
import { requireAdmin } from "@/modules/auth/session";
import { requireOrganizer } from "@/modules/authz/policy";
import { eventSettingsSchema, readSettings } from "./settings";
import { seedCategories } from "@/modules/organization/budget";
import { readStory, storySchema } from "@/modules/story/content";

const optDate = z.preprocess(parseLocalDateTime, z.date().nullable());

export const eventBasicsSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    description: z.string().trim().min(10).max(4000),
    location: z.string().trim().max(200).optional(),
    contactEmail: z.string().trim().email().optional(),
    contactPhone: z.string().trim().max(30).optional(),
    rules: z.string().trim().max(10000).optional(),
    applicationStart: optDate,
    applicationEnd: optDate,
    trainingStart: optDate,
    trainingEnd: optDate,
    jamStart: optDate,
    jamEnd: optDate,
    resultsAt: optDate,
    quotaProgrammer: z.coerce.number().int().min(0).max(1000),
    quotaDesigner: z.coerce.number().int().min(0).max(1000),
  })
  .superRefine((v, ctx) => {
    const order: [keyof typeof v, keyof typeof v][] = [
      ["applicationStart", "applicationEnd"],
      ["applicationEnd", "trainingStart"],
      ["trainingStart", "trainingEnd"],
      ["trainingEnd", "jamStart"],
      ["jamStart", "jamEnd"],
      ["jamEnd", "resultsAt"],
    ];
    for (const [a, b] of order) {
      const da = v[a] as Date | null, dbb = v[b] as Date | null;
      if (da && dbb && da > dbb) ctx.addIssue({ code: "custom", path: [b], message: "Tarih sırası hatalı (önceki aşamadan sonra olmalı)." });
    }
  });

export async function createEvent(input: z.infer<typeof eventBasicsSchema>, copyFromId?: string | null) {
  const admin = await requireAdmin();
  const base = slugify(`${input.name}-${input.year}`);
  const slug = (await db.event.findUnique({ where: { slug: base } })) ? `${base}-${Date.now().toString(36).slice(-4)}` : base;

  return db.$transaction(async (tx) => {
    const src = copyFromId
      ? await tx.event.findUnique({
          where: { id: copyFromId },
          include: { activeTheme: true, formFields: true, criteria: true, faqs: true, awardCategories: true, certTemplates: true, templates: true, budgetCategories: true, rateCards: { where: { userId: null, trainingId: null } } },
        })
      : null;
    const event = await tx.event.create({
      data: { ...input, slug, settings: (src?.settings ?? eventSettingsSchema.parse({})) as Prisma.InputJsonValue, copiedFromId: src?.id ?? null },
    });
    // Tema her zaman YENİ bir sürüm olarak kopyalanır; geçmiş etkinliğin teması değişmez (kabul testi 20).
    const t = src?.activeTheme;
    const theme = await tx.eventTheme.create({
      data: {
        eventId: event.id, version: 1, createdById: admin.id,
        ...(t ? { logoUrl: t.logoUrl, coverUrl: t.coverUrl, backgroundUrl: t.backgroundUrl, primaryColor: t.primaryColor, accentColor: t.accentColor, backgroundColor: t.backgroundColor, textColor: t.textColor, headingFont: t.headingFont, bodyFont: t.bodyFont, homeLayout: t.homeLayout as Prisma.InputJsonValue } : {}),
        // Metinler tam olarak yazılır: varsayılanlar sonradan değişse de bu etkinliğin hikâyesi değişmez
        story: readStory(t?.story),
      },
    });
    await tx.event.update({ where: { id: event.id }, data: { activeThemeId: theme.id } });
    if (src) {
      const strip = <T extends { id: string; eventId: string }>(rows: T[]) => rows.map(({ id: _id, eventId: _e, ...r }) => ({ ...r, eventId: event.id }));
      if (src.formFields.length) await tx.applicationFormField.createMany({ data: strip(src.formFields).map((f) => ({ ...f, options: f.options ?? Prisma.JsonNull })) });
      if (src.criteria.length) await tx.criterion.createMany({ data: strip(src.criteria) });
      if (src.faqs.length) await tx.faq.createMany({ data: strip(src.faqs) });
      if (src.awardCategories.length) await tx.awardCategory.createMany({ data: strip(src.awardCategories) });
      if (src.certTemplates.length) await tx.certificateTemplate.createMany({ data: strip(src.certTemplates).map(({ updatedAt: _u, ...r }) => r) });
      if (src.templates.length) await tx.messageTemplate.createMany({ data: src.templates.map(({ id: _i, updatedAt: _u, ...r }) => ({ ...r, eventId: event.id })) });
      // Bütçe planı başlangıç noktası olarak taşınır; gelir-gider kayıtları ve sponsorlar taşınmaz
      if (src.budgetCategories.length) await tx.budgetCategory.createMany({ data: strip(src.budgetCategories) });
      else await seedCategories(event.id, tx);
      if (src.rateCards.length) await tx.rateCard.createMany({ data: strip(src.rateCards).map(({ createdAt: _c, ...r }) => r) });
    } else {
      await seedDefaults(tx, event.id);
    }
    await tx.eventRoleAssignment.create({ data: { eventId: event.id, userId: admin.id, role: "ORGANIZER" } });
    await audit({ actorId: admin.id, eventId: event.id, action: "event.create", entityType: "Event", entityId: event.id, after: { name: event.name, copiedFrom: src?.id } }, tx);
    return event;
  });
}

/** Yeni (kopyasız) etkinlik için makul varsayılan kriterler ve ödüller. */
async function seedDefaults(tx: Prisma.TransactionClient, eventId: string) {
  await seedCategories(eventId, tx);
  await tx.criterion.createMany({
    data: [
      { eventId, scope: "APPLICATION", name: "Teknik deneyim", weight: 0.35, order: 1 },
      { eventId, scope: "APPLICATION", name: "Portfolyo / GitHub", weight: 0.25, order: 2 },
      { eventId, scope: "APPLICATION", name: "Motivasyon", weight: 0.25, order: 3 },
      { eventId, scope: "APPLICATION", name: "Akademik durum", weight: 0.15, order: 4 },
      { eventId, scope: "JURY", name: "Temaya uygunluk", weight: 0.25, order: 1 },
      { eventId, scope: "JURY", name: "Oynanış", weight: 0.3, order: 2 },
      { eventId, scope: "JURY", name: "Görsel ve ses", weight: 0.25, order: 3 },
      { eventId, scope: "JURY", name: "Yaratıcılık", weight: 0.2, order: 4 },
    ],
  });
  await tx.awardCategory.createMany({
    data: [
      { eventId, name: "Genel sıralama", source: "JURY", places: 3, order: 1 },
      { eventId, name: "Halkın favorisi", source: "PUBLIC_VOTE", places: 1, order: 2 },
    ],
  });
  await tx.certificateTemplate.createMany({
    data: [
      { eventId, kind: "PARTICIPANT", title: "Katılım Belgesi", body: "{{name}}, {{eventName}} oyun geliştirme kampı ve Game Jam etkinliğini başarıyla tamamlamıştır." },
      { eventId, kind: "INSTRUCTOR", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} kapsamında eğitmen olarak {{hours}} saat eğitim vermiştir." },
      { eventId, kind: "ASSISTANT", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} kapsamında yardımcı eğitmen olarak görev almıştır." },
      { eventId, kind: "JURY", title: "Teşekkür Belgesi", body: "{{name}}, {{eventName}} Game Jam jürisinde görev almıştır." },
      { eventId, kind: "AWARD", title: "Başarı Belgesi", body: "{{name}}, {{eventName}} Game Jam'de “{{game}}” oyunuyla {{award}} kazanmıştır." },
    ],
  });
}

export async function updateEventBasics(eventId: string, input: z.infer<typeof eventBasicsSchema>) {
  const user = await requireOrganizer(eventId);
  const before = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  if (before.status === "ARCHIVED") throw rule("Arşivlenmiş etkinlik değiştirilemez.");
  await db.event.update({ where: { id: eventId }, data: input });
  await audit({ actorId: user.id, eventId, action: "event.update", entityType: "Event", entityId: eventId, before: { ...before, settings: undefined }, after: input });
}

export async function updateEventSettings(eventId: string, raw: unknown) {
  const user = await requireOrganizer(eventId);
  const event = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  if (event.status === "ARCHIVED") throw rule("Arşivlenmiş etkinlik değiştirilemez.");
  const settings = eventSettingsSchema.parse(raw);
  await db.event.update({ where: { id: eventId }, data: { settings: settings as Prisma.InputJsonValue } });
  await audit({ actorId: user.id, eventId, action: "event.settings", entityType: "Event", entityId: eventId, before: readSettings(event.settings), after: settings });
  return settings;
}

const STATUS_FLOW: Record<EventStatus, EventStatus[]> = { DRAFT: ["PUBLISHED"], PUBLISHED: ["DRAFT", "ARCHIVED"], ARCHIVED: [] };

export async function setEventStatus(eventId: string, status: EventStatus) {
  const user = await requireOrganizer(eventId);
  const e = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  if (!STATUS_FLOW[e.status].includes(status)) throw rule(`“${e.status}” durumundan “${status}” durumuna geçilemez.`);
  if (status === "ARCHIVED" && e.phase !== "COMPLETED") throw rule("Yalnızca tamamlanmış etkinlik arşivlenebilir.");
  await db.event.update({ where: { id: eventId }, data: { status, archivedAt: status === "ARCHIVED" ? new Date() : null } });
  await audit({ actorId: user.id, eventId, action: "event.status", entityType: "Event", entityId: eventId, before: { status: e.status }, after: { status } });
}

export async function setEventPhase(eventId: string, phase: EventPhase) {
  const user = await requireOrganizer(eventId);
  const e = await db.event.findUniqueOrThrow({ where: { id: eventId } });
  if (e.status === "ARCHIVED") throw rule("Arşivlenmiş etkinlik değiştirilemez.");
  await db.event.update({ where: { id: eventId }, data: { phase } });
  await audit({ actorId: user.id, eventId, action: "event.phase", entityType: "Event", entityId: eventId, before: { phase: e.phase }, after: { phase } });
}

/** Etkinlik sayfasındaki sıralanabilir bölümler */
export const HOME_SECTIONS = ["hero", "timeline", "about", "rules", "faq", "sponsors", "games"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "#RRGGBB biçiminde olmalı");
/** WCAG karşıtlık oranı (1–21) */
export function contrast(a: string, b: string) {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const themeSchema = z.object({
  primaryColor: hex,
  accentColor: hex,
  backgroundColor: hex,
  textColor: hex,
  headingFont: z.enum(["Jersey 10", "Atkinson Hyperlegible", "Bricolage Grotesque", "Inter", "JetBrains Mono", "Caveat", "Serif"]),
  bodyFont: z.enum(["Atkinson Hyperlegible", "Inter", "Bricolage Grotesque", "Serif"]),
  logoUrl: z.string().url().optional().nullable(),
  coverUrl: z.string().url().optional().nullable(),
  backgroundUrl: z.string().url().optional().nullable(),
  homeLayout: z.array(z.object({ key: z.enum(HOME_SECTIONS), visible: z.boolean() })),
  story: storySchema,
}).refine((t) => contrast(t.textColor, t.backgroundColor) >= 7, { path: ["textColor"], message: "Metin rengi bu arka planda zor okunuyor; daha koyu metin ya da daha açık arka plan seçin." });

/** Tema düzenlemesi her zaman yeni sürüm oluşturur; arşivdeki etkinlik kendi sürümünü korur. */
export async function saveThemeVersion(eventId: string, input: z.infer<typeof themeSchema>) {
  const user = await requireOrganizer(eventId);
  return db.$transaction(async (tx) => {
    const e = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
    if (e.status === "ARCHIVED") throw rule("Arşivlenmiş etkinliğin teması değiştirilemez.");
    const last = await tx.eventTheme.findFirst({ where: { eventId }, orderBy: { version: "desc" } });
    const theme = await tx.eventTheme.create({ data: { ...input, eventId, version: (last?.version ?? 0) + 1, createdById: user.id } });
    await tx.event.update({ where: { id: eventId }, data: { activeThemeId: theme.id } });
    await audit({ actorId: user.id, eventId, action: "theme.version", entityType: "EventTheme", entityId: theme.id, after: { version: theme.version } }, tx);
    return theme;
  });
}

export async function activateThemeVersion(eventId: string, themeId: string) {
  const user = await requireOrganizer(eventId);
  const t = await db.eventTheme.findFirst({ where: { id: themeId, eventId } });
  if (!t) throw rule("Tema bu etkinliğe ait değil.");
  await db.event.update({ where: { id: eventId }, data: { activeThemeId: t.id } });
  await audit({ actorId: user.id, eventId, action: "theme.activate", entityType: "EventTheme", entityId: t.id });
}

export const faqSchema = z.object({ question: z.string().trim().min(3).max(300), answer: z.string().trim().min(2).max(3000), order: z.coerce.number().int().default(0) });
export async function addFaq(eventId: string, input: z.infer<typeof faqSchema>) {
  const me = await requireOrganizer(eventId);
  const f = await db.faq.create({ data: { ...input, eventId } });
  await audit({ actorId: me.id, eventId, action: "event.faq_add", entityType: "Faq", entityId: f.id, after: { question: f.question } });
}
export async function deleteFaq(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const f = await db.faq.findFirst({ where: { id, eventId } });
  if (!f || !(await db.faq.deleteMany({ where: { id, eventId } })).count) throw conflict("SSS bulunamadı.");
  await audit({ actorId: me.id, eventId, action: "event.faq_delete", entityType: "Faq", entityId: id, before: { question: f.question } });
}

/** Rol atama (organizatör, eğitmen, jüri…). Kullanıcı yoksa davet edilir. */
export async function listEventsForUser(userId: string, admin: boolean) {
  const where = admin ? {} : { roles: { some: { userId, revokedAt: null } } };
  return db.event.findMany({
    where,
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    include: { roles: { where: { userId, revokedAt: null }, select: { role: true } } },
  });
}
