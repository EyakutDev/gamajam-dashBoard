import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { CheckIn } from "@/components/check-in";
import { checkInAction } from "@/modules/camp/actions";
import { getCurrentUser } from "@/modules/auth/session";

export const metadata = { title: "Yoklama", robots: { index: false } };

/**
 * QR okutunca açılan sayfa. Yoklama GET ile değil butonla (POST) alınır; bağlantı önizleyicileri kayıt oluşturamaz.
 * Giriş yapılmamışsa girişten sonra buraya dönülür; kod o arada süresini doldurduysa ekrandaki yenisi okutulur.
 */
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const { k } = await searchParams;
  const token = typeof k === "string" && /^[a-z0-9]{6,40}\.[0-9a-z]{1,12}\.[A-Za-z0-9_-]{22}$/.test(k) ? k : null;
  const user = await getCurrentUser();
  if (!user && token) redirect(`/giris?next=${encodeURIComponent(`/yoklama?k=${token}`)}`);
  return (
    <AuthCard title="Eğitim yoklaması" seed="checkin">
      {!token ? (
        <p role="alert" className="text-danger">Geçersiz yoklama bağlantısı. Eğitimdeki ekranda gösterilen QR kodu telefonunun kamerasıyla okut.</p>
      ) : (
        <>
          <p className="mb-5 text-ink-soft">Merhaba {user!.firstName}! Eğitimde olduğunu onaylamak için butona bas. Kod yaklaşık bir dakika geçerlidir.</p>
          <CheckIn token={token} action={checkInAction} />
        </>
      )}
    </AuthCard>
  );
}
