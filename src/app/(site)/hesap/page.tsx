import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { GITHUB_HINT, githubUrl } from "@/lib/github";
import { formatDate } from "@/lib/utils";
import { getCurrentUser } from "@/modules/auth/session";
import { updateProfileAction } from "@/modules/auth/actions";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { InstallCard } from "@/components/pwa";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Hesabım" };

export default async function AccountPage() {
  const s = await getCurrentUser();
  if (!s) redirect("/giris?next=/hesap");
  const u = await db.user.findUniqueOrThrow({ where: { id: s.id } });
  const sessions = await db.session.findMany({ where: { userId: u.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <PageHeader eyebrow="Profil" title="Hesabım" actions={<Link className={buttonClass("outline")} href="/hesap/sifre">Şifre değiştir</Link>} />
      <Card className="mb-6">
        <CardTitle>Profil bilgileri</CardTitle>
        <ActionForm action={updateProfileAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field name="firstName" label="Ad" required><Input name="firstName" defaultValue={u.firstName} /></Field>
          <Field name="lastName" label="Soyad" required><Input name="lastName" defaultValue={u.lastName} /></Field>
          <Field name="phone" label="Telefon"><Input name="phone" defaultValue={u.phone ?? ""} /></Field>
          <Field name="githubUsername" label="GitHub profil bağlantısı"><Input name="githubUsername" type="url" inputMode="url" defaultValue={githubUrl(u.githubUsername)} placeholder={GITHUB_HINT} /></Field>
          <Field name="bio" label="Kısa tanıtım" className="sm:col-span-2"><Textarea name="bio" defaultValue={u.bio ?? ""} rows={3} /></Field>
          <p className="text-sm text-ink-soft sm:col-span-2">E-posta: <strong>{u.email}</strong> (değiştirmek için organizatörle iletişime geçin)</p>
          <SubmitButton className="self-start">Kaydet</SubmitButton>
        </ActionForm>
      </Card>
      <InstallCard />
      <Card>
        <CardTitle>Açık oturumlar</CardTitle>
        <p className="mt-1 text-sm text-ink-soft">Şifre değiştirdiğinde diğer tüm oturumlar otomatik kapatılır.</p>
        <ul className="mt-3 flex flex-col gap-2 text-sm">
          {sessions.map((x) => (
            <li key={x.id} className="rounded-lg border border-line-strong p-2">
              {x.userAgent?.slice(0, 80) ?? "Bilinmeyen cihaz"} · son etkinlik {formatDate(x.lastSeenAt, true)}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
