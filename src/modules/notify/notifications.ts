import { db, type Tx } from "@/lib/db";

export type NotifyInput = { type: string; title: string; body: string; link?: string; dedupeKey?: string };

/** Uygulama içi bildirim. dedupeKey verilirse aynı hatırlatma iki kez oluşmaz. */
export async function notify(userIds: string[], n: NotifyInput, tx: Tx = db) {
  if (userIds.length === 0) return;
  await tx.notification.createMany({
    data: [...new Set(userIds)].map((userId) => ({ userId, ...n })),
    skipDuplicates: true,
  });
}
