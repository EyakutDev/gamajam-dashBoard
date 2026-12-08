import { AuthCard } from "@/components/auth-card";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { requestResetAction } from "@/modules/auth/actions";

export const metadata = { title: "Şifremi unuttum" };

export default function ForgotPage() {
  return (
    <AuthCard title="Şifremi unuttum" seed="forgot">
      <p className="mb-4 text-sm text-ink-soft">Kayıtlı e-postanı yaz; 30 dakika geçerli, tek kullanımlık bir sıfırlama bağlantısı gönderelim.</p>
      <ActionForm action={requestResetAction} className="flex flex-col gap-4" resetOnSuccess>
        <Field name="email" label="E-posta" required>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton variant="accent">Bağlantı gönder</SubmitButton>
      </ActionForm>
    </AuthCard>
  );
}
