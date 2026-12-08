import "server-only";
import type { EmailStatus, MessageChannel } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { requireOrganizer } from "@/modules/authz/policy";
import { DEFAULT_TEMPLATES } from "./templates";
import { sendEmail } from "./email";

export async function listTemplates(eventId: string) {
  await requireOrganizer(eventId);
  const overrides = await db.messageTemplate.findMany({ where: { eventId } });
  return (Object.keys(DEFAULT_TEMPLATES) as MessageChannel[]).flatMap((channel) =>
    Object.entries(DEFAULT_TEMPLATES[channel]).map(([key, def]) => {
      const o = overrides.find((x) => x.channel === channel && x.key === key);
      return { channel, key, description: def.description, vars: def.vars, subject: o?.subject ?? def.subject ?? "", body: o?.body ?? def.body, customized: !!o, updatedAt: o?.updatedAt ?? null };
    }),
  );
}

export const templateSchema = z.object({
  channel: z.enum(["EMAIL", "TEAMS"]),
  key: z.string().min(1).max(80),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(5, "Gövde boş olamaz.").max(8000),
});

/** Şablonu kaydeder; tanımsız {{değişken}} kullanımı reddedilir (yazım hatası alıcıya boş gitmesin). */
export async function saveTemplate(eventId: string, input: z.infer<typeof templateSchema>) {
  const me = await requireOrganizer(eventId);
  const def = DEFAULT_TEMPLATES[input.channel][input.key];
  if (!def) throw notFound("Şablon bulunamadı.");
  const used = [...`${input.subject ?? ""} ${input.body}`.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);
  const unknown = [...new Set(used.filter((v) => !def.vars.includes(v)))];
  if (unknown.length) throw rule(`Bilinmeyen değişken: ${unknown.map((u) => `{{${u}}}`).join(", ")}. Kullanılabilenler: ${def.vars.map((v) => `{{${v}}}`).join(", ")}`);
  if (input.channel === "EMAIL" && !input.subject) throw rule("E-posta şablonunun konusu olmalı.");
  await db.messageTemplate.upsert({
    where: { eventId_channel_key: { eventId, channel: input.channel, key: input.key } },
    create: { eventId, channel: input.channel, key: input.key, subject: input.subject, body: input.body },
    update: { subject: input.subject, body: input.body },
  });
  await audit({ actorId: me.id, eventId, action: "template.save", entityType: "MessageTemplate", entityId: `${input.channel}/${input.key}` });
}

export async function resetTemplate(eventId: string, channel: MessageChannel, key: string) {
  const me = await requireOrganizer(eventId);
  await db.messageTemplate.deleteMany({ where: { eventId, channel, key } });
  await audit({ actorId: me.id, eventId, action: "template.reset", entityType: "MessageTemplate", entityId: `${channel}/${key}` });
}

export async function listEmails(eventId: string, status: EmailStatus | undefined, page: number, pageSize = 30) {
  await requireOrganizer(eventId);
  const where = { eventId, ...(status && { status }) };
  const [items, total, counts] = await Promise.all([
    db.emailMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, to: true, subject: true, templateKey: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true, nextAttemptAt: true } }),
    db.emailMessage.count({ where }),
    db.emailMessage.groupBy({ by: ["status"], where: { eventId }, _count: true }),
  ]);
  return { items, total, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<EmailStatus, number>> };
}

export async function retryEmail(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  const m = await db.emailMessage.findFirst({ where: { id, eventId } });
  if (!m) throw notFound();
  if (m.status === "SENT") throw rule("Bu e-posta zaten gönderildi.");
  await db.emailMessage.update({ where: { id }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() } });
  const ok = await sendEmail(id);
  await audit({ actorId: me.id, eventId, action: "email.retry", entityType: "EmailMessage", entityId: id, after: { ok } });
  return ok;
}

export async function retryAllFailed(eventId: string) {
  const me = await requireOrganizer(eventId);
  const r = await db.emailMessage.updateMany({ where: { eventId, status: "FAILED" }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() } });
  await audit({ actorId: me.id, eventId, action: "email.retry_all", entityType: "Event", entityId: eventId, after: { count: r.count } });
  return r.count;
}
