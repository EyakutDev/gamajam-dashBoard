import Link from "next/link";

/** Aynı modülün sayfaları arasında geçiş (panel menüsünde tek satır kaplar). */
export function SubNav({ label, items, current }: { label: string; items: { href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label={label} className="mb-6 flex flex-wrap gap-2 border-b-2 border-ink">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.href === current ? "page" : undefined}
          className="-mb-0.5 min-h-11 border-b-4 border-transparent px-3 py-2.5 font-semibold text-ink-soft hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink"
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

/** Dışa aktarma bağlantıları: aynı veri Excel ve CSV olarak. */
export function ExportLinks({ kind, eventId, label }: { kind: string; eventId: string; label?: string }) {
  const u = (f: string) => `/api/export/${kind}?eventId=${eventId}&format=${f}`;
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      {label && <span className="text-ink-soft">{label}:</span>}
      <a href={u("xlsx")} className="inline-flex min-h-10 items-center font-semibold underline">Excel</a>
      <a href={u("csv")} className="inline-flex min-h-10 items-center font-semibold underline">CSV</a>
    </span>
  );
}
