"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Site içi bağlantıya tıklanınca üstte beliren ilerleme çizgisi. Sayfalar loading.tsx kullanmaz: o durumda yanıt
 * hemen 200 ile başlar ve yetkisiz sayfalar 404 döndüremez.
 */
export function NavProgress() {
  const path = usePathname();
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a?.href || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute("download")) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname || u.pathname.startsWith("/api/")) return;
      setFrom(location.pathname);
      clearTimeout(timer);
      timer = setTimeout(() => setFrom(null), 15_000); // gezinme iptal olursa çizgi asılı kalmasın
    };
    document.addEventListener("click", click, true);
    return () => { document.removeEventListener("click", click, true); clearTimeout(timer); };
  }, []);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[150] h-1">
      {from === path && <><span className="nav-progress block h-full bg-accent" /><span className="sr-only">Sayfa yükleniyor</span></>}
    </div>
  );
}
