import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, raised, ...p }: ComponentProps<"section"> & { raised?: boolean }) {
  return (
    <section
      className={cn("rounded-[14px] border-2 border-ink bg-card p-5", raised && "shadow-hard", className)}
      {...p}
    />
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-mono text-xs font-bold uppercase tracking-[0.1em] text-muted", className)}>{children}</span>;
}

export function CardTitle({ children, className, as: As = "h2" }: { children: ReactNode; className?: string; as?: "h2" | "h3" }) {
  return <As className={cn("text-xl font-extrabold", className)}>{children}</As>;
}

export function StickyNote({ children, className, tilt = -2 }: { children: ReactNode; className?: string; tilt?: number }) {
  return (
    <div
      className={cn("border border-sticky-line bg-sticky px-4 py-3 font-hand text-2xl leading-tight shadow-[0_6px_12px_rgba(34,33,31,.12)]", className)}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      {children}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "pine" | "accent" | "kraft" }) {
  const color = tone === "pine" ? "text-pine" : tone === "accent" ? "text-accent" : tone === "kraft" ? "text-kraft" : "text-ink";
  return (
    <div className="rounded-[12px] border-2 border-ink bg-card p-4">
      <Eyebrow>{label}</Eyebrow>
      <div className={cn("mt-1 font-mono text-3xl font-bold", color)}>{value}</div>
      {hint && <div className="mt-1 text-sm text-ink-soft">{hint}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[14px] border-2 border-dashed border-line-strong bg-card/60 px-6 py-12 text-center">
      <svg aria-hidden="true" width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted">
        <path d="M10 44 L46 44 M14 44 L18 14 L42 12 L44 44" strokeLinecap="round" />
        <path d="M22 22 Q30 18 36 22 M22 30 Q28 27 34 30" strokeLinecap="round" />
      </svg>
      <h3 className="text-lg font-bold">{title}</h3>
      {children && <p className="max-w-md text-sm text-ink-soft">{children}</p>}
      {action}
    </div>
  );
}
