import { db } from "./db";
import { AppError } from "./errors";

/**
 * Postgres tabanlı sabit pencereli sayaç. Serverless örnekler arasında paylaşılır.
 * Tek bir atomik UPSERT ile yarış durumu oluşmaz.
 */
export async function hit(key: string, limit: number, windowSec: number) {
  const rows = await db.$queryRaw<{ count: number; reset_at: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" < now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" < now()
                   THEN now() + make_interval(secs => ${windowSec}) ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count" AS count, "resetAt" AS reset_at`;
  const { count, reset_at } = rows[0];
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt: reset_at };
}

export async function enforce(key: string, limit: number, windowSec: number, message?: string) {
  const r = await hit(key, limit, windowSec);
  if (!r.allowed) {
    const mins = Math.max(1, Math.ceil((r.resetAt.getTime() - Date.now()) / 60000));
    throw new AppError("RATE_LIMITED", message ?? `Çok fazla deneme. ${mins} dakika sonra tekrar deneyin.`);
  }
  return r;
}

export async function reset(key: string) {
  await db.rateLimitBucket.deleteMany({ where: { key } });
}
