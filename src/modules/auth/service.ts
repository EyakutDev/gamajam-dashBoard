import "server-only";
import { GITHUB_HINT, parseGithubUrl } from "@/lib/github";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { hashPassword, passwordPolicy, verifyPassword } from "@/lib/password";
import { enforce, reset } from "@/lib/rate-limit";
import { AppError, rule, unauthenticated } from "@/lib/errors";
import { requestMeta } from "@/lib/request";
import { consumeToken, issueToken } from "./tokens";
import { createSession, destroyCurrentSession, requireUser, revokeAllSessions } from "./session";
import { queueAndSend } from "@/modules/notify/email";

export const passwordSchema = z
  .string()
  .max(200)
  .refine(passwordPolicy.test, passwordPolicy.message);

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Geçerli bir e-posta girin."),
  password: z.string().min(1, "Şifre gerekli.").max(200),
});

const GENERIC = "E-posta veya şifre hatalı.";

/** Giriş: IP ve hesap bazlı hız sınırlaması, sabit hata mesajı, geçici şifre tek kullanımlık. */
export async function login(input: z.infer<typeof loginSchema>) {
  const { ip } = await requestMeta();
  await enforce(`login:ip:${ip}`, 30, 15 * 60);
  await enforce(`login:acct:${input.email}`, 5, 15 * 60, "Bu hesap için çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.");

  const user = await db.user.findUnique({ where: { email: input.email } });
  const ok = await verifyPassword(user?.passwordHash, input.password);
  if (!user || !ok) {
    await audit({ action: "auth.login_failed", entityType: "User", entityId: user?.id, ip });
    throw new AppError("UNAUTHENTICATED", GENERIC);
  }
  if (!user.isActive) throw new AppError("FORBIDDEN", "Hesabınız pasif durumda. Organizatörle iletişime geçin.");

  if (user.mustChangePassword) {
    // Geçici şifre yalnızca bir kez giriş sağlar (kabul testi 05)
    const used = await db.authToken.findFirst({ where: { userId: user.id, purpose: "TEMP_PASSWORD" }, orderBy: { createdAt: "desc" } });
    if (used) {
      try {
        await consumeToken("TEMP_PASSWORD", input.password);
      } catch {
        throw new AppError("UNAUTHENTICATED", "Geçici şifre daha önce kullanılmış veya süresi dolmuş. Şifre sıfırlama isteyin.");
      }
    }
  }
  await reset(`login:acct:${input.email}`);
  await createSession(user.id);
  await audit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, ip });
  return { mustChangePassword: user.mustChangePassword };
}

export async function logout() {
  await destroyCurrentSession();
}

export const changePasswordSchema = z
  .object({ current: z.string().min(1, "Mevcut şifre gerekli."), next: passwordSchema, confirm: z.string() })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Şifreler eşleşmiyor." });

export async function changePassword(input: z.infer<typeof changePasswordSchema>) {
  const sessionUser = await requireUser({ allowPasswordChange: true });
  const user = await db.user.findUniqueOrThrow({ where: { id: sessionUser.id } });
  await enforce(`pwchange:${user.id}`, 10, 3600);
  if (!sessionUser.mustChangePassword && !(await verifyPassword(user.passwordHash, input.current))) {
    throw new AppError("VALIDATION", "Mevcut şifre hatalı.", { current: ["Mevcut şifre hatalı."] });
  }
  if (input.current === input.next) throw rule("Yeni şifre eskisiyle aynı olamaz.");
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(input.next), mustChangePassword: false },
  });
  await revokeAllSessions(user.id, true);
  await audit({ actorId: user.id, action: "auth.password_changed", entityType: "User", entityId: user.id });
}

export async function requestPasswordReset(emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  const { ip } = await requestMeta();
  await enforce(`reset:ip:${ip}`, 10, 3600);
  await enforce(`reset:acct:${email}`, 3, 3600);
  const user = await db.user.findUnique({ where: { email } });
  // Hesap var/yok bilgisini sızdırmamak için her durumda aynı yanıt
  if (!user || !user.isActive) return;
  const token = await issueToken("PASSWORD_RESET", 30, { userId: user.id });
  await queueAndSend({
    to: user.email,
    key: "auth.reset",
    vars: { firstName: user.firstName, link: `${env.APP_URL}/sifre-sifirla?token=${token}`, minutes: 30 },
    related: { type: "User", id: user.id },
  });
}

export async function resetPassword(token: string, password: string) {
  const t = await db.$transaction(async (tx) => {
    const t = await consumeToken("PASSWORD_RESET", token, tx);
    await tx.user.update({
      where: { id: t.userId! },
      data: { passwordHash: await hashPassword(password), mustChangePassword: false },
    });
    return t;
  });
  await revokeAllSessions(t.userId!);
  await audit({ actorId: t.userId, action: "auth.password_reset", entityType: "User", entityId: t.userId });
}

/** Kabul/davet sonrası süreli aktivasyon bağlantısıyla şifre belirleme. */
export async function activateAccount(token: string, password: string) {
  const t = await db.$transaction(async (tx) => {
    const t = await consumeToken("ACCOUNT_ACTIVATION", token, tx);
    await tx.user.update({
      where: { id: t.userId! },
      data: { passwordHash: await hashPassword(password), mustChangePassword: false, emailVerifiedAt: new Date(), isActive: true },
    });
    // Aynı kullanıcıya verilmiş geçici şifre varsa geçersiz kıl
    await tx.authToken.updateMany({ where: { userId: t.userId!, purpose: "TEMP_PASSWORD", usedAt: null }, data: { usedAt: new Date() } });
    return t;
  });
  await createSession(t.userId!);
  await audit({ actorId: t.userId, action: "auth.activated", entityType: "User", entityId: t.userId });
}

export const profileSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(2).max(60),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{10,20}$/, "Geçerli bir telefon girin.").optional(),
  githubUsername: z
    .string().trim().max(300).optional()
    .transform((v, c) => {
      if (!v) return undefined;
      const name = parseGithubUrl(v);
      if (!name) c.addIssue({ code: "custom", message: `Profilinin bağlantısını yaz: ${GITHUB_HINT}` });
      return name ?? undefined;
    }),
  bio: z.string().trim().max(500).optional(),
});

export async function updateProfile(input: z.infer<typeof profileSchema>) {
  const user = await requireUser();
  if (!user) throw unauthenticated();
  await db.user.update({ where: { id: user.id }, data: input });
}
