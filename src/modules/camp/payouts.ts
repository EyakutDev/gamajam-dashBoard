import "server-only";
import { Prisma, type PayoutStatus, type StaffRole } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { fullName } from "@/lib/utils";
import { isAdmin, requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { notify } from "@/modules/notify/notifications";
import { requireTraining } from "./access";
import { fromCents, payoutAmountCents, rateSpecificity, resolveRate } from "./logic";

const dec = (v: string | number) => new Prisma.Decimal(v);

/* ── Tarifeler ── */
export const rateCardSchema = z.object({
  role: z.enum(["INSTRUCTOR", "ASSISTANT"]),
  userId: z.string().optional(),
  trainingId: z.string().optional(),
  hourlyRate: z.string().trim().regex(/^\d{1,9}([.,]\d{1,2})?$/, "Tutarı 1250 ya da 1250,50 biçiminde girin.").transform((s) => s.replace(",", ".")),
});

export async function listRateCards(eventId: string) {
  await requireOrganizer(eventId);
  return db.rateCard.findMany({
    where: { eventId }, orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: { user: { select: { firstName: true, lastName: true } }, training: { select: { title: true } } },
  });
}

/**
 * Yeni tarife, aynı kapsamdaki (rol + kişi + eğitim) eski tarifeyi pasifleştirir; geçmiş silinmez.
 * Onaylanmış ya da ödenmiş hakedişler anlık görüntü olduğu için tarife değişikliğinden etkilenmez (kabul testi 16).
 */
export async function saveRateCard(eventId: string, input: z.infer<typeof rateCardSchema>) {
  const me = await requireOrganizer(eventId);
  if (input.trainingId && !(await db.training.findFirst({ where: { id: input.trainingId, eventId } }))) throw notFound("Eğitim bulunamadı.");
  if (input.userId && !(await db.eventRoleAssignment.findFirst({ where: { eventId, userId: input.userId, role: input.role, revokedAt: null } }))) throw rule("Kişinin bu etkinlikte seçilen rolü yok.");
  const scope = { eventId, role: input.role as StaffRole, userId: input.userId ?? null, trainingId: input.trainingId ?? null };
  const card = await db.$transaction(async (tx) => {
    await tx.rateCard.updateMany({ where: { ...scope, isActive: true }, data: { isActive: false } });
    return tx.rateCard.create({ data: { ...scope, hourlyRate: dec(input.hourlyRate) } });
  });
  await audit({ actorId: me.id, eventId, action: "rate.save", entityType: "RateCard", entityId: card.id, after: input });
  return card;
}

export async function deactivateRateCard(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const r = await db.rateCard.updateMany({ where: { id, eventId }, data: { isActive: false } });
  if (!r.count) throw notFound();
  await audit({ actorId: me.id, eventId, action: "rate.deactivate", entityType: "RateCard", entityId: id });
}

/* ── Süre onayı ve hakediş üretimi ── */
export const durationSchema = z.object({ actualMinutes: z.coerce.number().int("Dakika tam sayı olmalı.").min(1, "En az 1 dakika.").max(720, "En fazla 720 dakika."), reason: z.string().trim().max(500).optional() });

/**
 * Gerçekleşen süreyi onaylar ve atanmış her personel için hakediş anlık görüntüsü oluşturur.
 * Tarifesi olmayan kişi için hakediş oluşmaz, listede bildirilir. Onaylanmış/ödenmiş hakedişlere dokunulmaz.
 */
export async function approveDuration(trainingId: string, input: z.infer<typeof durationSchema>) {
  const { user, training } = await requireTraining(trainingId, "manage");
  if (training.status === "CANCELLED") throw rule("İptal edilen eğitim için hakediş oluşmaz.");
  if (training.startsAt > new Date()) throw rule("Henüz başlamamış eğitimin süresi onaylanamaz.");
  if (training.actualMinutes != null && training.actualMinutes !== input.actualMinutes && !input.reason) throw rule("Onaylanmış süreyi değiştirmek için gerekçe yazın.");
  const cards = await db.rateCard.findMany({ where: { eventId: training.eventId, isActive: true }, orderBy: { createdAt: "asc" } });
  const staff = await db.trainingStaff.findMany({ where: { trainingId }, include: { user: true } });
  const created: string[] = [], updated: string[] = [], locked: string[] = [], missing: string[] = [];

  await db.$transaction(async (tx) => {
    // İki organizatör aynı anda onaylarsa sıraya girerler; aynı hakediş iki kez oluşturulmaya çalışılmaz
    await tx.$queryRaw`SELECT id FROM "Training" WHERE id = ${trainingId} FOR UPDATE`;
    await tx.training.update({ where: { id: trainingId }, data: { actualMinutes: input.actualMinutes, durationApprovedAt: new Date(), durationApprovedBy: user.id, status: "COMPLETED" } });
    for (const s of staff) {
      const existing = await tx.payout.findUnique({ where: { trainingId_userId: { trainingId, userId: s.userId } } });
      if (existing && existing.status !== "PENDING") { if (existing.approvedMinutes !== input.actualMinutes) locked.push(fullName(s.user)); continue; }
      const card = resolveRate(cards, { userId: s.userId, trainingId, role: s.role });
      if (!card) { missing.push(fullName(s.user)); continue; }
      const amount = fromCents(payoutAmountCents(input.actualMinutes, card.hourlyRate));
      if (!existing) {
        await tx.payout.create({ data: { eventId: training.eventId, trainingId, userId: s.userId, role: s.role, approvedMinutes: input.actualMinutes, hourlyRate: card.hourlyRate, amount: dec(amount) } });
        created.push(fullName(s.user));
      } else if (existing.approvedMinutes !== input.actualMinutes || !existing.hourlyRate.equals(card.hourlyRate)) {
        // Okuma ile yazma arasında başka organizatör onayladıysa onaylı hakediş ezilmez
        const r = await tx.payout.updateMany({ where: { id: existing.id, status: "PENDING" }, data: { approvedMinutes: input.actualMinutes, hourlyRate: card.hourlyRate, amount: dec(amount), role: s.role } });
        if (!r.count) { locked.push(fullName(s.user)); continue; }
        await tx.payoutAdjustment.create({ data: { payoutId: existing.id, oldMinutes: existing.approvedMinutes, newMinutes: input.actualMinutes, oldAmount: existing.amount, newAmount: dec(amount), reason: input.reason || "Süre yeniden onaylandı", actorId: user.id } });
        updated.push(fullName(s.user));
      }
    }
  });
  await audit({ actorId: user.id, eventId: training.eventId, action: "training.duration_approve", entityType: "Training", entityId: trainingId, before: { actualMinutes: training.actualMinutes }, after: { actualMinutes: input.actualMinutes, created, updated, locked, missing }, reason: input.reason });
  return { created, updated, locked, missing };
}

/** Tek hakedişte süre düzeltmesi. Ödenmiş hakediş değiştirilemez; onaylı olan yeniden onaya düşer. Her düzeltme kayıtlıdır (kabul testi 17). */
export async function adjustPayout(eventId: string, payoutId: string, newMinutes: number, reason: string) {
  const me = await requireOrganizer(eventId);
  if (!Number.isInteger(newMinutes) || newMinutes < 0 || newMinutes > 720) throw rule("Süre 0–720 dakika arası tam sayı olmalı.");
  if (reason.trim().length < 5) throw rule("Düzeltme gerekçesi yazın (en az 5 karakter).");
  const p = await db.payout.findFirst({ where: { id: payoutId, eventId } });
  if (!p) throw notFound();
  if (p.status === "PAID") throw rule("Ödenmiş hakediş değiştirilemez.");
  if (p.approvedMinutes === newMinutes) throw rule("Süre zaten bu değerde.");
  const amount = dec(fromCents(payoutAmountCents(newMinutes, p.hourlyRate)));
  await db.$transaction(async (tx) => {
    // Koşullu güncelleme: arada ödenen ya da başkasının düzelttiği hakediş ezilmez
    const r = await tx.payout.updateMany({ where: { id: payoutId, status: p.status, approvedMinutes: p.approvedMinutes }, data: { approvedMinutes: newMinutes, amount, status: "PENDING", approvedAt: null, approvedById: null } });
    if (!r.count) throw rule("Hakediş başka biri tarafından güncellendi; sayfayı yenileyin.");
    await tx.payoutAdjustment.create({ data: { payoutId, oldMinutes: p.approvedMinutes, newMinutes, oldAmount: p.amount, newAmount: amount, reason: reason.trim(), actorId: me.id } });
  });
  await audit({ actorId: me.id, eventId, action: "payout.adjust", entityType: "Payout", entityId: payoutId, before: { minutes: p.approvedMinutes, amount: p.amount.toString(), status: p.status }, after: { minutes: newMinutes, amount: amount.toString() }, reason });
}

/** Durum geçişleri yalnızca ileri: PENDING → APPROVED → PAID. Koşullu güncelleme ile çift tıklamada iki kez işlenmez. */
const NEXT: Record<PayoutStatus, PayoutStatus | null> = { PENDING: "APPROVED", APPROVED: "PAID", PAID: null };

export async function advancePayout(eventId: string, payoutId: string, to: "APPROVED" | "PAID", note?: string) {
  const me = await requireOrganizer(eventId);
  const p = await db.payout.findFirst({ where: { id: payoutId, eventId }, include: { training: { select: { title: true } } } });
  if (!p) throw notFound();
  if (NEXT[p.status] !== to) throw rule(`Hakediş ${p.status} durumundan ${to} durumuna geçemez.`);
  if (p.userId === me.id && !isAdmin(me)) throw rule("Kendi hakedişinizi onaylayamazsınız; başka bir organizatör onaylamalı.");
  const r = await db.payout.updateMany({
    where: { id: payoutId, status: p.status, approvedMinutes: p.approvedMinutes },
    data: to === "APPROVED" ? { status: to, approvedAt: new Date(), approvedById: me.id } : { status: to, paidAt: new Date(), paymentNote: note?.trim() || null },
  });
  if (!r.count) throw rule("Hakediş başka biri tarafından güncellendi; sayfayı yenileyin.");
  await notify([p.userId], { type: "payout", title: to === "APPROVED" ? "Hakedişin onaylandı" : "Hakedişin ödendi", body: `${p.training.title} · ${p.amount.toString()} ₺`, link: `/panel/e/${eventId}/egitmen/hakedis`, dedupeKey: `payout:${payoutId}:${to}` });
  await audit({ actorId: me.id, eventId, action: `payout.${to.toLowerCase()}`, entityType: "Payout", entityId: payoutId, after: { note } });
}

export async function approveAllPending(eventId: string) {
  const me = await requireOrganizer(eventId);
  const pending = await db.payout.findMany({ where: { eventId, status: "PENDING", ...(isAdmin(me) ? {} : { userId: { not: me.id } }) }, select: { id: true } });
  let n = 0;
  for (const p of pending) { await advancePayout(eventId, p.id, "APPROVED").then(() => n++).catch(() => undefined); }
  return n;
}

export async function listPayouts(eventId: string, status?: PayoutStatus) {
  await requireOrganizer(eventId);
  const items = await db.payout.findMany({
    where: { eventId, ...(status && { status }) }, orderBy: [{ status: "asc" }, { training: { startsAt: "asc" } }],
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true } }, training: { select: { id: true, title: true, startsAt: true } }, adjustments: { orderBy: { createdAt: "desc" } } },
  });
  const totals = await db.payout.groupBy({ by: ["status"], where: { eventId }, _sum: { amount: true }, _count: true });
  return { items, totals: Object.fromEntries(totals.map((t) => [t.status, { sum: t._sum.amount?.toString() ?? "0", count: t._count }])) as Partial<Record<PayoutStatus, { sum: string; count: number }>> };
}

