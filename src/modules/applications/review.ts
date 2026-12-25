import "server-only";
import { Prisma, type Category, type ApplicationStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { readSettings } from "@/modules/events/settings";
import { signedUrlFor } from "@/modules/files/service";

export const listFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(["PROGRAMMER", "DESIGNER"]).optional(),
  status: z.enum(["SUBMITTED", "ACCEPTED", "WAITLISTED", "REJECTED", "WITHDRAWN", "PENDING_VERIFICATION"]).optional(),
  classYear: z.coerce.number().int().min(1).max(6).optional(),
  facultyId: z.string().optional(),
  prev: z.enum(["1"]).optional(),
  mine: z.enum(["todo", "done"]).optional(),
  sort: z.enum(["score", "date", "name", "gpa"]).default("score"),
  page: z.coerce.number().int().min(1).default(1),
});

/** Sunucu tarafı filtreleme, sıralama ve sayfalama. */
export async function listApplications(eventId: string, f: z.infer<typeof listFilterSchema>, pageSize = 25) {
  const me = await requireOrganizer(eventId);
  const where: Prisma.ApplicationWhereInput = {
    eventId,
    status: f.status ?? { not: "PENDING_VERIFICATION" },
    ...(f.category && { category: f.category }),
    ...(f.classYear && { classYear: f.classYear }),
    ...(f.facultyId && { facultyId: f.facultyId }),
    ...(f.prev && { previouslyRejected: true }),
    ...(f.mine === "todo" && { reviews: { none: { reviewerId: me.id, status: "SUBMITTED" } } }),
    ...(f.mine === "done" && { reviews: { some: { reviewerId: me.id, status: "SUBMITTED" } } }),
    ...(f.q && {
      OR: [
        { firstName: { contains: f.q, mode: "insensitive" } },
        { lastName: { contains: f.q, mode: "insensitive" } },
        { studentNo: { contains: f.q } },
        { email: { contains: f.q, mode: "insensitive" } },
        { department: { name: { contains: f.q, mode: "insensitive" } } },
      ],
    }),
  };
  const orderBy: Prisma.ApplicationOrderByWithRelationInput[] =
    f.sort === "date" ? [{ submittedAt: "asc" }] : f.sort === "name" ? [{ lastName: "asc" }, { firstName: "asc" }] : f.sort === "gpa" ? [{ gpa: "desc" }] : [{ finalScore: { sort: "desc", nulls: "last" } }, { submittedAt: "asc" }];
  const [items, total] = await Promise.all([
    db.application.findMany({
      where, orderBy, skip: (f.page - 1) * pageSize, take: pageSize,
      select: {
        id: true, firstName: true, lastName: true, studentNo: true, classYear: true, gpa: true, category: true, status: true, selectionList: true,
        finalScore: true, previouslyRejected: true, githubUsername: true, studentVerifiedAt: true,
        department: { select: { name: true } },
        reviews: { where: { status: "SUBMITTED" }, select: { reviewerId: true } },
      },
    }),
    db.application.count({ where }),
  ]);
  return { items: items.map((i) => ({ ...i, reviewCount: i.reviews.length, reviewedByMe: i.reviews.some((r) => r.reviewerId === me.id) })), total, meId: me.id };
}

export async function getApplicationDetail(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const app = await db.application.findFirst({
    where: { id, eventId },
    include: {
      faculty: true, department: true, invite: true,
      reviews: { include: { reviewer: { select: { id: true, firstName: true, lastName: true } }, scores: true } },
    },
  });
  if (!app) throw notFound("Başvuru bulunamadı.");
  const criteria = await db.criterion.findMany({ where: { eventId, scope: "APPLICATION", isActive: true }, orderBy: { order: "asc" } });
  const mine = app.reviews.find((r) => r.reviewerId === me.id) ?? null;
  // Bağımsız değerlendirme: kendi puanını göndermeden diğerlerinin puanını göremezsin; özel notlar yalnızca yazarına görünür.
  const canSeeOthers = mine?.status === "SUBMITTED";
  const others = app.reviews
    .filter((r) => r.reviewerId !== me.id && r.status === "SUBMITTED")
    .map((r) => ({ id: r.id, reviewer: r.reviewer, total: canSeeOthers ? r.total : null, submittedAt: r.submittedAt }));
  const history = await db.application.findMany({
    where: { eventId: { not: eventId }, OR: [{ studentNo: app.studentNo }, { email: app.email }], emailVerifiedAt: { not: null } },
    select: { id: true, status: true, event: { select: { name: true, year: true } } },
    orderBy: { createdAt: "desc" },
  });
  return { app, criteria, mine, others, canSeeOthers, history, meId: me.id };
}

