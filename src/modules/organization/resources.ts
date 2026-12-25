import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { notify } from "@/modules/notify/notifications";
import { placeTeams } from "./logic";

/** Çalışma alanları ile bilgisayar/ekipman envanteri. Kapasite ve stok kuralları satır kilidi altında denetlenir. */

type Tx = Prisma.TransactionClient;

export async function getResources(eventId: string) {
  await requireOrganizer(eventId);
  const [workspaces, equipment, teams] = await Promise.all([
    db.workspace.findMany({ where: { eventId }, orderBy: { name: "asc" }, include: { teams: { orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { members: true } } } }, equipment: { where: { returnedAt: null }, include: { equipment: { select: { name: true } } } } } }),
    db.equipment.findMany({ where: { eventId }, orderBy: [{ kind: "asc" }, { name: "asc" }, { serialNo: "asc" }], include: { allocations: { orderBy: { allocatedAt: "desc" }, include: { team: { select: { name: true } }, workspace: { select: { name: true } } } } } }),
    db.team.findMany({ where: { eventId }, orderBy: { name: "asc" }, select: { id: true, name: true, workspaceId: true, _count: { select: { members: true } } } }),
  ]);
  return {
    workspaces: workspaces.map((w) => ({ ...w, used: w.teams.reduce((a, t) => a + t._count.members, 0) })),
    equipment: equipment.map((e) => {
      const active = e.allocations.filter((a) => !a.returnedAt);
      const out = active.reduce((a, x) => a + x.quantity, 0);
      return { ...e, active, returned: e.allocations.length - active.length, out, available: e.quantity - out };
    }),
    teams: teams.map((t) => ({ id: t.id, name: t.name, workspaceId: t.workspaceId, size: t._count.members })),
  };
}

/** Takımın kendi sayfasında gördüğü yer ve ekipman. Yetki çağıranda (takım üyeliği) denetlenir. */
export async function teamResources(teamId: string) {
  const t = await db.team.findUniqueOrThrow({ where: { id: teamId }, select: { workspace: { select: { name: true, equipment: { where: { returnedAt: null }, select: { id: true, quantity: true, equipment: { select: { name: true, serialNo: true } } } } } }, equipment: { where: { returnedAt: null }, select: { id: true, quantity: true, equipment: { select: { name: true, serialNo: true } } } } } });
  return { workspace: t.workspace?.name ?? null, own: t.equipment, shared: t.workspace?.equipment ?? [] };
}

async function tellTeam(eventId: string, teamId: string, title: string, body: string) {
  const members = await db.teamMember.findMany({ where: { teamId }, select: { userId: true } });
  await notify(members.map((m) => m.userId), { type: "team", title, body, link: `/panel/e/${eventId}/takim` });
}

/* ── Çalışma alanları ── */
export const workspaceSchema = z.object({ name: z.string({ message: "Ad girin." }).trim().min(1, "Ad girin.").max(60), capacity: z.coerce.number({ message: "Kişi sayısı girin." }).int("Tam sayı girin.").min(1, "En az 1 kişi.").max(500) });

const lockWorkspace = async (tx: Tx, eventId: string, id: string) => {
  await tx.$queryRaw`SELECT 1 FROM "Workspace" WHERE "id" = ${id} FOR UPDATE`;
  const w = await tx.workspace.findFirst({ where: { id, eventId } });
  if (!w) throw notFound("Çalışma alanı bulunamadı.");
  return { w, used: await tx.teamMember.count({ where: { team: { workspaceId: id } } }) };
};

export async function saveWorkspace(eventId: string, id: string | null, input: z.infer<typeof workspaceSchema>) {
  const me = await requireOrganizer(eventId);
  const row = await db.$transaction(async (tx) => {
    if (!id) return tx.workspace.create({ data: { ...input, eventId } });
    const { used } = await lockWorkspace(tx, eventId, id);
    if (input.capacity < used) throw rule(`Alanda şu an ${used} kişi var; kapasite bunun altına indirilemez.`);
    return tx.workspace.update({ where: { id }, data: input });
  }).catch((e) => { throw isUniqueViolation(e) ? conflict("Bu adda bir alan zaten var.") : e; });
  await audit({ actorId: me.id, eventId, action: id ? "workspace.update" : "workspace.create", entityType: "Workspace", entityId: row.id, after: input });
}