/** Henüz süresi onaylanmamış ya da tarifesi eksik eğitimler (organizatöre uyarı). */
export async function payoutGaps(eventId: string) {
  await requireOrganizer(eventId);
  const [trainings, cards] = await Promise.all([
    db.training.findMany({ where: { eventId, status: { not: "CANCELLED" }, startsAt: { lt: new Date() } }, include: { staff: { include: { user: { select: { firstName: true, lastName: true } } } } }, orderBy: { startsAt: "asc" } }),
    db.rateCard.findMany({ where: { eventId, isActive: true } }),
  ]);
  return trainings.map((t) => ({
    id: t.id, title: t.title, startsAt: t.startsAt, plannedMinutes: t.plannedMinutes, actualMinutes: t.actualMinutes, approved: !!t.durationApprovedAt,
    staff: t.staff.map((s) => {
      const c = resolveRate(cards, { userId: s.userId, trainingId: t.id, role: s.role });
      return { name: fullName(s.user), role: s.role, rate: c?.hourlyRate.toString() ?? null, level: c ? rateSpecificity(c, { userId: s.userId, trainingId: t.id, role: s.role }) : 0 };
    }),
  }));
}

export async function myPayouts(eventId: string) {
  const user = await requireEventRole(eventId, ["INSTRUCTOR", "ASSISTANT"]);
  const items = await db.payout.findMany({
    where: { eventId, userId: user.id }, orderBy: { training: { startsAt: "asc" } },
    include: { training: { select: { title: true, startsAt: true, plannedMinutes: true } }, adjustments: { orderBy: { createdAt: "desc" }, select: { oldMinutes: true, newMinutes: true, oldAmount: true, newAmount: true, reason: true, createdAt: true } } },
  });
  const sum = (s?: PayoutStatus) => items.filter((i) => !s || i.status === s).reduce((a, i) => a.add(i.amount), dec(0)).toString();
  return { items, total: sum(), pending: sum("PENDING"), approved: sum("APPROVED"), paid: sum("PAID") };
}
