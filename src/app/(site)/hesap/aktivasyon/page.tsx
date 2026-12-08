import { AuthCard } from "@/components/auth-card";
import { PasswordFields } from "@/components/password-fields";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { activateAction } from "@/modules/auth/actions";
import { peekToken } from "@/modules/auth/tokens";
import { db } from "@/lib/db";

export const metadata = { title: "Hesap etkinleştirme" };

export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const t = token ? await peekToken("ACCOUNT_ACTIVATION", token) : null;
  const user = t?.userId ? await db.user.findUnique({ where: { id: t.userId }, select: { firstName: true, email: true } }) : null;
  return (
    <AuthCard title="Hesabını etkinleştir" seed="activate">
      {!t || !user ? (
        <p role="alert" className="text-danger">Etkinleştirme bağlantısı geçersiz ya da süresi dolmuş. Organizatörden yeni bağlantı isteyebilirsin.</p>
      ) : (
        <>
          <p className="mb-4 text-ink-soft">Merhaba {user.firstName}! <strong>{user.email}</strong> hesabın için bir şifre belirle.</p>
          <ActionForm action={activateAction} className="flex flex-col gap-4">
            <input type="hidden" name="token" value={token} />
            <PasswordFields />
            <SubmitButton variant="accent">Hesabımı etkinleştir</SubmitButton>
          </ActionForm>
        </>
      )}
    </AuthCard>
  );
}
