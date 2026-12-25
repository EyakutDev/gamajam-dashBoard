import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { money, positiveMoney } from "@/lib/money";
import { localDate } from "@/lib/time";
import { formatMoney, fullName } from "@/lib/utils";
import { requireOrganizer } from "@/modules/authz/policy";
import { payoutAmountCents, resolveRate, toCents } from "@/modules/camp/logic";
import { DEFAULT_CATEGORIES, mealLabel, SOURCE_HINT } from "./defaults";
import { costReport, type LedgerRow } from "./logic";

const dec = (v: string) => new Prisma.Decimal(v);

/** Yeni etkinlikte (kopya değilse) ve kategorisi hiç olmayan etkinlikte çağrılır; var olan kategoriye dokunmaz. */
export async function seedCategories(eventId: string, tx: Prisma.TransactionClient = db) {
  await tx.budgetCategory.createMany({ data: DEFAULT_CATEGORIES.map((c) => ({ ...c, eventId })), skipDuplicates: true });
}

export async function createDefaultCategories(eventId: string) {
  const me = await requireOrganizer(eventId);
  await seedCategories(eventId);
  await audit({ actorId: me.id, eventId, action: "budget.categories_default", entityType: "Event", entityId: eventId });
}

/**
 * Bütçenin tek kaynağı olan hareket listesi. Elle girilen kayıtların yanında üç otomatik kaynak vardır:
 *  - sponsor: tahsil edilen tutar gerçekleşen, kalan taahhüt beklenen gelir
 *  - hakediş: onaylı ve ödenmiş olan gerçekleşen, bekleyen ile henüz oluşmamış (tarifeden tahmin) beklenen gider
 *  - yemek planı: kesinleşmiş maliyet gerçekleşen, diğerleri beklenen gider
 * Otomatik kaynaklı kategorilere elle kayıt girilemediği için aynı tutar iki kez sayılamaz.
 */
async function buildLedger(eventId: string) {
  const [categories, items, sponsors, payouts, trainings, cards, meals] = await Promise.all([
    db.budgetCategory.findMany({ where: { eventId }, orderBy: [{ type: "asc" }, { order: "asc" }, { name: "asc" }] }),
    db.budgetItem.findMany({ where: { eventId }, include: { sponsor: { select: { name: true } } } }),
    db.sponsor.findMany({ where: { eventId, cashAmount: { not: null } }, select: { id: true, name: true, cashAmount: true } }),
    db.payout.findMany({ where: { eventId }, include: { user: { select: { firstName: true, lastName: true } }, training: { select: { title: true, startsAt: true } } } }),
    db.training.findMany({ where: { eventId, status: { not: "CANCELLED" } }, select: { id: true, title: true, startsAt: true, plannedMinutes: true, actualMinutes: true, staff: { select: { userId: true, role: true, user: { select: { firstName: true, lastName: true } } } } } }),
    db.rateCard.findMany({ where: { eventId, isActive: true }, orderBy: { createdAt: "asc" } }),
    db.mealPlan.findMany({ where: { eventId, cost: { gt: 0 } } }),
  ]);
  const auto = Object.fromEntries(categories.filter((c) => c.source).map((c) => [c.source!, c.id])) as Partial<Record<"SPONSOR" | "PAYOUT" | "MEAL", string>>;
  const rows: LedgerRow[] = items.map((i) => ({
    id: i.id, date: i.date, type: i.type, categoryId: i.categoryId, cents: toCents(i.amount), status: "ACTUAL",
    description: i.sponsor ? `${i.sponsor.name}: ${i.description}` : i.description, origin: i.sponsorId ? "SPONSOR" : "MANUAL", documentNo: i.documentNo, sponsorId: i.sponsorId,
  }));
  const missingRates: string[] = [];

  if (auto.SPONSOR)
    for (const s of sponsors) {
      const left = toCents(s.cashAmount!) - rows.filter((r) => r.sponsorId === s.id).reduce((a, r) => a + r.cents, 0);
      if (left > 0) rows.push({ id: `sponsor:${s.id}`, date: null, type: "INCOME", categoryId: auto.SPONSOR, description: `${s.name}: kalan taahhüt`, cents: left, status: "PENDING", origin: "SPONSOR", sponsorId: s.id, note: "Tahsil edilmedi" });
    }
  if (auto.PAYOUT) {
    for (const p of payouts) {
      const cents = toCents(p.amount);
      if (cents > 0) rows.push({ id: `payout:${p.id}`, date: p.paidAt ?? p.approvedAt ?? p.training.startsAt, type: "EXPENSE", categoryId: auto.PAYOUT, description: `${fullName(p.user)} · ${p.training.title}`, cents, status: p.status === "PENDING" ? "PENDING" : "ACTUAL", origin: "PAYOUT", note: { PENDING: "Onay bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi" }[p.status] });
    }
    const done = new Set(payouts.map((p) => `${p.trainingId}:${p.userId}`));
    for (const t of trainings)
      for (const s of t.staff) {
        if (done.has(`${t.id}:${s.userId}`)) continue;
        const card = resolveRate(cards, { userId: s.userId, trainingId: t.id, role: s.role });
        if (!card) { missingRates.push(`${fullName(s.user)} · ${t.title}`); continue; }
        const cents = payoutAmountCents(t.actualMinutes ?? t.plannedMinutes, card.hourlyRate);
        if (cents > 0) rows.push({ id: `estimate:${t.id}:${s.userId}`, date: t.startsAt, type: "EXPENSE", categoryId: auto.PAYOUT, description: `${fullName(s.user)} · ${t.title}`, cents, status: "PENDING", origin: "PAYOUT", note: "Tarifeden tahmin" });
      }
  }
  if (auto.MEAL)
    for (const m of meals)
      rows.push({ id: `meal:${m.id}`, date: m.date, type: "EXPENSE", categoryId: auto.MEAL, description: `${mealLabel(m.mealType)}: ${m.description}`, cents: toCents(m.cost!), status: m.isConfirmed ? "ACTUAL" : "PENDING", origin: "MEAL", note: m.isConfirmed ? `${m.headcount} kişi · kesinleşti` : `${m.headcount} kişi · kesinleşmedi` });

  // En yeni üstte; tarihi olmayan bekleyen taahhütler en başta
  rows.sort((a, b) => (b.date?.getTime() ?? Infinity) - (a.date?.getTime() ?? Infinity) || a.description.localeCompare(b.description, "tr"));
  return { categories, rows, missingRates };
}

