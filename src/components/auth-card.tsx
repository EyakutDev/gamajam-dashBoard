import type { ReactNode } from "react";
import { PixelBits } from "@/components/story/pixel-art";

export function AuthCard({ title, children, note, seed }: { title: string; children: ReactNode; note?: ReactNode; seed: string }) {
  return (
    <div className="relative min-h-[70vh]">
      <PixelBits seed={seed} count={6} />
      <div className="relative mx-auto flex max-w-md flex-col gap-4 px-5 py-16">
        <div className="rounded-[14px] border-2 border-ink bg-card p-7 shadow-hard">
          <h1 className="text-3xl font-extrabold">{title}</h1>
          <div className="mt-5">{children}</div>
        </div>
        {note && <div className="text-center text-sm text-ink-soft">{note}</div>}
      </div>
    </div>
  );
}
