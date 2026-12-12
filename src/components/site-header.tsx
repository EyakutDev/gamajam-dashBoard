import Link from "next/link";
import { getCurrentUser } from "@/modules/auth/session";
import { logoutAction } from "@/modules/auth/actions";
import { ThemeToggle } from "./theme-toggle";
import { buttonClass } from "./ui/button";
import { NotificationBell } from "./notification-bell";
import { ConsoleToggle } from "./console/console-shell";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 no-underline">
      <span className="flex size-10 items-center justify-center rounded-lg border-2 border-ink bg-highlight font-mono text-sm font-bold text-[#22211f]">GJ</span>
      <span className="font-heading text-xl font-extrabold">BAÜN Game Jam</span>
    </Link>
  );
}

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-b-2 border-ink bg-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3">
        <Logo />
        <nav aria-label="Ana menü" className="flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-medium">
          <Link href="/etkinlikler" className="hover:text-accent">Etkinlikler</Link>
          <Link href="/oyunlar" className="hover:text-accent">Oyunlar</Link>
          <Link href="/arsiv" className="hover:text-accent">Arşiv</Link>
          <Link href="/sertifika-dogrula" className="hover:text-accent">Belge doğrula</Link>
        </nav>
        <div className="flex items-center gap-2">
          <ConsoleToggle />
          <ThemeToggle />
          {user ? (
            <>
              <NotificationBell userId={user.id} />
              <Link href="/panel" className={buttonClass("primary", "md")}>Panelim</Link>
              <form action={logoutAction}>
                <button type="submit" className={buttonClass("ghost", "md")}>Çıkış</button>
              </form>
            </>
          ) : (
            <Link href="/giris" className={buttonClass("outline", "md")}>Giriş yap</Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t-2 border-ink bg-[#22211f] text-[#f6f3ec]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm">
        <p>Balıkesir Üniversitesi · Bilgisayar Mühendisliği · Oyun Geliştirme Kampı ve Game Jam</p>
        <nav aria-label="Alt menü" className="flex gap-5 text-[#cfc7b6]">
          <Link href="/arsiv" className="hover:text-white">Arşiv</Link>
          <Link href="/gizlilik" className="hover:text-white">Gizlilik ve KVKK</Link>
        </nav>
      </div>
    </footer>
  );
}
