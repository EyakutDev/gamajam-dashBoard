"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { KEYMAP, PAD, pickNext, type Dir } from "./spatial";

/**
 * Konsol modu: sitenin genel sayfaları karton prototip bir el konsolunun ekranında gösterilir.
 * - Yalnızca geniş ekranlarda (≥1100×620) çerçeve görünür; mobilde ve dar pencerede site çerçevesiz akar.
 * - Varsayılan kapalı; tercih çerezde saklanır (sunucu ilk çizimde doğru görünümü verir, sıçrama olmaz).
 * - Ekrandaki tuşlar, klavye (oklar, Esc, Q/E/M/T) ve gerçek oyun kumandası (Gamepad API) aynı işleri yapar.
 * - Yazı alanındayken ve açık bir pencere (dialog) varken tuşlar ele geçirilmez; oyun alanları
 *   [data-console-capture] ile tuşları kendine alır.
 */

const MEDIA = "(min-width: 1100px) and (min-height: 620px)";
const COOKIE = "gj_console";
const NAV: [string, string][] = [["/", "Ana sayfa"], ["/etkinlikler", "Etkinlikler"], ["/oyunlar", "Oyunlar"], ["/arsiv", "Arşiv"], ["/sertifika-dogrula", "Belge doğrula"]];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, iframe, [tabindex]:not([tabindex="-1"])';

type Ctx = { on: boolean; setOn: (v: boolean) => void };
const ConsoleCtx = createContext<Ctx | null>(null);
export const useConsole = () => useContext(ConsoleCtx);

function isEditable(el: Element | null) {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !["button", "submit", "reset", "checkbox", "image", "file", "color"].includes(el.type);
  return (el as HTMLElement).isContentEditable;
}

function visible(el: HTMLElement) {
  if (el.closest("[inert],[aria-hidden=true]")) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  return getComputedStyle(el).visibility !== "hidden";
}

