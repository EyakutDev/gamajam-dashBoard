"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action";
import { buttonClass } from "./ui/button";

/** Transkripti kısa süreli imzalı bağlantıyla açar; her görüntüleme denetim kaydına yazılır. */
export function TranscriptButton({ action }: { action: () => Promise<ActionResult<string>> }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <button type="button" disabled={pending} className={buttonClass("outline", "sm")} onClick={() => start(async () => {
        const r = await action();
        if (r.ok && r.data) { setErr(null); window.open(r.data, "_blank", "noopener"); } else setErr(r.ok ? "Açılamadı" : r.error);
      })}>
        {pending ? "Hazırlanıyor…" : "Transkripti aç (PDF)"}
      </button>
      {err && <p role="alert" className="mt-1 text-xs text-danger">{err}</p>}
    </div>
  );
}
