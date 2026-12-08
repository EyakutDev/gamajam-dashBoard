import type { TokenPurpose } from "@prisma/client";
import { db, type Tx } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { rule } from "@/lib/errors";

/** Süreli, tek kullanımlık token üretir. Aynı amaçlı önceki kullanılmamış tokenlar geçersiz kılınır. */
export async function issueToken(
  purpose: TokenPurpose,
  ttlMinutes: number,
  owner: { userId?: string; applicationId?: string },
  tx: Tx = db,
) {
  const token = randomToken(32);
  await tx.authToken.updateMany({
    where: { purpose, usedAt: null, ...owner },
    data: { usedAt: new Date() },
  });
  await tx.authToken.create({
    data: { tokenHash: sha256(token), purpose, expiresAt: new Date(Date.now() + ttlMinutes * 60000), ...owner },
  });
  return token;
}

/**
 * Tokenı atomik olarak tüketir: koşullu UPDATE yalnızca bir kez başarılı olur,
 * eşzamanlı iki istekte ikincisi reddedilir (kabul testi 05).
 */
export async function consumeToken(purpose: TokenPurpose, token: string, tx: Tx = db) {
  const hash = sha256(token);
  const res = await tx.authToken.updateMany({
    where: { tokenHash: hash, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (res.count !== 1) throw rule("Bağlantı geçersiz, süresi dolmuş ya da daha önce kullanılmış.");
  return tx.authToken.findUniqueOrThrow({ where: { tokenHash: hash } });
}

/** Tüketmeden doğrular (form göstermek için). */
export async function peekToken(purpose: TokenPurpose, token: string) {
  const t = await db.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt < new Date()) return null;
  return t;
}