export function ConsoleShell({ initialOn, loggedIn, children }: { initialOn: boolean; loggedIn: boolean; children: ReactNode }) {
  const [on, setOnState] = useState(initialOn);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const [pressed, setPressed] = useState<string | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const router = useRouter();
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();

  const say = useCallback((t: string) => {
    clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = setTimeout(() => setToast(""), 1800);
  }, []);

  const setOn = useCallback((v: boolean) => {
    setOnState(v);
    setMenu(false);
    document.cookie = `${COOKIE}=${v ? "on" : "off"}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  const flash = (k: string) => { setPressed(k); setTimeout(() => setPressed((p) => (p === k ? null : p)), 120); };
  const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── Gezinme ── */
  const root = () => (menu ? menuRef.current : screen.current);
  const candidates = () => [...(root()?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(visible);
  const focusEl = (el: HTMLElement) => {
    el.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce() ? "auto" : "smooth" });
  };

  function move(dir: Dir) {
    flash(dir);
    const r = root();
    if (!r) return;
    const list = candidates();
    const cur = document.activeElement instanceof HTMLElement && r.contains(document.activeElement) && document.activeElement !== r ? document.activeElement : null;
    const view = (menu ? r : screen.current!).getBoundingClientRect();
    if (!cur) {
      // Görünen ilk öğeye odaklan
      const first = list.find((el) => { const b = el.getBoundingClientRect(); return b.bottom > view.top && b.top < view.bottom; }) ?? list[0];
      if (first) focusEl(first);
      return;
    }
    const others = list.filter((el) => el !== cur && !el.contains(cur) && !cur.contains(el));
    const i = pickNext(cur.getBoundingClientRect(), others.map((el) => el.getBoundingClientRect()), dir);
    const target = i >= 0 ? others[i] : null;
    const scr = screen.current!;
    const step = scr.clientHeight * 0.6;
    if (!menu && (dir === "down" || dir === "up")) {
      // Hedef çok uzaktaysa önce sayfayı kaydır: aradaki metin atlanmasın
      const far = !target || (dir === "down" ? target.getBoundingClientRect().top > view.bottom + step * 0.3 : target.getBoundingClientRect().bottom < view.top - step * 0.3);
      if (far) {
        scr.scrollBy({ top: dir === "down" ? step : -step, behavior: reduce() ? "auto" : "smooth" });
        return;
      }
    }
    if (target) focusEl(target);
  }

  function pressA() {
    flash("A");
    const r = root();
    const el = document.activeElement;
    if (!r || !(el instanceof HTMLElement) || !r.contains(el) || el === r) return move("down");
    if (el instanceof HTMLSelectElement) { el.focus(); try { el.showPicker(); } catch {} return; }
    if (isEditable(el)) { el.focus(); return; }
    el.click();
  }

  function pressB() {
    flash("B");
    if (menu) return closeMenu();
    const el = document.activeElement;
    if (isEditable(el)) { (el as HTMLElement).blur(); return; }
    if (window.history.length > 1) router.back();
    else if (path !== "/") router.push("/");
    else say("Zaten ana sayfadasın");
  }

  function tab(d: number) {
    flash(d < 0 ? "L" : "R");
    if (menu) return;
    const at = NAV.reduce((best, [href], i) => (href === "/" ? path === "/" : path.startsWith(href)) ? i : best, -1);
    const [href, label] = NAV[(Math.max(at, d > 0 ? -1 : 0) + d + NAV.length) % NAV.length];
    router.push(href);
    say(label);
  }

  function openMenu() {
    flash("START");
    if (menu) return closeMenu();
    returnFocus.current = document.activeElement as HTMLElement | null;
    setMenu(true);
  }
  function closeMenu() {
    setMenu(false);
    requestAnimationFrame(() => returnFocus.current?.focus({ preventScroll: true }));
  }
  function toggleTheme() {
    flash("SELECT");
    const next = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
    say(next === "dark" ? "Koyu tema" : "Açık tema");
  }

  // Güncel işleyiciler: klavye ve kumanda döngüsü eski kapanışlara takılmasın
  const act = useRef({ move, pressA, pressB, tab, openMenu, toggleTheme });
  act.current = { move, pressA, pressB, tab, openMenu, toggleTheme };

  /* ── Klavye ── */
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (!window.matchMedia(MEDIA).matches || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const t = e.target as HTMLElement;
      if (t.closest?.("[data-console-capture]")) return;
      const editable = isEditable(t);
      const radioLike = t instanceof HTMLInputElement && (t.type === "radio" || t.type === "range");
      const dirs: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
      if (dirs[e.key]) {
        if (editable || radioLike) return;
        e.preventDefault();
        act.current.move(dirs[e.key]);
      } else if (e.key === "Escape") {
        if (editable) { t.blur(); e.preventDefault(); return; }
        e.preventDefault();
        act.current.pressB();
      } else if (!editable && KEYMAP[e.key.toLowerCase()] && !e.shiftKey) {
        e.preventDefault();
        const k = KEYMAP[e.key.toLowerCase()];
        if (k === "L") act.current.tab(-1);
        else if (k === "R") act.current.tab(1);
        else if (k === "START") act.current.openMenu();
        else act.current.toggleTheme();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  /* ── Oyun kumandası ── */
  useEffect(() => {
    if (!on || typeof navigator.getGamepads !== "function") return;
    let raf = 0;
    let running = false;
    const prev: boolean[] = [];
    const repeat: Partial<Record<Dir, number>> = {};
    const loop = (ts: number) => {
      const gp = navigator.getGamepads().find((g): g is Gamepad => !!g);
      if (!gp) { running = false; return; }
      if (!document.hidden && window.matchMedia(MEDIA).matches) {
        const b = (i: number) => !!gp.buttons[i]?.pressed;
        const ax = gp.axes;
        const captured = !!document.activeElement?.closest("[data-console-capture]");
        const dirs: Record<Dir, boolean> = {
          up: b(PAD.UP) || ax[1] < -0.6, down: b(PAD.DOWN) || ax[1] > 0.6,
          left: b(PAD.LEFT) || ax[0] < -0.6, right: b(PAD.RIGHT) || ax[0] > 0.6,
        };
        for (const d of Object.keys(dirs) as Dir[]) {
          if (!dirs[d] || captured) { delete repeat[d]; continue; }
          if (repeat[d] === undefined) { act.current.move(d); repeat[d] = ts + 380; }
          else if (ts >= repeat[d]!) { act.current.move(d); repeat[d] = ts + 110; }
        }
        const edge = (i: number, fn: () => void, evenCaptured = false) => {
          const p = b(i);
          if (p && !prev[i] && (!captured || evenCaptured)) fn();
          prev[i] = p;
        };
        edge(PAD.A, () => act.current.pressA());
        edge(PAD.B, () => act.current.pressB());
        edge(PAD.L, () => act.current.tab(-1));
        edge(PAD.R, () => act.current.tab(1));
        edge(PAD.SELECT, () => act.current.toggleTheme());
        // Oyun açıkken START oyundan çıkar
        edge(PAD.START, () => (captured ? (document.activeElement as HTMLElement).blur() : act.current.openMenu()), true);
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => { if (!running) { running = true; raf = requestAnimationFrame(loop); } };
    const onConnect = (e: GamepadEvent) => { say(`Kumanda bağlandı: ${e.gamepad.id.split("(")[0].trim().slice(0, 30)}`); start(); };
    const onDisconnect = () => say("Kumanda ayrıldı");
    window.addEventListener("gamepadconnected", onConnect);
    window.addEventListener("gamepaddisconnected", onDisconnect);
    if (navigator.getGamepads().some(Boolean)) start();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("gamepadconnected", onConnect); window.removeEventListener("gamepaddisconnected", onDisconnect); };
  }, [on, say]);

  /* ── Sayfa değişince ekranı başa sar; menü açılınca ilk öğeye odaklan ── */
  useEffect(() => {
    if (on && window.matchMedia(MEDIA).matches && !window.location.hash) screen.current?.scrollTo({ top: 0 });
    setMenu(false);
  }, [path, on]);
  useEffect(() => {
    if (menu) menuRef.current?.querySelector<HTMLElement>("button,a")?.focus({ focusVisible: true } as FocusOptions);
  }, [menu]);
  // İlk açılışta odak gövdedeyse ekranı odakla: Page Down / boşluk ekranı kaydırsın
  useEffect(() => {
    if (on && window.matchMedia(MEDIA).matches && document.activeElement === document.body) screen.current?.focus({ preventScroll: true });
  }, [on]);

  const menuItems: { label: string; run: () => void }[] = [
    ...NAV.map(([href, label]) => ({ label, run: () => { setMenu(false); router.push(href); } })),
    loggedIn ? { label: "Panelim", run: () => router.push("/panel") } : { label: "Giriş yap", run: () => router.push("/giris") },
    { label: "Temayı değiştir (SELECT)", run: () => { setMenu(false); toggleTheme(); } },
    { label: "Konsol modunu kapat", run: () => { setOn(false); say("Konsol modu kapandı"); } },
  ];

  // Ekran tuşu: odağı ekrandan çalmasın (fareyle basınca odak sayfada kalır)
  const key = (id: string, label: string, run: () => void, cls: string, children?: ReactNode) => (
    <button type="button" tabIndex={-1} aria-label={label} title={label} data-pressed={pressed === id || undefined}
      className={`gjc-key ${cls}`} onPointerDown={(e) => e.preventDefault()} onClick={run}>
      {children}
    </button>
  );
  const arrow = (d: string) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;

  return (
    <ConsoleCtx.Provider value={{ on, setOn }}>
      <div className="gjc" data-on={on}>
        {on && (
          <div className="gjc-ctl gjc-shoulders">
            {key("L", "L: önceki sekme (Q)", () => tab(-1), "gjc-shoulder", "L")}
            <span className="gjc-brand">GJ-01 · karton prototip</span>
            {key("R", "R: sonraki sekme (E)", () => tab(1), "gjc-shoulder", "R")}
          </div>
        )}
        <div className="gjc-body">
          {on && (
            <div className="gjc-ctl gjc-side">
              <div className="gjc-dpad" role="group" aria-label="Yön tuşları">
                <span />
                {key("up", "Yukarı (↑)", () => move("up"), "gjc-d gjc-d-up", arrow("M6 15l6-6 6 6"))}
                <span />
                {key("left", "Sol (←)", () => move("left"), "gjc-d gjc-d-left", arrow("M15 6l-6 6 6 6"))}
                <span className="gjc-d-center" />
                {key("right", "Sağ (→)", () => move("right"), "gjc-d gjc-d-right", arrow("M9 6l6 6-6 6"))}
                <span />
                {key("down", "Aşağı (↓)", () => move("down"), "gjc-d gjc-d-down", arrow("M6 9l6 6 6-6"))}
                <span />
              </div>
              <span className="gjc-hand">gezin</span>
              <div className="gjc-speaker" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <span key={i} />)}</div>
            </div>
          )}
          <div className="gjc-center">
            <div className="gjc-bezel">
              {on && <span className="gjc-led gjc-ctl" aria-hidden="true" />}
              <div ref={screen} className="gjc-screen" tabIndex={-1} role={on ? "region" : undefined} aria-label={on ? "Konsol ekranı" : undefined}>
                {children}
                {on && menu && (
                  <div className="gjc-menu-backdrop" onClick={(e) => e.target === e.currentTarget && closeMenu()}>
                    <div ref={menuRef} role="dialog" aria-modal="true" aria-label="Konsol menüsü" className="gjc-menu"
                      onKeyDown={(e) => { if (e.key === "Tab") e.preventDefault(); }}>
                      <p className="gjc-menu-title">MENÜ · START</p>
                      {menuItems.map((m) => <button key={m.label} type="button" onClick={m.run}>{m.label}</button>)}
                    </div>
                  </div>
                )}
                {on && toast && <div role="status" className="gjc-toast">{toast}</div>}
              </div>
              {on && (
                <div className="gjc-ctl gjc-hints" aria-hidden="true">
                  <span>✚ gezin</span><span>A seç</span><span>B geri</span><span>L/R sekme</span><span>START menü</span><span>SELECT tema</span>
                </div>
              )}
            </div>
            {on && (
              <div className="gjc-ctl gjc-ss">
                <span className="gjc-pill">{key("SELECT", "SELECT: açık/koyu tema (T)", toggleTheme, "gjc-small")}SELECT</span>
                <span className="gjc-pill">{key("START", "START: menü (M)", openMenu, "gjc-small")}START</span>
              </div>
            )}
          </div>
          {on && (
            <div className="gjc-ctl gjc-side">
              <div className="gjc-ab">
                {key("A", "A: seç (Enter)", pressA, "gjc-a", "A")}
                {key("B", "B: geri (Esc)", pressB, "gjc-b", "B")}
              </div>
              <span className="gjc-hand">A seç · B geri</span>
              <p className="gjc-help">Klavye: oklar · Enter · Esc · Q/E · M · T<br />Oyun kumandası da çalışır.</p>
            </div>
          )}
        </div>
      </div>
    </ConsoleCtx.Provider>
  );
}

/** Başlıktaki aç/kapat düğmesi; yalnızca konsolun gösterilebildiği geniş ekranlarda görünür. */
export function ConsoleToggle() {
  const c = useConsole();
  if (!c) return null;
  return (
    <button type="button" aria-pressed={c.on} onClick={() => c.setOn(!c.on)}
      className="gjc-toggle h-11 items-center gap-2 rounded-[10px] border-2 border-ink bg-card px-3 text-sm font-semibold"
      title={c.on ? "Konsol modunu kapat" : "Siteyi konsol ekranında göster"}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="6" width="20" height="12" rx="6" /><path d="M7 10v4M5 12h4" /><circle cx="16" cy="11" r="1" /><circle cx="18" cy="13" r="1" /></svg>
      Konsol
    </button>
  );
}
