import type { EventTheme } from "@prisma/client";
import { cn } from "@/lib/utils";
import type { CSSProperties, ReactNode } from "react";

const HEX = /^#[0-9a-fA-F]{6}$/;
export const ALLOWED_FONTS: Record<string, string> = {
  "Jersey 10": '"Jersey 10", "Courier New", monospace',
  "Atkinson Hyperlegible": '"Atkinson Hyperlegible", system-ui, sans-serif',
  "Bricolage Grotesque": '"Bricolage Grotesque Variable", system-ui, sans-serif',
  Inter: '"Inter Variable", system-ui, sans-serif',
  "JetBrains Mono": '"JetBrains Mono Variable", ui-monospace, monospace',
  Caveat: '"Caveat", cursive',
  Serif: 'Georgia, "Times New Roman", serif',
};

const safe = (v: string | null | undefined, fallback: string) => (v && HEX.test(v) ? v : fallback);

/**
 * Etkinliğe özel görsel temayı CSS değişkenleriyle uygular. Değerler doğrulanır (CSS enjeksiyonu yok),
 * yazı tipleri yalnızca kendi sunduğumuz listeden seçilebilir.
 */
export function EventThemeScope({ theme, children, className, plain }: { theme: EventTheme | null; children: ReactNode; className?: string; plain?: boolean }) {
  if (!theme) return <div className={className}>{children}</div>;
  const style = {
    "--accent": safe(theme.primaryColor, "#c4452b"),
    "--highlight": safe(theme.accentColor, "#f2b134"),
    "--event-bg": safe(theme.backgroundColor, "#f4efdc"),
    "--event-ink": safe(theme.textColor, "#1b2c25"),
    // Yönetim panelleri (plain) her etkinlikte aynı okunaklı başlık yazısını kullanır
    ...(plain ? {} : { "--font-heading": ALLOWED_FONTS[theme.headingFont] ?? ALLOWED_FONTS["Jersey 10"] }),
    "--font-body": ALLOWED_FONTS[theme.bodyFont] ?? ALLOWED_FONTS["Atkinson Hyperlegible"],
  } as CSSProperties;
  return (
    <div className={cn(!plain && "event-scope", className)} style={style} data-event-theme={theme.version}>
      {children}
    </div>
  );
}