export async function transcriptUrl(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const app = await db.application.findFirst({ where: { id, eventId }, select: { transcriptFileId: true } });
  if (!app?.transcriptFileId) throw notFound("Transkript yok.");
  return signedUrlFor(app.transcriptFileId, me.id, eventId);
}

export const reviewSchema = z.object({
  scores: z.record(z.string(), z.coerce.number().int()),
  privateNote: z.string().trim().max(3000).optional(),
  submit: z.boolean(),
});

/** Ağırlıklı toplam, 0–100 ölçeğine normalize edilir. */
export function weightedTotal(criteria: { id: string; weight: Prisma.Decimal | number; minScore: number; maxScore: number }[], scores: Record<string, number>) {
  let sum = 0, wsum = 0;
  for (const c of criteria) {
    const w = Number(c.weight);
    const s = scores[c.id];
    if (s === undefined) continue;
    sum += w * ((s - c.minScore) / (c.maxScore - c.minScore || 1));
    wsum += w;
  }
  return wsum ? (sum / wsum) * 100 : 0;
}

export async function saveReview(eventId: string, appId: string, input: z.infer<typeof reviewSchema>) {
  const me = await requireOrganizer(eventId);
  const app = await db.application.findFirst({ where: { id: appId, eventId } });
  if (!app) throw notFound();
  if (!["SUBMITTED", "WAITLISTED"].includes(app.status)) throw rule("Karar verilmiş başvurunun puanı değiştirilemez.");
  const criteria = await db.criterion.findMany({ where: { eventId, scope: "APPLICATION", isActive: true } });
  for (const c of criteria) {
    const v = input.scores[c.id];
    if (input.submit && v === undefined) throw rule(`“${c.name}” için puan verin.`);
    if (v !== undefined && (v < c.minScore || v > c.maxScore)) throw rule(`“${c.name}” puanı ${c.minScore}–${c.maxScore} arasında olmalı.`);
  }
  const unknown = Object.keys(input.scores).filter((k) => !criteria.some((c) => c.id === k));
  if (unknown.length) throw rule("Geçersiz kriter.");
  const total = weightedTotal(criteria, input.scores);
  await db.$transaction(async (tx) => {
    const review = await tx.applicationReview.upsert({
      where: { applicationId_reviewerId: { applicationId: appId, reviewerId: me.id } },
      create: { applicationId: appId, reviewerId: me.id, privateNote: input.privateNote, status: input.submit ? "SUBMITTED" : "DRAFT", total, submittedAt: input.submit ? new Date() : null },
      update: { privateNote: input.privateNote, status: input.submit ? "SUBMITTED" : "DRAFT", total, submittedAt: input.submit ? new Date() : null },
    });
    await tx.applicationReviewScore.deleteMany({ where: { reviewId: review.id } });
    await tx.applicationReviewScore.createMany({ data: Object.entries(input.scores).map(([criterionId, score]) => ({ reviewId: review.id, criterionId, score })) });
  });
  if (input.submit) await recomputeScore(eventId, appId);
  await audit({ actorId: me.id, eventId, action: input.submit ? "review.submit" : "review.draft", entityType: "Application", entityId: appId });
}

/** Nihai puan = organizatör puanlarının ortalaması + öncelik bonusları (ayarlardan). */
export async function recomputeScore(eventId: string, appId: string) {
  const [event, app, reviews] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } }),
    db.application.findUniqueOrThrow({ where: { id: appId } }),
    db.applicationReview.findMany({ where: { applicationId: appId, status: "SUBMITTED" }, select: { total: true } }),
  ]);
  if (!reviews.length) {
    await db.application.update({ where: { id: appId }, data: { finalScore: null } });
    return null;
  }
  const s = readSettings(event.settings).selection;
  const avg = reviews.reduce((a, r) => a + Number(r.total ?? 0), 0) / reviews.length;
  const bonus = (s.priorityClassYears.includes(app.classYear) ? s.classYearBonus : 0) + (app.previouslyRejected ? s.previouslyRejectedBonus : 0);
  const finalScore = Math.round((avg + bonus) * 1000) / 1000;
  await db.application.update({ where: { id: appId }, data: { finalScore: new Prisma.Decimal(finalScore) } });
  return finalScore;
}

