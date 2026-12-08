import type { EventPhase } from "@prisma/client";
import { cn } from "@/lib/utils";

export const PHASES: { key: EventPhase; title: string; desc: string }[] = [
  { key: "APPLICATION", title: "Başvuru", desc: "Formu doldur, transkriptini yükle." },
  { key: "SELECTION", title: "Seçim", desc: "Organizatörler başvuruları bağımsız puanlar." },
  { key: "TRAINING", title: "Eğitim kampı", desc: "Oyun motoru, tasarım ve mekanik eğitimleri." },
  { key: "JAM", title: "Game Jam", desc: "Takımlar kurulur, tema açıklanır, oyun geliştirilir." },
  { key: "JUDGING", title: "Değerlendirme", desc: "Jüri puanları ve halkın favorisi." },
  { key: "COMPLETED", title: "Sonuçlar", desc: "Ödüller, sertifikalar ve arşiv." },
];

export const PHASE_LABEL = Object.fromEntries(PHASES.map((p) => [p.key, p.title])) as Record<EventPhase, string>;

export function Journey({ phase }: { phase: EventPhase | null }) {
  const current = phase ? PHASES.findIndex((p) => p.key === phase) : -1;
  return (
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
      {PHASES.map((p, i) => {
        const state = i < current ? "done" : i === current ? "now" : "next";
        return (
          <li
            key={p.key}
            aria-current={state === "now" ? "step" : undefined}
            className={cn(
              "flex flex-col gap-2 rounded-[12px] border-2 border-ink p-4",
              state === "now" ? "bg-sticky shadow-hard" : "bg-paper",
              state === "done" && "opacity-70",
            )}
          >
            <span className="font-mono text-xs font-bold text-muted">{String(i + 1).padStart(2, "0")}</span>
            <strong className="font-heading text-xl">{p.title}</strong>
            <span className="text-sm text-ink-soft">{p.desc}</span>
            <span
              className={cn(
                "mt-1 self-start rounded-full border px-2 py-0.5 text-xs font-semibold",
                state === "now" ? "border-pine bg-pine text-white" : state === "done" ? "border-line-strong text-muted" : "border-line-strong text-ink-soft",
              )}
            >
              {state === "now" ? "Şu an" : state === "done" ? "Tamamlandı" : "Sırada"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
