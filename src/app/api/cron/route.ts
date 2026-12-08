import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { processEmailQueue } from "@/modules/notify/email";
import { processInvites } from "@/modules/applications/selection";
import { cronJobs } from "@/modules/cron/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Zamanlanmış işler: GitHub Actions 5 dakikada bir çağırır (Vercel Hobby cron günde bir kez çalıştığı için).
 * İşler idempotenttir; aynı anda iki çağrı gelse bile tekrar gönderim olmaz (koşullu güncelleme + dedupe anahtarı).
 */
async function run(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${env.CRON_SECRET}`)) return NextResponse.json({ error: "Yetkisiz" }, { status: 401 });
  const out: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      out[name] = await fn();
    } catch (e) {
      console.error(`[cron] ${name}`, e);
      out[name] = "error";
    }
  };
  await step("invites", processInvites);
  for (const [name, fn] of Object.entries(cronJobs)) await step(name, fn);
  await step("emails", () => processEmailQueue(50));
  await step("cleanup", async () => {
    const now = new Date();
    const [s, t, r] = await Promise.all([
      db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
      db.authToken.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * 864e5) } } }),
      db.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }),
    ]);
    return { sessions: s.count, tokens: t.count, buckets: r.count };
  });
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...out });
}

export const GET = run;
export const POST = run;
