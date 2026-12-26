"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/action";
import { ActionForm, SubmitButton } from "./ui/form";
import { buttonClass } from "./ui/button";
import { cn } from "@/lib/utils";

type Row = { key: string; id?: string; name: string; description: string; weight: string; minScore: number; maxScore: number };

/** Kriter düzenleyici: ağırlık toplamı anlık gösterilir; asıl doğrulama sunucudadır (kabul testi 15). */
export function CriteriaEditor({ action, initial, locked }: { action: (p: ActionResult, fd: FormData) => Promise<ActionResult>; initial: Omit<Row, "key">[]; locked?: string }) {
  const [rows, setRows] = useState<Row[]>(initial.map((r, i) => ({ ...r, key: `r${i}` })));
  const sum = rows.reduce((a, r) => a + (Number(r.weight.replace(",", ".")) || 0), 0);
  const ok = Math.abs(sum - 1) <= 0.001;
  const upd = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const cell = "w-full rounded-lg border-2 border-ink bg-card px-2 py-1.5 text-sm";

  return (
    <ActionForm action={action} className="flex flex-col gap-3">
      {locked && <p className="rounded-lg border-2 border-kraft bg-kraft/10 p-2 text-sm">{locked}</p>}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-left font-mono text-xs uppercase text-muted"><th className="p-1">Kriter</th><th className="p-1">Açıklama</th><th className="w-24 p-1">Ağırlık</th><th className="w-20 p-1">Min</th><th className="w-20 p-1">Maks</th><th className="w-10" /></tr></thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.key}>
                <td className="p-1">
                  <input type="hidden" name="row" value={r.key} />
                  {r.id && <input type="hidden" name={`${r.key}.id`} value={r.id} />}
                  <input aria-label={`Kriter ${idx + 1} adı`} name={`${r.key}.name`} value={r.name} onChange={(e) => upd(r.key, { name: e.target.value })} className={cell} disabled={!!locked} />
                </td>
                <td className="p-1"><input aria-label="Açıklama" name={`${r.key}.description`} value={r.description} onChange={(e) => upd(r.key, { description: e.target.value })} className={cell} disabled={!!locked} /></td>
                <td className="p-1"><input aria-label="Ağırlık" name={`${r.key}.weight`} value={r.weight} inputMode="decimal" onChange={(e) => upd(r.key, { weight: e.target.value })} className={cn(cell, "font-mono")} disabled={!!locked} /></td>
                <td className="p-1"><input aria-label="Asgari puan" type="number" name={`${r.key}.minScore`} value={r.minScore} onChange={(e) => upd(r.key, { minScore: Number(e.target.value) })} className={cell} disabled={!!locked} /></td>
                <td className="p-1"><input aria-label="Azami puan" type="number" name={`${r.key}.maxScore`} value={r.maxScore} onChange={(e) => upd(r.key, { maxScore: Number(e.target.value) })} className={cell} disabled={!!locked} /></td>
                <td className="p-1">{!locked && <button type="button" aria-label="Satırı sil" className={buttonClass("ghost", "sm")} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!locked && <button type="button" className={buttonClass("outline", "sm")} onClick={() => setRows((rs) => [...rs, { key: `n${Date.now()}`, name: "", description: "", weight: "0", minScore: 0, maxScore: 10 }])}>+ Kriter ekle</button>}
        <p className={cn("font-mono text-sm font-bold", ok ? "text-pine" : "text-danger")} aria-live="polite">Ağırlık toplamı: {sum.toFixed(3)} {ok ? "✓" : "(1.000 olmalı)"}</p>
      </div>
      {!locked && <SubmitButton variant="accent" className="self-start">Kriterleri kaydet</SubmitButton>}
    </ActionForm>
  );
}
