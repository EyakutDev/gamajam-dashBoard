import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { loginAction } from "@/modules/auth/actions";
import { getCurrentUser } from "@/modules/auth/session";

export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; sifirlandi?: string }> }) {
  const sp = await searchParams;
  if (await getCurrentUser()) redirect("/panel");
  return (
    <AuthCard title="Giriş yap" seed="login" note={<>Başvuru sahibiysen hesabın kabul sonrası açılır. <Link className="underline" href="/etkinlikler">Etkinliklere göz at</Link></>}>
      {sp.sifirlandi && <p role="status" className="mb-4 rounded-lg border-2 border-pine bg-pine/10 px-3 py-2 text-sm text-pine">Şifren güncellendi, yeni şifrenle giriş yapabilirsin.</p>}
      <ActionForm action={loginAction} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={sp.next ?? ""} />
        <Field name="email" label="E-posta" required>
          <Input name="email" type="email" autoComplete="username" required inputMode="email" />
        </Field>
        <Field name="password" label="Şifre" required>
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <SubmitButton variant="accent" size="lg">Giriş yap</SubmitButton>
        <Link href="/sifremi-unuttum" className="text-center text-sm underline">Şifremi unuttum</Link>
      </ActionForm>
    </AuthCard>
  );
}
