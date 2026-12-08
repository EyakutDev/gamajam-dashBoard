import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { PasswordFields } from "@/components/password-fields";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { changePasswordAction } from "@/modules/auth/actions";
import { getCurrentUser } from "@/modules/auth/session";

export const metadata = { title: "Şifre değiştir" };

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ zorunlu?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/giris?next=/hesap/sifre");
  const forced = user.mustChangePassword;
  const { zorunlu } = await searchParams;
  return (
    <AuthCard title="Şifre değiştir" seed="pw">
      {(forced || zorunlu) && (
        <p className="mb-4 rounded-lg border-2 border-kraft bg-kraft/15 px-3 py-2 text-sm">
          Geçici şifreyle giriş yaptın. Devam etmeden önce kendi şifreni belirlemelisin; geçici şifre artık kullanılamaz.
        </p>
      )}
      <ActionForm action={changePasswordAction} className="flex flex-col gap-4" resetOnSuccess>
        {forced && <input type="hidden" name="zorunlu" value="1" />}
        <Field name="current" label={forced ? "Geçici şifre" : "Mevcut şifre"} required>
          <Input name="current" type="password" autoComplete="current-password" required />
        </Field>
        <PasswordFields name="next" />
        <SubmitButton variant="accent">Şifreyi güncelle</SubmitButton>
      </ActionForm>
    </AuthCard>
  );
}
