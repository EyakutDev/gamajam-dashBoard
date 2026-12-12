"use client";

import Link from "next/link";
import { useActionState } from "react";
import { initialActionState, type ActionResult } from "@/lib/action";
import { buttonClass } from "./ui/button";

type R = ActionResult<{ already: boolean; status: string; title: string; eventId: string }>;
const LABEL: Record<string, string> = { PRESENT: "Katıldın", LATE: "Geç katılım", EXCUSED: "Mazeretli", ABSENT: "Gelmedi" };

export function CheckIn({ token, action }: { token: string; action: (p: R, fd: FormData) => Promise<R> }) {
  const [state, run, pending] = useActionState(action, initialActionState as R);
  if (state.ok && state.data) {
    const d = state.data;
    return (
      <div className="flex flex-col items-center gap-3 text-center" role="status">
        <span className="inline-block rotate-[-6deg] rounded-lg border-4 border-pine px-4 py-2 font-mono text-2xl font-bold uppercase tracking-widest text-pine">{LABEL[d.status] ?? d.status}</span>
        <p className="text-lg"><strong>{d.title}</strong></p>
        <p className="text-ink-soft">{d.already ? "Bu eğitim için yoklaman zaten alınmıştı; yeni kayıt oluşturulmadı." : "Yoklaman alındı. İyi dersler!"}</p>
        <Link href={`/panel/e/${d.eventId}/katilimci/pasaport`} className={buttonClass("outline", "sm")}>Pasaportumu gör</Link>
      </div>
    );
  }
  return (
    <form action={run} className="flex flex-col gap-4">
      <input type="hidden" name="k" value={token} />
      {!state.ok && state.error && <p role="alert" className="rounded-[12px] border-2 border-danger bg-danger/10 p-3 font-semibold text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className={buttonClass("accent", "lg") + " h-auto min-h-16 whitespace-normal py-3 text-xl"}>{pending ? "Kaydediliyor…" : "Buradayım — yoklamaya katıl"}</button>
    </form>
  );
}
