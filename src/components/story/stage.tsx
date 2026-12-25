"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useConsole } from "@/components/console/console-shell";
import type { StopId } from "@/modules/story/content";
import { createWorld, type World } from "./world";

const editable = (el: EventTarget | null) => el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);

/** Kasabanın tuvali. Dünya bir kez kurulur; sonraki hareketler onWorld ile verilen denetim nesnesinden yapılır. */
export function Stage({ town, stop, colored, arrive = false, onWorld, onReady, children }: {
  town: string; stop: StopId; colored: number; arrive?: boolean; onWorld: (w: World | null) => void; onReady?: () => void; children?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const init = useRef({ town, stop, colored, arrive, onWorld, onReady });
  const consoleOn = useConsole()?.on ?? false;

  useEffect(() => {
    const { onWorld, ...o } = init.current;
    const w = createWorld(canvas.current!, { ...o, stage: stage.current!, still: matchMedia("(prefers-reduced-motion: reduce)").matches });
    world.current = w;
    onWorld(w);
    return () => { w.destroy(); world.current = null; onWorld(null); };
  }, []);

  useEffect(() => {
    const MAP: Record<string, "left" | "right" | "up"> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up" };
    const down = (e: KeyboardEvent) => {
      const k = MAP[e.key];
      if (!k || editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      const inStory = !!t.closest?.("[data-story]");
      // Yukarı ok sayfayı kaydırmaya devam etsin; konsol modunda oklar ancak sahne seçiliyken yürütür
      if (consoleOn && matchMedia("(min-width: 1100px) and (min-height: 620px)").matches ? !stage.current?.contains(t) : !(inStory || (k !== "up" && t === document.body))) return;
      e.preventDefault();
      world.current?.key(k, true);
    };
    const up = (e: KeyboardEvent) => MAP[e.key] && world.current?.key(MAP[e.key], false);
    const blur = () => world.current?.releaseKeys();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, [consoleOn]);

  return (
    <div ref={stage} className="story-stage">
      <canvas ref={canvas} role="img" aria-label={`${town}: piksel kasaba manzarası`} tabIndex={-1} data-console-capture onPointerDown={(e) => world.current?.click(e.clientX)} />
      <div className="story-hud">{children}</div>
      <p className="story-hint" aria-hidden="true">← → yürü, ↑ zıpla ya da kasabaya tıkla</p>
    </div>
  );
}
