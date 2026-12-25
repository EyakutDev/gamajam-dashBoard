"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Speaker } from "@/modules/story/content";
import { drawFace } from "./world";

const NAME: Record<Speaker, string> = { kahya: "Kâhya", usta: "Usta", bug: "Bug" };

/** Daktilo etkili konuşma. Metnin tamamı ekran okuyucuya bir kez, hemen verilir. */
export function useTalk(initial: { who: Speaker; text: string }) {
  const [line, setLine] = useState(initial);
  const [shown, setShown] = useState(initial.text.length);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const finish = useCallback(() => { clearInterval(timer.current); setShown(Infinity); }, []);
  const talk = useCallback((who: Speaker, text: string) => {
    clearInterval(timer.current);
    setLine({ who, text });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(Infinity);
    let n = 0;
    setShown(0);
    timer.current = setInterval(() => {
      n += 2;
      setShown(n);
      if (n >= text.length) clearInterval(timer.current);
    }, 24);
  }, []);
  useEffect(() => () => clearInterval(timer.current), []);
  return { ...line, shown, typing: shown < line.text.length, talk, finish };
}

export function Dialogue({ who, text, shown, typing }: ReturnType<typeof useTalk>) {
  const face = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = face.current?.getContext("2d");
    if (!ctx) return;
    let n = 0;
    const draw = () => { n++; drawFace(ctx, who, typing && n % 2 === 0, !typing && n % 24 === 0); };
    draw();
    const t = setInterval(draw, 130);
    return () => clearInterval(t);
  }, [who, typing]);
  return (
    <>
      <canvas ref={face} className="story-face" width={26} height={26} aria-hidden="true" />
      <div className="story-talk">
        <p className="story-who" aria-hidden="true">{NAME[who]}</p>
        <p className="story-say" aria-hidden="true">{text.slice(0, shown)}<span className="invisible">{text.slice(shown)}</span></p>
        <p className="sr-only" aria-live="polite">{NAME[who]}: {text}</p>
      </div>
    </>
  );
}
