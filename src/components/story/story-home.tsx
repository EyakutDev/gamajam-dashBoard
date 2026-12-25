"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import type { Speaker, StopId } from "@/modules/story/content";
import { Dialogue, useTalk } from "./dialogue";
import { Stage } from "./stage";
import type { World } from "./world";

/** Ana sayfa sahnesi: kasabanın hali ve konuşma, öne çıkan etkinliğin gerçek aşamasından gelir. */
export function StoryHome({ town, stop, colored, who, lines, links, children }: {
  town: string; stop: StopId; colored: number; who: Speaker; lines: string[]; links: { href: string; label: string }[]; children: ReactNode;
}) {
  const world = useRef<World | null>(null);
  const [at, setAt] = useState(0);
  const talk = useTalk({ who, text: lines[0] });
  const onWorld = useCallback((w: World | null) => { world.current = w; }, []);
  const next = () => {
    if (talk.typing) return talk.finish();
    world.current?.cheer();
    talk.talk(who, lines[at + 1]);
    setAt(at + 1);
  };
  return (
    <section data-story className="story story-home" aria-label="Kasaba">
      <Stage town={town} stop={stop} colored={colored} arrive={stop === "istasyon"} onWorld={onWorld}>{children}</Stage>
      <div className="story-panel">
        <Dialogue {...talk} />
        <div className="story-act flex flex-wrap gap-3">
          {links.map((l, i) => <Link key={l.href} href={l.href} className={buttonClass(i ? "outline" : "accent", "md")}>{l.label}</Link>)}
          {at < lines.length - 1 && <button type="button" onClick={next} className={buttonClass("outline", "md")}>Devamını dinle</button>}
        </div>
      </div>
    </section>
  );
}
