import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-line text-ink-soft",
  pine: "bg-pine/15 text-pine border-pine/40",
  accent: "bg-accent/15 text-accent border-accent/40",
  kraft: "bg-kraft/20 text-kraft border-kraft/40",
  info: "bg-info/15 text-info border-info/40",
  highlight: "bg-highlight text-[#22211f] border-ink",
  danger: "bg-danger/15 text-danger border-danger/40",
} as const;

export type Tone = keyof typeof tones;

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>
      {children}
    </span>
  );
}

/** Damga – pasaport ve "önceki red" gibi vurgular için */
export function Stamp({ children, tone = "accent", tilt = 4 }: { children: ReactNode; tone?: "accent" | "pine" | "kraft" | "info"; tilt?: number }) {
  const c = { accent: "border-accent text-accent", pine: "border-pine text-pine", kraft: "border-kraft text-kraft", info: "border-info text-info" }[tone];
  return (
    <span className={cn("inline-block rounded-md border-2 px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider", c)} style={{ transform: `rotate(${tilt}deg)` }}>
      {children}
    </span>
  );
}
