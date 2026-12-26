import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Table({ children, className, caption }: { children: ReactNode; className?: string; caption?: string }) {
  return (
    <div className={cn("relative overflow-x-auto rounded-[14px] border-2 border-ink bg-card", className)}>
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}
export const Th = ({ className, ...p }: ComponentProps<"th">) => (
  <th scope="col" className={cn("border-b border-line bg-paper px-4 py-3 text-left font-mono text-xs font-bold uppercase tracking-wider text-muted whitespace-nowrap", className)} {...p} />
);
export const Td = ({ className, ...p }: ComponentProps<"td">) => (
  <td className={cn("border-b border-line px-4 py-3 align-top", className)} {...p} />
);
