import type { Prisma } from "@prisma/client";
import { db, type Tx } from "./db";

export type AuditInput = {
  actorId?: string | null;
  eventId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ip?: string | null;
};

/** Kişisel/gizli alanlar denetim kaydına yazılmaz. */
const REDACT = new Set(["passwordHash", "tokenHash", "password", "token", "gpa", "phone", "transcriptFileId", "teamsWebhookUrl", "ipHash"]);

function scrub(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(
    JSON.stringify(v, (k, val) => (REDACT.has(k) ? "[gizli]" : typeof val === "bigint" ? val.toString() : val)),
  );
}

export async function audit(input: AuditInput, tx: Tx = db) {
  await tx.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      eventId: input.eventId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      before: scrub(input.before),
      after: scrub(input.after),
      reason: input.reason ?? null,
      ip: input.ip ?? null,
    },
  });
}
