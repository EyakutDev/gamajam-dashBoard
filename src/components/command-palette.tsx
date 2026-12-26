"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { SearchItem } from "@/modules/search/service";

/** Hızlı arama: Ctrl+K (Mac'te ⌘K) ya da başlıktaki düğme. Ok tuşlarıyla gezilir, Enter açar, Esc kapatır. */
export function CommandPalette() {
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [items, setItems] = useState<SearchItem[]>([]), [at, setAt] = useState(0);
  const [state, setState] = useState<"busy" | "done" | "error">("busy"), [error, setError] = useState("");
  const router = useRouter(), path = usePathname(), id = useId();
  const show = useCallback(() => { if (dialog.current?.open) return; setQ(""); setAt(0); setOpen(true); dialog.current?.showModal(); input.current?.focus(); }, []);
  const hide = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (dialog.current?.open) hide(); else show();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [show, hide]);

  useEffect(() => {
    if (!open) return;
    const c = new AbortController();
    setState("busy");
    const t = setTimeout(async () => {
      try {
        const p = new URLSearchParams({ q }), e = /^\/panel\/e\/([^/]+)/.exec(path)?.[1];
        if (e) p.set("e", e);
        const r = await fetch(`/api/ara?${p}`, { signal: c.signal }), d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setItems(d.items); setAt(0); setState("done");
      } catch (e) {
        if (c.signal.aborted) return;
        setItems([]); setError(navigator.onLine && e instanceof Error && e.message ? e.message : "Bağlantı yok; arama yapılamadı."); setState("error");
      }
    }, q ? 180 : 0);
    return () => { clearTimeout(t); c.abort(); };
  }, [q, open, path]);

  useEffect(() => { document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: "nearest" }); }, [at, id]);

  const go = (x?: SearchItem) => { if (!x) return; hide(); router.push(x.href); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (items.length) setAt((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); if (state === "done") go(items[at]); }
  };

  return (
    <>
      <button type="button" onClick={show} aria-label="Ara (Ctrl+K)" aria-haspopup="dialog" title="Ara (Ctrl+K)" className="inline-flex size-11 items-center justify-center rounded-[10px] border-2 border-ink bg-card">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
      </button>
      <dialog ref={dialog} data-console-capture aria-label="Hızlı arama" onClose={() => setOpen(false)} onClick={(e) => e.target === e.currentTarget && hide()}
        className="mx-auto mt-[10dvh] w-[min(640px,calc(100vw-24px))] rounded-[14px] border-2 border-ink bg-card p-0 text-ink shadow-hard backdrop:bg-black/50">
        {open && (
          <div className="flex max-h-[70dvh] flex-col">
            <input ref={input} autoFocus value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} type="text" role="combobox" autoComplete="off" spellCheck={false}
              aria-label="Sayfa, kişi, takım, eğitim ya da oyun ara" aria-expanded={items.length > 0} aria-controls={`${id}-list`} aria-activedescendant={items[at] ? `${id}-${at}` : undefined}
              placeholder="Ne arıyorsun?" className="min-h-14 w-full border-b-2 border-ink bg-transparent px-4 text-lg outline-none" />
            <ul id={`${id}-list`} role="listbox" aria-label="Sonuçlar" aria-busy={state === "busy"} className="overflow-y-auto p-2">
              {items.map((x, i) => (
                <li key={x.href} role="presentation">
                  {(i === 0 || items[i - 1].group !== x.group) && <p role="presentation" className="px-3 pb-1 pt-3 font-mono text-xs font-bold uppercase tracking-wider text-muted">{x.group}</p>}
                  <div id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseMove={() => at !== i && setAt(i)} onClick={() => go(x)}
                    className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3 rounded-lg px-3 py-2 aria-selected:bg-highlight aria-selected:text-[#1b2c25]">
                    <span className="min-w-0 break-words font-semibold">{x.label}</span>{x.hint && <span className="min-w-0 break-words text-sm opacity-80">{x.hint}</span>}
                  </div>
                </li>
              ))}
            </ul>
            <p role="status" className="border-t border-line-strong px-4 py-2.5 text-sm text-ink-soft">
              {state === "error" ? error : state === "busy" ? "Aranıyor…" : items.length ? `${items.length} sonuç · ↑↓ gez, Enter aç, Esc kapat` : "Sonuç yok. Başka bir sözcük dene."}
            </p>
          </div>
        )}
      </dialog>
    </>
  );
}
