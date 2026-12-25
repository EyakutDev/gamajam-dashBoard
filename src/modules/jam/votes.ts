import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hmac } from "@/lib/crypto";
import { isUniqueViolation, notFound, rule, unauthenticated } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { getCurrentUser } from "@/modules/auth/session";
import { readSettings } from "@/modules/events/settings";
import { votingOpen } from "./logic";

/**
 * Halkın favorisi (PDF madde 13).
 * - Giriş yapmış ve e-postası doğrulanmış kullanıcı başına etkinlikte TEK oy: (eventId, userId) benzersiz kısıtı.
 *   Eşzamanlı iki istekte biri kısıta takılır, sayı tutarlı kalır (kabul testi 24).
 * - Kendi takımının oyununa oy verilemez; oylama penceresi ayarlardan gelir.
 * - Kötüye kullanıma karşı kullanıcı ve IP bazlı hız sınırı; IP açık metin saklanmaz (HMAC).
 */

export async function voteState(eventId: string) {
  const [event, user] = await Promise.all([db.event.findUnique({ where: { id: eventId }, select: { settings: true } }), getCurrentUser()]);
  if (!event) throw notFound();
  const v = readSettings(event.settings).voting;
  const mine = user ? await db.publicVote.findUnique({ where: { eventId_userId: { eventId, userId: user.id } }, select: { gameId: true, game: { select: { title: true } } } }) : null;
  return { open: votingOpen(Date.now(), v), startsAt: v.startsAt, endsAt: v.endsAt, enabled: v.enabled, mine, loggedIn: !!user };
}

export async function castVote(gameId: string) {
  const user = await getCurrentUser();
  if (!user) throw unauthenticated("Oy vermek için giriş yapın.");
  const { ip } = await requestMeta();
  const ipHash = hmac(`vote:${ip}`);
  await enforce(`vote:u:${user.id}`, 5, 60, "Çok hızlı deneme; biraz bekleyin.");
  await enforce(`vote:ip:${ipHash}`, 40, 3600, "Bu ağdan çok fazla oy denemesi yapıldı.");

  const game = await db.game.findUnique({
    where: { id: gameId },
    select: { id: true, eventId: true, title: true, isPublished: true, finalSubmissionId: true, team: { select: { members: { select: { userId: true } } } }, event: { select: { settings: true } } },
  });
  if (!game || !game.isPublished) throw notFound("Oyun bulunamadı.");
  if (!game.finalSubmissionId) throw rule("Bu oyun oylamaya katılmıyor.");
  if (!votingOpen(Date.now(), readSettings(game.event.settings).voting)) throw rule("Oylama şu anda kapalı.");
  const account = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailVerifiedAt: true } });
  if (!account.emailVerifiedAt) throw rule("Oy vermek için e-posta adresinizi doğrulayın.");
  if (game.team.members.some((m) => m.userId === user.id)) throw rule("Kendi takımınızın oyununa oy veremezsiniz.");

  try {
    await db.publicVote.create({ data: { eventId: game.eventId, gameId: game.id, userId: user.id, ipHash } });
  } catch (e) {
    if (isUniqueViolation(e)) throw rule("Bu etkinlikte oyunuzu zaten kullandınız. Her hesap bir oy verebilir.");
    throw e;
  }
  // Oy gizlidir: hangi oyuna verildiği denetim kaydına yazılmaz
  await audit({ actorId: user.id, eventId: game.eventId, action: "vote.cast", entityType: "Event", entityId: game.eventId });
  return { title: game.title };
}

/** Organizatör istatistiği: oy sayıları ve aynı IP'den yoğun oy kümeleri (şüpheli örüntü takibi). */
export async function voteStats(eventId: string) {
  const [byGame, byIp] = await Promise.all([
    db.publicVote.groupBy({ by: ["gameId"], where: { eventId }, _count: { _all: true }, orderBy: { _count: { gameId: "desc" } } }),
    db.publicVote.groupBy({ by: ["ipHash"], where: { eventId, ipHash: { not: null } }, _count: { _all: true }, having: { ipHash: { _count: { gt: 5 } } } }),
  ]);
  const games = await db.game.findMany({ where: { id: { in: byGame.map((g) => g.gameId) } }, select: { id: true, title: true } });
  const titles = new Map(games.map((g) => [g.id, g.title]));
  return {
    byGame: byGame.map((g) => ({ gameId: g.gameId, title: titles.get(g.gameId) ?? "?", votes: g._count._all })),
    suspiciousClusters: byIp.map((x) => x._count._all),
  };
}
