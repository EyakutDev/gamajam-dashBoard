"use client";

import { useState } from "react";

/**
 * Renk girdisi: yerel renk seçici + #RRGGBB metin alanı. Seçici "boş" değer tutamadığı için
 * form değeri metin alanından gelir; boş bırakılırsa slot kaydedilmez.
 */
export function ColorField({ name, label, initial, disabled }: { name: string; label: string; initial?: string; disabled?: boolean }) {
  const [v, setV] = useState(initial ?? "");
  const valid = /^#[0-9a-f]{6}$/i.test(v);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-semibold">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} – renk seçici`}
          value={valid ? v : "#000000"}
          disabled={disabled}
          onChange={(e) => setV(e.target.value)}
          className="h-11 w-14 cursor-pointer rounded-[10px] border-2 border-ink bg-card p-1 disabled:cursor-not-allowed"
        />
        <input
          id={name}
          name={name}
          value={v}
          disabled={disabled}
          onChange={(e) => setV(e.target.value)}
          placeholder="#ff6b35"
          maxLength={7}
          className="w-32 rounded-[10px] border-2 border-ink bg-card px-3 py-2.5 font-mono text-[15px] uppercase disabled:opacity-60"
        />
        {v && !disabled && (
          <button type="button" onClick={() => setV("")} className="text-sm underline">Temizle</button>
        )}
      </div>
    </div>
  );
}
