"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Sayfa sunucudan gelene kadar tıklanan satırda döner; kısa geçişlerde göz kırpmasın diye geç belirir. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={cn("ml-2 inline-block size-3 rounded-full border-2 border-current border-t-transparent align-middle opacity-0", pending && "animate-spin opacity-100 transition-opacity delay-150")} />;
}

type Item = { href: string; label: string; group: string };

export function PanelNav({ items, title }: { items: Item[]; title: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const groups = [...new Set(items.map((i) => i.group))];
  const active = (href: string) => path === href || (path.startsWith(href + "/") && !items.some((o) => o.href !== href && o.href.startsWith(href) && path.startsWith(o.href)));
  return (
    <nav aria-label={`${title} menüsü`}>
      <button
        type="button"
        className="mb-2 flex min-h-11 w-full items-center justify-between rounded-lg border border-[#6b655b] px-3 text-left font-semibold lg:hidden"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        Menü <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      <div className={cn("flex-col gap-5", open ? "flex" : "hidden lg:flex")}>
        {groups.map((g) => (
          <div key={g} className="flex flex-col gap-0.5">
            <span className="px-3 pb-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#a39b8c]">{g}</span>
            {items
              .filter((i) => i.group === g)
              .map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  aria-current={active(i.href) ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "rounded-lg px-3 py-2 text-[15px] font-medium",
                    active(i.href) ? "bg-[#f2b134] text-[#1b2c25]" : "text-[#f6f3ec] hover:bg-white/10",
                  )}
                >
                  {i.label}<Pending />
                </Link>
              ))}
          </div>
        ))}
      </div>
    </nav>
  );
}
