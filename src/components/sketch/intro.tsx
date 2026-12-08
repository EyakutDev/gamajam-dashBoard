"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

const KEY = "gj_intro_seen_v1";
const WORDS = ["fikir", "takım", "oyun"];

/**
 * Siteye ilk girişte gösterilen kısa (≈4 sn) tanıtım. "Geç" ile ya da Esc ile kapanır,
 * bir kez gösterilir, "hareketi azalt" tercihinde hiç gösterilmez.
 */
export function Intro() {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (reduce) return;
    try {
      if (!localStorage.getItem(KEY)) setOpen(true);
    } catch {
      /* gizli mod – gösterme */
    }
  }, [reduce]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const t = setTimeout(close, 4600);
    return () => clearTimeout(t);
  }, [open]);

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Tanıtım"
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="grid-paper fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 px-6"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -40, transition: { duration: 0.5 } }}
        >
          <div className="flex flex-wrap items-baseline justify-center gap-x-6 gap-y-2 font-hand text-5xl sm:text-7xl">
            {WORDS.map((w, i) => (
              <motion.span
                key={w}
                initial={{ opacity: 0, y: 20, rotate: -6 }}
                animate={{ opacity: 1, y: 0, rotate: i % 2 ? 3 : -3 }}
                transition={{ delay: 0.25 + i * 0.55, type: "spring", stiffness: 180, damping: 14 }}
                className={i === 2 ? "text-accent" : "text-ink"}
              >
                {w}
                {i < 2 && <span className="ml-6 text-muted">→</span>}
              </motion.span>
            ))}
          </div>

          <motion.svg width="320" height="24" viewBox="0 0 320 24" aria-hidden="true" className="text-accent">
            <motion.path
              d="M4 16 C 60 4, 110 22, 160 12 S 260 4, 316 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 1.9, duration: 0.7, ease: "easeInOut" }}
            />
          </motion.svg>

          <motion.div
            initial={{ opacity: 0, scale: 0.85, rotate: -4 }}
            animate={{ opacity: 1, scale: 1, rotate: -1.5 }}
            transition={{ delay: 2.5, type: "spring", stiffness: 160, damping: 12 }}
            className="flex overflow-hidden rounded-[14px] border-2 border-ink bg-card shadow-hard"
          >
            <div className="px-8 py-6 text-center">
              <p className="font-mono text-xs font-bold tracking-[0.2em] text-muted">BALIKESİR ÜNİVERSİTESİ</p>
              <p className="mt-1 font-heading text-4xl font-extrabold sm:text-5xl">BAÜN Game Jam</p>
              <p className="mt-2 text-ink-soft">Kamp · Takım · 48 saat · Oyun</p>
            </div>
            <div className="flex w-12 items-center justify-center border-l-2 border-dashed border-ink bg-highlight">
              <span className="font-mono text-xs font-bold tracking-[0.15em] text-[#22211f] [writing-mode:vertical-rl]">ADMIT ONE</span>
            </div>
          </motion.div>

          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className="absolute right-5 top-5 min-h-11 rounded-[10px] border-2 border-ink bg-card px-4 font-semibold"
          >
            Geç →
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
