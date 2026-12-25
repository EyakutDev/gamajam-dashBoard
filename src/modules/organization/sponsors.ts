import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { money, positiveMoney } from "@/lib/money";
import { localDate } from "@/lib/time";
import { formatMoney } from "@/lib/utils";
import { requireOrganizer } from "@/modules/authz/policy";
import { claimFile, publicFileUrl } from "@/modules/files/service";

const dec = (v?: string) => (v && Number(v) > 0 ? new Prisma.Decimal(v) : null);

export const sponsorSchema = z.object({
  name: z.string({ message: "Ad girin." }).trim().min(2, "En az 2 karakter.").max(100),
  category: z.enum(["MAIN", "GOLD", "SILVER", "SUPPORTER", "MEDIA"], "Kategori seçin."),
  url: z.url({ protocol: /^https?$/, message: "https:// ile başlayan bir adres girin." }).max(300).optional(),
  cashAmount: money.optional(),
  inKindDescription: z.string().trim().max(300).optional(),
  inKindValue: money.optional(),
  order: z.coerce.number().int().min(0).max(999).default(0),
  logoFileId: z.string().optional(),
  removeLogo: z.preprocess((v) => v === "on" || v === true, z.boolean()).default(false),
});

export async function listSponsors(eventId: string) {
  await requireOrganizer(eventId);
  const rows = await db.sponsor.findMany({ where: { eventId }, orderBy: [{ category: "asc" }, { order: "asc" }, { name: "asc" }], include: { budgetItems: { orderBy: { date: "desc" } } } });
  return rows.map((s) => {
    const collected = s.budgetItems.reduce((a, i) => a.add(i.amount), new Prisma.Decimal(0));
    return { ...s, collected, remaining: s.cashAmount ? Prisma.Decimal.max(s.cashAmount.sub(collected), 0) : new Prisma.Decimal(0) };
  });
}

/** Tahsilat toplamı ve taahhüt aynı satır kilidi altında okunur; eşzamanlı iki tahsilat taahhüdü aşamaz. */
async function lockSponsor(tx: Prisma.TransactionClient, eventId: string, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Sponsor" WHERE "id" = ${id} FOR UPDATE`;
  const s = await tx.sponsor.findFirst({ where: { id, eventId } });
  if (!s) throw notFound("Sponsor bulunamadı.");
  const sum = await tx.budgetItem.aggregate({ where: { sponsorId: id }, _sum: { amount: true } });
  return { s, collected: sum._sum.amount ?? new Prisma.Decimal(0) };
}

export async function saveSponsor(eventId: string, id: string | null, input: z.infer<typeof sponsorSchema>) {
  const me = await requireOrganizer(eventId);
  const cash = dec(input.cashAmount);
  const logo = input.logoFileId ? publicFileUrl((await claimFile(input.logoFileId, "EVENT_ASSET")).key) : input.removeLogo ? null : undefined;
  const data = {
    name: input.name, category: input.category, url: input.url ?? null, cashAmount: cash,
    inKindDescription: input.inKindDescription ?? null, inKindValue: dec(input.inKindValue), order: input.order, ...(logo !== undefined && { logoUrl: logo }),
  };
  const { row, old } = await db.$transaction(async (tx) => {
    if (!id) return { row: await tx.sponsor.create({ data: { ...data, eventId } }), old: null };
    const { s, collected } = await lockSponsor(tx, eventId, id);
    if (collected.gt(cash ?? 0)) throw rule(`Bu sponsordan ${formatMoney(collected)} tahsil edildi; nakdi destek bunun altına indirilemez.`);
    return { row: await tx.sponsor.update({ where: { id }, data }), old: s };
  });
  const view = (s: typeof row) => ({ name: s.name, category: s.category, url: s.url, cashAmount: s.cashAmount?.toString() ?? null, inKindDescription: s.inKindDescription, inKindValue: s.inKindValue?.toString() ?? null });
  await audit({ actorId: me.id, eventId, action: old ? "sponsor.update" : "sponsor.create", entityType: "Sponsor", entityId: row.id, before: old ? view(old) : undefined, after: view(row) });
  return row;
}

export async function deleteSponsor(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const name = await db.$transaction(async (tx) => {
    const { s, collected } = await lockSponsor(tx, eventId, id);
    if (collected.gt(0)) throw rule("Bu sponsordan tahsilat kaydı var. Önce tahsilatları silin.");
    await tx.sponsor.delete({ where: { id } });
    return s.name;
  });
  await audit({ actorId: me.id, eventId, action: "sponsor.delete", entityType: "Sponsor", entityId: id, before: { name } });
}

export const collectionSchema = z.object({ amount: positiveMoney, date: localDate, documentNo: z.string().trim().max(60).optional() });

/** Nakdi desteğin tahsilatı (taksitli olabilir). Bütçeye gelir olarak yalnızca burada yazılır. */
export async function collectCash(eventId: string, sponsorId: string, input: z.infer<typeof collectionSchema>) {
  const me = await requireOrganizer(eventId);
  const amount = new Prisma.Decimal(input.amount);
  const item = await db.$transaction(async (tx) => {
    const { s, collected } = await lockSponsor(tx, eventId, sponsorId);
    if (!s.cashAmount) throw rule("Önce sponsorun nakdi destek tutarını girin.");
    const left = s.cashAmount.sub(collected);
    if (amount.gt(left)) throw rule(left.gt(0) ? `Kalan taahhüt ${formatMoney(left)}; daha fazlası girilemez.` : "Taahhüdün tamamı zaten tahsil edildi.");
    const cat = await tx.budgetCategory.findUnique({ where: { eventId_source: { eventId, source: "SPONSOR" } } });
    if (!cat) throw rule("Önce Bütçe sayfasında kategorileri oluşturun.");
    return tx.budgetItem.create({ data: { eventId, type: "INCOME", categoryId: cat.id, sponsorId, amount, date: input.date, documentNo: input.documentNo ?? null, description: "nakdi destek" } });
  });
  await audit({ actorId: me.id, eventId, action: "sponsor.collect", entityType: "Sponsor", entityId: sponsorId, after: { amount: input.amount, documentNo: input.documentNo, itemId: item.id } });
  return item;
}
