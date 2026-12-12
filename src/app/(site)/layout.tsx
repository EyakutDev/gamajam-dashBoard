import { cookies } from "next/headers";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { ConsoleShell } from "@/components/console/console-shell";
import { getCurrentUser } from "@/modules/auth/session";

/** Genel sayfalar konsol kabuğunda gösterilir (masaüstünde varsayılan açık); yönetim paneli normal kalır. */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [jar, user] = await Promise.all([cookies(), getCurrentUser()]);
  return (
    <ConsoleShell initialOn={jar.get("gj_console")?.value !== "off"} loggedIn={!!user}>
      <div className="gj-site flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="icerik" className="flex-1">{children}</main>
        <SiteFooter />
      </div>
    </ConsoleShell>
  );
}
