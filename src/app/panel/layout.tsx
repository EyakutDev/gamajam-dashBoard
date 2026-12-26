import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/session";
import { logoutAction } from "@/modules/auth/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette } from "@/components/command-palette";
import { NotificationBell } from "@/components/notification-bell";
import { buttonClass } from "@/components/ui/button";
import { Logo } from "@/components/site-header";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/giris?next=/panel");
  if (user.mustChangePassword) redirect("/hesap/sifre?zorunlu=1");
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b-2 border-ink bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Logo />
          <div className="flex items-center gap-2">
            <Link href="/panel" className="hidden text-sm font-semibold sm:inline">Etkinliklerim</Link>
            <Link href="/hesap" className="hidden text-sm font-semibold sm:inline">{user.firstName} {user.lastName}</Link>
            <CommandPalette />
            <ThemeToggle />
            <NotificationBell userId={user.id} />
            <form action={logoutAction}>
              <button type="submit" className={buttonClass("ghost", "md")}>Çıkış</button>
            </form>
          </div>
        </div>
      </header>
      <div id="icerik" className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
