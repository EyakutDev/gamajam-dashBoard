"use client";

import { useId, useState } from "react";

export type TagOption = { id: string; name: string; kind: "tagUsers" | "tagTeams" };
const fold = (s: string) => s.toLocaleLowerCase("tr-TR");

/** Kişi ve takım etiketleme: yazdıkça süzer, seçilenler gizli alan olarak forma girer. */
export function TagPicker({ options, initial = [] }: { options: TagOption[]; initial?: string[] }) {
  const [sel, setSel] = useState<TagOption[]>(options.filter((o) => initial.includes(o.id)));
  const [q, setQ] = useState("");
  const id = useId();
  const hits = q.trim().length > 1 ? options.filter((o) => fold(o.name).includes(fold(q.trim())) && !sel.some((s) => s.id === o.id)).slice(0, 6) : [];
  const pick = (o: TagOption) => { setSel((s) => [...s, o]); setQ(""); };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">Etiketle</label>
      {sel.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {sel.map((s) => (
            <li key={s.id}>
              <input type="hidden" name={s.kind} value={s.id} />
              <button type="button" onClick={() => setSel((x) => x.filter((y) => y.id !== s.id))} aria-label={`${s.name} etiketini kaldır`} className="min-h-9 rounded-full border-2 border-ink bg-card px-3 text-sm font-semibold">{s.name} ×</button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="Kişi ya da takım adı yaz"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (hits[0]) pick(hits[0]); } }}
        className="w-full rounded-[10px] border-2 border-ink bg-card px-3 py-2.5 text-[15px] placeholder:text-muted"
      />
      {q.trim().length > 1 && (
        <ul className="rounded-[10px] border-2 border-ink bg-card">
          {hits.map((o) => <li key={o.id}><button type="button" onClick={() => pick(o)} className="flex min-h-11 w-full items-center justify-between px-3 text-left hover:bg-line"><span>{o.name}</span><span className="text-sm text-muted">{o.kind === "tagTeams" ? "Takım" : "Kişi"}</span></button></li>)}
          {!hits.length && <li className="px-3 py-2 text-sm text-ink-soft">Eşleşen kişi ya da takım yok.</li>}
        </ul>
      )}
    </div>
  );
}
