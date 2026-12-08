import { AuthCard } from "@/components/auth-card";
import { PasswordFields } from "@/components/password-fields";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { resetPasswordAction } from "@/modules/auth/actions";
import { peekToken } from "@/modules/auth/tokens";

export const metadata = { title: "Şifre sıfırla" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = token ? await peekToken("PASSWORD_RESET", token) : null;
  return (
    <AuthCard title="Yeni şifre belirle" seed="reset">
      {!valid ? (
        <p role="alert" className="text-danger">Bu bağlantı geçersiz, süresi dolmuş ya da daha önce kullanılmış. Yeniden sıfırlama isteyebilirsin.</p>
      ) : (
        <ActionForm action={resetPasswordAction} className="flex flex-col gap-4">
          <input type="hidden" name="token" value={token} />
          <PasswordFields />
          <SubmitButton variant="accent">Şifremi güncelle</SubmitButton>
        </ActionForm>
      )}
    </AuthCard>
  );
}
