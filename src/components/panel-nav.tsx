"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { StationIcon, Train } from "./panel-pixels";

/** Sayfa sunucudan gelene kadar tıklanan satırda döner; kısa geçişlerde göz kırpmasın diye geç belirir. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={cn("ml-2 inline-block size-3 rounded-full border-2 border-current border-t-transparent align-middle opacity-0", pending && "animate-spin opacity-100 transition-opacity delay-150")} />;
}

type Item = { href: string; label: string; group: string };
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Eğitim sayfası menüde yoktur; kişinin rolüne göre geldiği listenin altında sayılır. */
function currentHref(path: string, items: Item[]) {
  const training = /^(\/panel\/e\/[^/]+)\/egitim\//.exec(path)?.[1];
  if (training) return ["/egitimler", "/egitmen", "/katilimci/program"].map((x) => training + x).find((h) => items.some((i) => i.href === h));
  return items.filter((i) => path === i.href || path.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * Menü bir tren hattıdır: bölümler durak, sayfalar durağın altındaki satırlar. Tren bulunulan sayfada bekler.
 * Kısa menülerde (yarışmacı, eğitmen, jüri) bütün duraklar açıktır; uzun menüde yalnızca biri açılır.
 */
export function PanelNav({ items, title }: { items: Item[]; title: string }) {
  const path = usePathname(), id = useId();
  const groups = [...new Set(items.map((i) => i.group))];
  const current = currentHref(path, items), currentGroup = items.find((i) => i.href === current)?.group;
  const allOpen = items.length <= 10;
  const [menu, setMenu] = useState(false);
  const [station, setStation] = useState<string | null>(currentGroup ?? groups[0]);
  const [seen, setSeen] = useState(path);
  if (seen !== path) { setSeen(path); setStation(currentGroup ?? groups[0]); }

  const track = useRef<HTMLDivElement>(null), train = useRef<HTMLSpanElement>(null);
  useIsoLayoutEffect(() => {
    const box = track.current, t = train.current;
    if (!box || !t) return;
    const place = () => {
      // Bulunulan sayfanın durağı kapalıysa tren durağın kendisinde bekler
      const at = [...box.querySelectorAll<HTMLElement>("[data-here]")].find((e) => e.offsetParent !== null);
      t.style.opacity = at ? "1" : "0";
      if (!at) return;
      const y = at.getBoundingClientRect().top - box.getBoundingClientRect().top + (at.offsetHeight - t.offsetHeight) / 2;
      t.style.transform = `translateY(${Math.round(y)}px)`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box);
    // İlk yerleşim kayarak gelmesin; sonraki geçişlerde tren hat boyunca gider
    const f = requestAnimationFrame(() => t.classList.add("panel-train-run"));
    return () => { ro.disconnect(); cancelAnimationFrame(f); };
  }, [current, station, menu]);

  // Panel kendi içinde kayar: bulunulan sayfa görünür alanın dışındaysa yalnızca panel kaydırılır, sayfa yerinde kalır
  useIsoLayoutEffect(() => {
    const at = track.current?.querySelector<HTMLElement>("[aria-current=page]"), pane = track.current?.closest<HTMLElement>("[data-panel-scroll]");
    if (!at || !pane || pane.scrollHeight <= pane.clientHeight) return;
    const a = at.getBoundingClientRect(), b = pane.getBoundingClientRect();
    if (a.bottom > b.bottom - 24) pane.scrollTop += a.bottom - b.bottom + 24;
    else if (a.top < b.top + 24) pane.scrollTop -= b.top + 24 - a.top;
  }, [current]);

  return (
    <nav aria-label={`${title} menüsü`}>
      <button type="button" aria-expanded={menu} aria-controls={`${id}-hat`} onClick={() => setMenu((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between gap-3 border-2 border-[#86ad9c] bg-[#24392f] px-3 text-left font-semibold lg:hidden">
        <span><span className="sr-only">Menü: </span>{items.find((i) => i.href === current)?.label ?? title}</span><span aria-hidden="true">{menu ? "Kapat ▴" : "Menü ▾"}</span>
      </button>
      <div ref={track} id={`${id}-hat`} className={cn("relative pt-4 lg:block lg:pt-0", !menu && "hidden")}>
        <span aria-hidden="true" className="panel-rail absolute bottom-6 left-[13px] top-6 w-2.5" />
        <span ref={train} aria-hidden="true" data-testid="tren" className="panel-train pointer-events-none absolute left-[3px] top-0 z-10 opacity-0"><Train /></span>
        {groups.map((g, n) => {
          const open = allOpen || station === g, here = g === currentGroup, list = items.filter((i) => i.group === g);
          const head = (
            <>
              <span className={cn("grid size-9 shrink-0 place-items-center border-2", here ? "border-[#fff1c4] bg-[#f2b134]" : "border-[#86ad9c] bg-[#24392f] group-hover:border-[#f2b134]")}><StationIcon name={g} active={here} /></span>
              <span className={cn("min-w-0 flex-1 font-hand text-[25px] font-normal leading-none", here ? "text-[#f2b134]" : "text-[#f5eedd]")}>{g}</span>
            </>
          );
          return (
            <div key={g} className={cn("relative", open ? "mb-3" : "mb-1")}>
              {allOpen
                ? <p id={`${id}-${n}`} className="flex min-h-12 items-center gap-3.5">{head}</p>
                : (
                  <button type="button" id={`${id}-${n}`} aria-expanded={open} aria-controls={`${id}-${n}-l`} data-here={here && !open ? "" : undefined} onClick={() => setStation(open ? null : g)} className="group flex min-h-12 w-full items-center gap-3.5 pr-1 text-left">
                    {head}
                    <span aria-hidden="true" className="text-sm text-[#a9bbae]">{open ? "▴" : list.length}</span>
                  </button>
                )}
              <ul id={`${id}-${n}-l`} aria-labelledby={`${id}-${n}`} hidden={!open} className="pl-[50px]">
                {list.map((i) => {
                  const on = i.href === current;
                  return (
                    <li key={i.href}>
                      <Link href={i.href} aria-current={on ? "page" : undefined} data-here={on ? "" : undefined} onClick={() => setMenu(false)}
                        className={cn("my-0.5 flex min-h-11 items-center px-3 py-2 text-base leading-tight", on ? "bg-[#fffbef] font-bold text-[#1b2c25]" : "text-[#dfe7da] hover:bg-[#2f4a3e] hover:text-white")}>
                        {i.label}<Pending />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