async function reportFor(eventId: string) {
  const [ledger, participants] = await Promise.all([buildLedger(eventId), db.eventRoleAssignment.count({ where: { eventId, role: "PARTICIPANT", revokedAt: null } })]);
  const categories = ledger.categories.map((c) => ({ id: c.id, name: c.name, type: c.type, source: c.source, plannedCents: toCents(c.planned) }));
  return { report: costReport(categories, ledger.rows, participants), rows: ledger.rows, missingRates: ledger.missingRates };
}

/** Yetkiyi çağıran denetler (karşılaştırma raporu, etkinlikleri organizatörlüğe göre süzer). */
export const budgetReport = async (eventId: string) => (await reportFor(eventId)).report;

export async function getBudget(eventId: string) {
  await requireOrganizer(eventId);
  const [r, inKind] = await Promise.all([reportFor(eventId), db.sponsor.aggregate({ where: { eventId }, _sum: { inKindValue: true } })]);
  return { ...r, inKindCents: toCents(inKind._sum.inKindValue ?? 0) };
}

/* ── Kategoriler ve plan ── */
export const categorySchema = z.object({ type: z.enum(["INCOME", "EXPENSE"], "Gelir ya da gider seçin."), name: z.string({ message: "Ad girin." }).trim().min(2, "En az 2 karakter.").max(60), planned: money.optional() });

const clash = (e: unknown) => { throw isUniqueViolation(e) ? conflict("Bu adda bir kategori zaten var.") : e; };

export async function createCategory(eventId: string, input: z.infer<typeof categorySchema>) {
  const me = await requireOrganizer(eventId);
  const last = await db.budgetCategory.aggregate({ where: { eventId, type: input.type }, _max: { order: true } });
  const c = await db.budgetCategory.create({ data: { eventId, type: input.type, name: input.name, planned: dec(input.planned ?? "0"), order: (last._max.order ?? 0) + 1 } }).catch(clash);
  await audit({ actorId: me.id, eventId, action: "budget.category_create", entityType: "BudgetCategory", entityId: c!.id, after: input });
}