export async function deleteWorkspace(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const w = await db.workspace.findFirst({ where: { id, eventId }, include: { _count: { select: { teams: true, equipment: { where: { returnedAt: null } } } } } });
  if (!w) throw notFound("Çalışma alanı bulunamadı.");
  if (w._count.teams || w._count.equipment) throw rule("Alanda takım ya da ekipman var. Önce taşıyın ya da iade alın.");
  await db.workspace.delete({ where: { id } });
  await audit({ actorId: me.id, eventId, action: "workspace.delete", entityType: "Workspace", entityId: id, before: { name: w.name } });
}

export async function assignWorkspace(eventId: string, teamId: string, workspaceId: string | null) {
  const me = await requireOrganizer(eventId);
  const team = await db.team.findFirst({ where: { id: teamId, eventId }, include: { workspace: { select: { name: true } } } });
  if (!team) throw notFound("Takım bulunamadı.");
  if (team.workspaceId === workspaceId) return;
  const name = await db.$transaction(async (tx) => {
    if (!workspaceId) { await tx.team.update({ where: { id: teamId }, data: { workspaceId: null } }); return null; }
    const { w, used } = await lockWorkspace(tx, eventId, workspaceId);
    const size = await tx.teamMember.count({ where: { teamId } });
    if (used + size > w.capacity) throw rule(`“${w.name}” ${w.capacity} kişilik; şu an ${used} kişi var, ${size} kişilik takım sığmıyor.`);
    await tx.team.update({ where: { id: teamId }, data: { workspaceId } });
    return w.name;
  });
  await audit({ actorId: me.id, eventId, action: "workspace.assign", entityType: "Team", entityId: teamId, before: { workspace: team.workspace?.name ?? null }, after: { workspace: name } });
  if (name) await tellTeam(eventId, teamId, `Çalışma alanınız: ${name}`, team.workspace ? `${team.workspace.name} yerine artık burada çalışacaksınız.` : "Ekipmanlarınızı takım sayfasında görebilirsiniz.");
}

/** Yersiz takımları kapasiteye göre yerleştirir. Mevcut yerleşim değişmez. */
export async function autoPlace(eventId: string) {
  const { teams, workspaces } = await getResources(eventId);
  const plan = placeTeams(teams.filter((t) => !t.workspaceId), workspaces.map((w) => ({ id: w.id, free: w.capacity - w.used })));
  for (const p of plan.placed) await assignWorkspace(eventId, p.teamId, p.workspaceId);
  return { placed: plan.placed.length, left: plan.left.map((id) => teams.find((t) => t.id === id)!.name) };
}

/* ── Ekipman ── */
export const equipmentSchema = z
  .object({
    name: z.string({ message: "Ad girin." }).trim().min(2, "En az 2 karakter.").max(100),
    kind: z.enum(["COMPUTER", "PERIPHERAL", "AV", "NETWORK", "OTHER"]).default("COMPUTER"),
    serialNo: z.string().trim().max(80).optional(),
    quantity: z.coerce.number({ message: "Adet girin." }).int("Tam sayı girin.").min(1, "En az 1.").max(10000),
    notes: z.string().trim().max(300).optional(),
  })
  .refine((v) => !v.serialNo || v.quantity === 1, { path: ["quantity"], message: "Seri numaralı ekipman tek adet olur; her birini ayrı kaydedin." });

const lockEquipment = async (tx: Tx, eventId: string, id: string) => {
  await tx.$queryRaw`SELECT 1 FROM "Equipment" WHERE "id" = ${id} FOR UPDATE`;
  const e = await tx.equipment.findFirst({ where: { id, eventId } });
  if (!e) throw notFound("Ekipman bulunamadı.");
  const sum = await tx.equipmentAllocation.aggregate({ where: { equipmentId: id, returnedAt: null }, _sum: { quantity: true } });
  return { e, out: sum._sum.quantity ?? 0 };
};

export async function saveEquipment(eventId: string, id: string | null, input: z.infer<typeof equipmentSchema>) {
  const me = await requireOrganizer(eventId);
  const data = { name: input.name, kind: input.kind, serialNo: input.serialNo ?? null, quantity: input.quantity, notes: input.notes ?? null };
  const row = await db.$transaction(async (tx) => {
    if (!id) return tx.equipment.create({ data: { ...data, eventId } });
    const { out } = await lockEquipment(tx, eventId, id);
    if (input.quantity < out) throw rule(`${out} adet şu an tahsisli; adet bunun altına indirilemez.`);
    return tx.equipment.update({ where: { id }, data });
  }).catch((e) => { throw isUniqueViolation(e) ? conflict("Bu seri numarası envanterde zaten kayıtlı.") : e; });
  await audit({ actorId: me.id, eventId, action: id ? "equipment.update" : "equipment.create", entityType: "Equipment", entityId: row.id, after: data });
  return row;
}

