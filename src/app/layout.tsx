import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NavProgress } from "@/components/nav-progress";
import { RegisterPwa } from "@/components/pwa";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "BAÜN Game Jam", template: "%s · BAÜN Game Jam" },
  description: "Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam yönetim platformu.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }], apple: "/icon-180.png" },
  appleWebApp: { capable: true, title: "Game Jam", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1b19" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className="min-h-dvh">
        <a href="#icerik" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2">
          İçeriğe atla
        </a>
        <NavProgress />
        <RegisterPwa />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
