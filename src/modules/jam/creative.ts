import "server-only";
import { z } from "zod";
import type { CreativeKind } from "@prisma/client";
import { db } from "@/lib/db";
import { invalid, rule } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { readSettings } from "@/modules/events/settings";

/**
 * Yaratıcı girdiler (PDF madde 9): tür ve adetler etkinlik ayarlarından gelir.
 * Görünürlük: takımlar kurulana kadar herkes yalnızca kendi girdisini görür; sonra yalnızca kendi takımınınkini.
 * Organizatör eksik takibi için hepsini görür.
 */
export const KIND_LABEL: Record<CreativeKind, string> = { CONCEPT: "Kavram", COLOR: "Renk", SENTENCE: "Cümle" };

async function config(eventId: string) {
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  const c = readSettings(ev.settings).creative;
  const fields = c.fields.filter((f) => f.count > 0);
  return { fields, deadline: c.deadline ? new Date(c.deadline) : null, required: fields.reduce((a, f) => a + f.count, 0) };
}

const HEX = /^#[0-9a-f]{6}$/i;

export function valueSchema(kind: CreativeKind) {
  if (kind === "COLOR") return z.string().trim().regex(HEX, "Renk #RRGGBB biçiminde olmalı.").transform((s) => s.toLowerCase());
  if (kind === "SENTENCE") return z.string().trim().min(5, "Cümle en az 5 karakter.").max(200, "En fazla 200 karakter.");
  return z.string().trim().min(2, "En az 2 karakter.").max(40, "En fazla 40 karakter.");
}

export async function myCreative(eventId: string) {
  const user = await requireEventRole(eventId, ["PARTICIPANT"]);
  const [cfg, rows] = await Promise.all([config(eventId), db.creativeInput.findMany({ where: { eventId, userId: user.id } })]);
  const open = !cfg.deadline || cfg.deadline > new Date();
  return { ...cfg, open, values: Object.fromEntries(rows.map((r) => [`${r.kind}.${r.slot}`, r.value])) as Record<string, string>, filled: rows.length };
}

/** Form gövdesi: "CONCEPT.0", "COLOR.1" … anahtarları. Boş bırakılan alan silinir (taslak gibi kaydedilebilir). */
export async function saveCreative(eventId: string, form: Record<string, unknown>) {
  const user = await requireEventRole(eventId, ["PARTICIPANT"]);
  const cfg = await config(eventId);
  if (cfg.deadline && cfg.deadline <= new Date()) throw rule("Yaratıcı girdi son tarihi geçti; artık değiştirilemez.");
  const errors: Record<string, string[]> = {};
  const ops: { kind: CreativeKind; slot: number; value: string | null }[] = [];
  for (const f of cfg.fields) {
    for (let slot = 0; slot < f.count; slot++) {
      const key = `${f.kind}.${slot}`;
      const raw = form[key];
      if (raw === undefined || raw === null || String(raw).trim() === "") { ops.push({ kind: f.kind, slot, value: null }); continue; }
      const r = valueSchema(f.kind).safeParse(raw);
      if (!r.success) errors[key] = [r.error.issues[0].message];
      else ops.push({ kind: f.kind, slot, value: r.data });
    }
  }
  if (Object.keys(errors).length) {
    throw invalid("Bazı alanlar hatalı.", errors);
  }
  // Aynı kişinin aynı kavramı iki kez girmesi anlamsız
  const concepts = ops.filter((o) => o.kind === "CONCEPT" && o.value).map((o) => o.value!.toLocaleLowerCase("tr-TR"));
  if (new Set(concepts).size !== concepts.length) throw rule("Aynı kavramı iki kez yazmayın.");
  await db.$transaction(
    ops.map((o) =>
      o.value === null
        ? db.creativeInput.deleteMany({ where: { eventId, userId: user.id, kind: o.kind, slot: o.slot } })
        : db.creativeInput.upsert({
            where: { eventId_userId_kind_slot: { eventId, userId: user.id, kind: o.kind, slot: o.slot } },
            create: { eventId, userId: user.id, kind: o.kind, slot: o.slot, value: o.value },
            update: { value: o.value },
          }),
    ),
  );
  const filled = ops.filter((o) => o.value).length;
  await audit({ actorId: user.id, eventId, action: "creative.save", entityType: "CreativeInput", entityId: `${eventId}:${user.id}`, after: { filled } });
  return { filled, required: cfg.required };
}

/** Takım arkadaşlarının girdileri; yalnızca aynı takımdakiler, takım kurulduktan sonra. */
export async function teamCreative(teamId: string) {
  const members = await db.teamMember.findMany({ where: { teamId }, select: { userId: true, eventId: true, user: { select: { firstName: true, lastName: true } } } });
  if (!members.length) return [];
  const rows = await db.creativeInput.findMany({ where: { eventId: members[0].eventId, userId: { in: members.map((m) => m.userId) } }, orderBy: [{ kind: "asc" }, { slot: "asc" }] });
  return members.map((m) => ({ name: `${m.user.firstName} ${m.user.lastName}`, inputs: rows.filter((r) => r.userId === m.userId) }));
}

/** Organizatör: katılımcı bazında doluluk ve eksikler. */
export async function creativeCompletion(eventId: string) {
  await requireOrganizer(eventId);
  const [cfg, people, rows] = await Promise.all([
    config(eventId),
    db.eventRoleAssignment.findMany({ where: { eventId, role: "PARTICIPANT", revokedAt: null }, select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } }),
    db.creativeInput.groupBy({ by: ["userId"], where: { eventId }, _count: true }),
  ]);
  const count = new Map(rows.map((r) => [r.userId, r._count]));
  const list = people.map((p) => ({ ...p.user, filled: count.get(p.user.id) ?? 0 }));
  return { ...cfg, list, complete: list.filter((p) => p.filled >= cfg.required).length };
}