export async function deleteEquipment(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const name = await db.$transaction(async (tx) => {
    const { e, out } = await lockEquipment(tx, eventId, id);
    if (out) throw rule(`${out} adet hâlâ tahsisli. Önce iade alın.`);
    await tx.equipment.delete({ where: { id } });
    return e.name;
  });
  await audit({ actorId: me.id, eventId, action: "equipment.delete", entityType: "Equipment", entityId: id, before: { name } });
}

export const allocationSchema = z.object({
  target: z.string({ message: "Takım ya da alan seçin." }).regex(/^[tw]:\w+$/, "Takım ya da alan seçin."),
  quantity: z.coerce.number({ message: "Adet girin." }).int("Tam sayı girin.").min(1, "En az 1.").default(1),
});

/** Takıma ya da çalışma alanına tahsis. Satır kilidi sayesinde aynı anda iki tahsis stoku aşamaz. */
export async function allocateEquipment(eventId: string, equipmentId: string, input: z.infer<typeof allocationSchema>) {
  const me = await requireOrganizer(eventId);
  const [kind, targetId] = input.target.split(":");
  const target = kind === "t" ? await db.team.findFirst({ where: { id: targetId, eventId }, select: { name: true } }) : await db.workspace.findFirst({ where: { id: targetId, eventId }, select: { name: true } });
  if (!target) throw notFound("Takım ya da alan bulunamadı.");
  const { row, name } = await db.$transaction(async (tx) => {
    const { e, out } = await lockEquipment(tx, eventId, equipmentId);
    const free = e.quantity - out;
    if (input.quantity > free) throw rule(free ? `Depoda ${free} adet var.` : "Depoda boşta adet kalmadı.");
    return { row: await tx.equipmentAllocation.create({ data: { equipmentId, quantity: input.quantity, ...(kind === "t" ? { teamId: targetId } : { workspaceId: targetId }) } }), name: e.name };
  });
  await audit({ actorId: me.id, eventId, action: "equipment.allocate", entityType: "Equipment", entityId: equipmentId, after: { to: target.name, quantity: input.quantity } });
  if (kind === "t") await tellTeam(eventId, targetId, "Takımınıza ekipman ayrıldı", `${input.quantity} × ${name}`);
  return row;
}

/** İade; kısmi iadede kalan adet tahsisli kalır, iade edilen kısım geçmişe ayrı satır olarak yazılır. */
export async function returnEquipment(eventId: string, allocationId: string, quantity?: number) {
  const me = await requireOrganizer(eventId);
  const found = await db.equipmentAllocation.findFirst({ where: { id: allocationId, equipment: { eventId } }, select: { equipmentId: true } });
  if (!found) throw notFound("Tahsis bulunamadı.");
  const done = await db.$transaction(async (tx) => {
    await lockEquipment(tx, eventId, found.equipmentId);
    const a = await tx.equipmentAllocation.findUnique({ where: { id: allocationId } });
    if (!a || a.returnedAt) throw rule("Bu tahsis zaten iade alınmış.");
    const q = quantity ?? a.quantity;
    if (!Number.isInteger(q) || q < 1 || q > a.quantity) throw rule(`İade adedi 1 ile ${a.quantity} arasında olmalı.`);
    if (q === a.quantity) await tx.equipmentAllocation.update({ where: { id: a.id }, data: { returnedAt: new Date() } });
    else {
      await tx.equipmentAllocation.update({ where: { id: a.id }, data: { quantity: a.quantity - q } });
      await tx.equipmentAllocation.create({ data: { equipmentId: a.equipmentId, teamId: a.teamId, workspaceId: a.workspaceId, quantity: q, allocatedAt: a.allocatedAt, returnedAt: new Date() } });
    }
    return q;
  });
  await audit({ actorId: me.id, eventId, action: "equipment.return", entityType: "Equipment", entityId: found.equipmentId, after: { allocationId, quantity: done } });
}
