"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as auth from "./service";
import { z } from "zod";

export async function loginAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const next = String(fd.get("next") ?? "");
  const res = await runAction(() => auth.login(parse(auth.loginSchema, formToObject(fd))));
  if (!res.ok) return res;
  // "//evil" ve "/\evil" tarayıcılarca başka siteye gider: açık yönlendirmeyi engelle
  const safeNext = /^\/(?![/\\])[^\s]*$/.test(next) ? next : "/panel";
  redirect(res.data?.mustChangePassword ? "/hesap/sifre?zorunlu=1" : safeNext);
}

export async function logoutAction() {
  await auth.logout();
  redirect("/");
}

export async function changePasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await runAction(
    () => auth.changePassword(parse(auth.changePasswordSchema, formToObject(fd))),
    "Şifreniz güncellendi. Diğer cihazlardaki oturumlar kapatıldı.",
  );
  if (res.ok && fd.get("zorunlu")) redirect("/panel");
  return res;
}

export async function requestResetAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { email } = parse(z.object({ email: z.string().email("Geçerli bir e-posta girin.") }), formToObject(fd));
    await auth.requestPasswordReset(email);
  }, "Bu e-posta kayıtlıysa sıfırlama bağlantısı gönderildi.");
}

const tokenPw = z
  .object({ token: z.string().min(20), password: auth.passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Şifreler eşleşmiyor." });

export async function resetPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await runAction(async () => {
    const v = parse(tokenPw, formToObject(fd));
    await auth.resetPassword(v.token, v.password);
  });
  if (res.ok) redirect("/giris?sifirlandi=1");
  return res;
}

export async function activateAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await runAction(async () => {
    const v = parse(tokenPw, formToObject(fd));
    await auth.activateAccount(v.token, v.password);
  });
  if (res.ok) redirect("/panel?hosgeldin=1");
  return res;
}

export async function updateProfileAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await runAction(() => auth.updateProfile(parse(auth.profileSchema, formToObject(fd))), "Profil güncellendi.");
  revalidatePath("/hesap");
  return res;
}
