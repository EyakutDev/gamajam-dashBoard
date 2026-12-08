"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** Sunucudan gelen hedef zamana geri sayım. Sunucu ile saat farkı serverNow ile düzeltilir. */
export function Countdown({ target, serverNow, compact, doneText = "Başladı!" }: { target: string; serverNow: string; compact?: boolean; doneText?: string }) {
  const [skew] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() + skew);
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(t);
  }, [skew]);
  const ms = new Date(target).getTime() - (now ?? new Date(serverNow).getTime());
  if (ms <= 0) return <span className="font-mono font-bold">{doneText}</span>;
  const p = parts(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (compact)
    return (
      <span className="font-mono font-bold tabular-nums" aria-live="off">
        {p.d}g {pad(p.h)}:{pad(p.m)}:{pad(p.s)}
      </span>
    );
  const cells = [
    [p.d, "gün"],
    [p.h, "saat"],
    [p.m, "dakika"],
    [p.s, "saniye"],
  ] as const;
  return (
    <div className="flex gap-2.5" role="timer" aria-label={`${p.d} gün ${p.h} saat ${p.m} dakika kaldı`}>
      {cells.map(([v, l]) => (
        <div key={l} className="flex flex-col items-center gap-1">
          <span className="w-14 rounded-lg border-2 border-ink bg-paper py-2 text-center font-mono text-3xl font-bold tabular-nums">{pad(v)}</span>
          <span className="text-xs text-muted">{l}</span>
        </div>
      ))}
    </div>
  );
}
