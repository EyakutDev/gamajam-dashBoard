import { AuthCard } from "@/components/auth-card";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { verifyApplicationAction } from "@/modules/applications/actions";
import { peekToken } from "@/modules/auth/tokens";
import { db } from "@/lib/db";

export const metadata = { title: "Başvuru doğrulama", robots: { index: false } };

/**
 * Doğrulama GET ile değil, butonla (POST) yapılır: e-posta güvenlik tarayıcıları bağlantıyı açsa bile token harcanmaz.
 */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const t = token ? await peekToken("APPLICATION_VERIFY", token) : null;
  const app = t?.applicationId ? await db.application.findUnique({ where: { id: t.applicationId }, select: { firstName: true, event: { select: { name: true } } } }) : null;
  return (
    <AuthCard title="Başvurunu doğrula" seed="verify">
      {!app ? (
        <p role="alert" className="text-danger">Bağlantı geçersiz, kullanılmış ya da süresi dolmuş. Başvurunu daha önce doğruladıysan yönetim bağlantısı isteyebilirsin.</p>
      ) : (
        <>
          <p className="mb-5 text-ink-soft">Merhaba {app.firstName}! <strong>{app.event.name}</strong> başvurunu tamamlamak için aşağıdaki butona bas.</p>
          <ActionForm action={verifyApplicationAction}>
            <input type="hidden" name="token" value={token} />
            <SubmitButton variant="accent" size="lg">E-postamı doğrula ve başvuruyu gönder</SubmitButton>
          </ActionForm>
        </>
      )}
    </AuthCard>
  );
}
