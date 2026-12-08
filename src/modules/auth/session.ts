import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { forbidden, unauthenticated } from "@/lib/errors";
import { requestMeta } from "@/lib/request";

export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-gj_session" : "gj_session";
const SESSION_DAYS = 7;
const SLIDE_AFTER_MS = 60 * 60 * 1000;

export async function createSession(userId: string) {
  const token = randomToken(32);
  const { ip, userAgent } = await requestMeta();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.session.create({ data: { id: sha256(token), userId, expiresAt, ip, userAgent } });
  await db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSession>>>["user"];

/** İstek başına bir kez çalışır (React cache). Süresi dolmuş/iptal edilmiş/pasif hesaplar reddedilir. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: sha256(token) },
    include: {
      user: {
        select: {
          id: true, email: true, firstName: true, lastName: true, systemRole: true,
          isActive: true, mustChangePassword: true, githubUsername: true, avatarFileId: true,
        },
      },
    },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.isActive) return null;
  if (Date.now() - session.lastSeenAt.getTime() > SLIDE_AFTER_MS) {
    await db.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5) },
    });
  }
  return session;
});

export async function getCurrentUser() {
  return (await getSession())?.user ?? null;
}

export async function requireUser(opts: { allowPasswordChange?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) throw unauthenticated();
  if (user.mustChangePassword && !opts.allowPasswordChange) throw forbidden("Önce şifrenizi değiştirmelisiniz.");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.systemRole !== "ADMIN") throw forbidden();
  return user;
}

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.updateMany({ where: { id: sha256(token) }, data: { revokedAt: new Date() } });
  jar.delete(SESSION_COOKIE);
}

/** Şifre değişimi / hesap pasifleştirme sonrası tüm oturumları iptal eder. */
export async function revokeAllSessions(userId: string, exceptCurrent = false) {
  let keep: string | undefined;
  if (exceptCurrent) {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    keep = token ? sha256(token) : undefined;
  }
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(keep ? { NOT: { id: keep } } : {}) },
    data: { revokedAt: new Date() },
  });
}