/** Tüm kategorilerin adı ve planlanan tutarı tek formdan kaydedilir; yalnızca değişenler yazılır. */
export async function savePlan(eventId: string, entries: { id: string; name: string; planned: string }[]) {
  const me = await requireOrganizer(eventId);
  const current = new Map((await db.budgetCategory.findMany({ where: { eventId } })).map((c) => [c.id, c]));
  const changed = entries.filter((e) => {
    const c = current.get(e.id);
    if (!c) throw notFound("Kategori bulunamadı.");
    return c.name !== e.name || !c.planned.equals(e.planned);
  });
  if (!changed.length) return 0;
  await db.$transaction(changed.map((e) => db.budgetCategory.update({ where: { id: e.id }, data: { name: e.name, planned: dec(e.planned) } }))).catch(clash);
  const snap = (f: (id: string) => { name: string; planned: string }) => Object.fromEntries(changed.map((e) => [e.id, f(e.id)]));
  await audit({
    actorId: me.id, eventId, action: "budget.plan", entityType: "Event", entityId: eventId,
    before: snap((id) => ({ name: current.get(id)!.name, planned: current.get(id)!.planned.toString() })),
    after: snap((id) => { const e = changed.find((x) => x.id === id)!; return { name: e.name, planned: e.planned }; }),
  });
  return changed.length;
}

export async function deleteCategory(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const c = await db.budgetCategory.findFirst({ where: { id, eventId }, include: { _count: { select: { items: true } } } });
  if (!c) throw notFound("Kategori bulunamadı.");
  if (c.source) throw rule("Bu kategorinin satırları otomatik gelir; silinemez, adını değiştirebilirsiniz.");
  if (c._count.items) throw rule(`Kategoride ${c._count.items} kayıt var. Önce kayıtları silin ya da başka kategoriye taşıyın.`);
  await db.budgetCategory.delete({ where: { id } });
  await audit({ actorId: me.id, eventId, action: "budget.category_delete", entityType: "BudgetCategory", entityId: id, before: { name: c.name, planned: c.planned.toString() } });
}

/* ── Elle girilen gelir ve giderler ── */
export const itemSchema = z.object({
  categoryId: z.string({ message: "Kategori seçin." }).min(1, "Kategori seçin."),
  description: z.string({ message: "Açıklama yazın." }).trim().min(3, "En az 3 karakter.").max(200),
  amount: positiveMoney,
  date: localDate,
  documentNo: z.string().trim().max(60).optional(),
});

export async function saveItem(eventId: string, id: string | null, input: z.infer<typeof itemSchema>) {
  const me = await requireOrganizer(eventId);
  const [cat, old] = await Promise.all([
    db.budgetCategory.findFirst({ where: { id: input.categoryId, eventId } }),
    id ? db.budgetItem.findFirst({ where: { id, eventId } }) : null,
  ]);
  if (!cat) throw notFound("Kategori bulunamadı.");
  if (id && !old) throw notFound("Kayıt bulunamadı.");
  if (cat.source) throw rule(`“${cat.name}” satırları elle girilmez (${SOURCE_HINT[cat.source].toLocaleLowerCase("tr-TR")}).`);
  if (old?.sponsorId) throw rule("Sponsor tahsilatı düzenlenmez; silip yeniden girin.");
  const data = { type: cat.type, categoryId: cat.id, description: input.description, amount: dec(input.amount), date: input.date, documentNo: input.documentNo ?? null };
  const item = old ? await db.budgetItem.update({ where: { id: old.id }, data }) : await db.budgetItem.create({ data: { ...data, eventId } });
  await audit({ actorId: me.id, eventId, action: old ? "budget.item_update" : "budget.item_create", entityType: "BudgetItem", entityId: item.id, before: old ? { description: old.description, amount: old.amount.toString(), categoryId: old.categoryId } : undefined, after: { description: input.description, amount: input.amount, category: cat.name } });
  return item;
}

export async function deleteItem(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const old = await db.budgetItem.findFirst({ where: { id, eventId }, include: { category: { select: { name: true } } } });
  if (!old) throw notFound("Kayıt bulunamadı.");
  await db.budgetItem.delete({ where: { id } });
  await audit({ actorId: me.id, eventId, action: "budget.item_delete", entityType: "BudgetItem", entityId: id, before: { description: old.description, amount: old.amount.toString(), category: old.category.name, sponsorId: old.sponsorId, documentNo: old.documentNo } });
}

export const lira = (cents: number) => formatMoney(cents / 100);
