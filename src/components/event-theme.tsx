import type { EventTheme } from "@prisma/client";
import type { CSSProperties, ReactNode } from "react";

const HEX = /^#[0-9a-fA-F]{6}$/;
export const ALLOWED_FONTS: Record<string, string> = {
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
export function EventThemeScope({ theme, children, className }: { theme: EventTheme | null; children: ReactNode; className?: string }) {
  if (!theme) return <div className={className}>{children}</div>;
  const style = {
    "--accent": safe(theme.primaryColor, "#d2452e"),
    "--highlight": safe(theme.accentColor, "#f2c230"),
    "--event-bg": safe(theme.backgroundColor, "#f6f3ec"),
    "--event-ink": safe(theme.textColor, "#22211f"),
    "--font-heading": ALLOWED_FONTS[theme.headingFont] ?? ALLOWED_FONTS["Bricolage Grotesque"],
    "--font-body": ALLOWED_FONTS[theme.bodyFont] ?? ALLOWED_FONTS.Inter,
  } as CSSProperties;
  return (
    <div className={className} style={style} data-event-theme={theme.version}>
      {children}
    </div>
  );
}
