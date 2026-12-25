import "server-only";
import { db, type Tx } from "@/lib/db";
import { audit } from "@/lib/audit";

export const awardKeyOf = (categoryId: string, place: number) => `${categoryId}:${place}`;

/** Sonuçlar değişince artık karşılığı olmayan ödül belgelerini iptal eder (sistem iptali; yenisi düzenlenebilir). */
export async function revokeStaleAwards(eventId: string, tx: Tx = db) {
  const [certs, awards] = await Promise.all([
    tx.certificate.findMany({ where: { eventId, kind: "AWARD", revokedAt: null }, select: { id: true, number: true, userId: true, awardKey: true } }),
    tx.award.findMany({ where: { category: { eventId } }, select: { categoryId: true, place: true, game: { select: { team: { select: { members: { select: { userId: true } } } } } } } }),
  ]);
  const valid = new Set(awards.flatMap((a) => a.game.team.members.map((m) => `${m.userId}|${awardKeyOf(a.categoryId, a.place)}`)));
  const stale = certs.filter((c) => !valid.has(`${c.userId}|${c.awardKey}`));
  if (!stale.length) return 0;
  await tx.certificate.updateMany({ where: { id: { in: stale.map((c) => c.id) } }, data: { revokedAt: new Date(), activeKey: null, revokeReason: "Yarışma sonuçları güncellendi." } });
  await audit({ eventId, action: "certificate.revoke_stale", entityType: "Event", entityId: eventId, after: { numbers: stale.map((c) => c.number) } }, tx);
  return stale.length;
}
