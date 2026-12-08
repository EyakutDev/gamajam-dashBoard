"use client";

import { useActionState } from "react";
import { initialActionState, type ActionResult } from "@/lib/action";
import { buttonClass } from "./ui/button";
import { CopyButton } from "./ui/form";

type Data = { text: string; url: string; email: string };

/**
 * Şablondan Teams mesajı üretir; "Teams'te aç" sohbeti mesaj hazır yazılmış açar.
 */
export function TeamsMessageButton({ action, hidden, label = "Teams mesajı oluştur" }: { action: (p: ActionResult<Data>, fd: FormData) => Promise<ActionResult<Data>>; hidden: Record<string, string>; label?: string }) {
  const [state, formAction, pending] = useActionState(action, initialActionState as ActionResult<Data>);
  const data = state.ok ? state.data : undefined;
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <form action={formAction}>
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <button type="submit" disabled={pending} className={buttonClass("outline", "sm")}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          {pending ? "Hazırlanıyor…" : label}
        </button>
      </form>
      {!state.ok && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {data && (
        <div className="rounded-[12px] border-2 border-ink bg-sticky p-3">
          <p className="mb-1 break-all font-mono text-[11px] font-bold uppercase tracking-wider text-muted">Alıcı: {data.email}</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-sans text-sm [overflow-wrap:anywhere]">{data.text}</pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={data.url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm")}>Teams’te aç ↗</a>
            <CopyButton text={data.text} label="Metni kopyala" />
          </div>
        </div>
      )}
    </div>
  );
}