export async function recomputeAll(eventId: string) {
  const me = await requireOrganizer(eventId);
  const apps = await db.application.findMany({ where: { eventId, status: { in: ["SUBMITTED", "WAITLISTED"] } }, select: { id: true } });
  for (const a of apps) await recomputeScore(eventId, a.id);
  await audit({ actorId: me.id, eventId, action: "review.recompute", entityType: "Event", entityId: eventId, after: { count: apps.length } });
  return apps.length;
}

export async function markStudentVerified(eventId: string, appId: string, verified: boolean) {
  const me = await requireOrganizer(eventId);
  const r = await db.application.updateMany({ where: { id: appId, eventId }, data: { studentVerifiedAt: verified ? new Date() : null, studentVerifiedBy: verified ? me.id : null } });
  if (!r.count) throw notFound();
  await audit({ actorId: me.id, eventId, action: "application.student_verified", entityType: "Application", entityId: appId, after: { verified } });
}

/* ── Kriter yönetimi (başvuru ve jüri) ── */
export const criteriaSchema = z
  .array(z.object({ id: z.string().optional(), name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).optional(), weight: z.number().gt(0, "Ağırlık 0'dan büyük olmalı.").max(1), minScore: z.number().int().min(0), maxScore: z.number().int().max(100), order: z.number().int() }))
  .min(1, "En az bir kriter gerekli.")
  .superRefine((rows, ctx) => {
    const sum = rows.reduce((a, r) => a + r.weight, 0);
    if (Math.abs(sum - 1) > 0.001) ctx.addIssue({ code: "custom", message: `Ağırlıkların toplamı 1 olmalı (şu an ${sum.toFixed(3)}).` });
    rows.forEach((r, i) => r.minScore >= r.maxScore && ctx.addIssue({ code: "custom", path: [i, "maxScore"], message: "Azami puan asgari puandan büyük olmalı." }));
  });

/**
 * Kriterleri kaydeder. Hatalı ağırlıklar reddedilir (kabul testi 15).
 * Puan verilmiş bir kriter silinmez, pasifleştirilir (geçmiş puanlar korunur).
 */
export async function saveCriteria(eventId: string, scope: "APPLICATION" | "JURY", rows: z.infer<typeof criteriaSchema>) {
  const me = await requireOrganizer(eventId);
  const parsed = criteriaSchema.parse(rows);
  if (scope === "JURY") {
    const locked = await db.juryEvaluation.count({ where: { game: { eventId }, status: "SUBMITTED" } });
    if (locked) throw rule("Onaylanmış jüri değerlendirmesi varken kriterler değiştirilemez.");
  }
  await db.$transaction(async (tx) => {
    const existing = await tx.criterion.findMany({ where: { eventId, scope } });
    const keep = new Set(parsed.filter((r) => r.id).map((r) => r.id!));
    for (const c of existing.filter((c) => !keep.has(c.id))) await tx.criterion.update({ where: { id: c.id }, data: { isActive: false } });
    for (const r of parsed) {
      const data = { name: r.name, description: r.description, weight: new Prisma.Decimal(r.weight), minScore: r.minScore, maxScore: r.maxScore, order: r.order, isActive: true };
      if (r.id && existing.some((c) => c.id === r.id)) await tx.criterion.update({ where: { id: r.id }, data });
      else await tx.criterion.create({ data: { ...data, eventId, scope } });
    }
  });
  await audit({ actorId: me.id, eventId, action: "criteria.save", entityType: "Event", entityId: eventId, after: { scope, rows: parsed } });
}

export type ListRow = { id: string; name: string; category: Category; finalScore: number | null; status: ApplicationStatus; previouslyRejected: boolean; classYear: number };
