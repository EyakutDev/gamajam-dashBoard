"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action";
import { formatDate } from "@/lib/utils";

type Qr = { svg: string | null; url: string | null; open: boolean; refreshInMs: number; validity: number; count: number; opensAt: Date };

/**
 * Eğitmen ekranındaki dönen yoklama kodu. Kod her geçerlilik penceresinde sunucudan yeniden imzalanır;
 * istemci hiçbir sırrı bilmez. Sekme arka plandayken yenileme durur, öne gelince hemen yenilenir.
 */
export function QrRotator({ load }: { load: () => Promise<ActionResult<Qr>> }) {
  const [qr, setQr] = useState<Qr | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [big, setBig] = useState(false);
  const deadline = useRef(0);
  const lastCount = useRef<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const tick = async () => {
      if (document.hidden) return;
      const r = await load();
      if (!alive) return;
      if (!r.ok) { setError(r.error ?? "Kod alınamadı."); timer = setTimeout(tick, 15000); return; }
      const d = r.data!;
      setError(null);
      setQr(d);
      if (lastCount.current !== null && d.count !== lastCount.current) router.refresh();
      lastCount.current = d.count;
      // Pencere sonuna kadar bekle; kapalıysa 30 sn'de bir yokla. Pencere bitimine 250 ms pay ekle.
      const wait = d.open ? Math.min(d.refreshInMs + 250, 10000) : 30000;
      deadline.current = Date.now() + d.refreshInMs;
      timer = setTimeout(tick, wait);
    };
    const onVis = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
    tick();
    document.addEventListener("visibilitychange", onVis);
    const clock = setInterval(() => setLeft(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))), 250);
    return () => { alive = false; clearTimeout(timer); clearInterval(clock); document.removeEventListener("visibilitychange", onVis); };
  }, [load, router]);

  useEffect(() => {
    if (!big) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [big]);

  if (error) return <p role="alert" className="rounded-[12px] border-2 border-danger bg-danger/10 p-4 font-semibold text-danger">{error}</p>;
  if (!qr) return <div className="aspect-square w-full max-w-sm animate-pulse rounded-[14px] bg-line" aria-label="Kod yükleniyor" />;
  if (!qr.open)
    return (
      <div className="flex aspect-square w-full max-w-sm flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-ink p-6 text-center">
        <p className="font-heading text-2xl font-extrabold">Yoklama kapalı</p>
        <p className="text-sm text-ink-soft">Kod, eğitimden 15 dk önce ({formatDate(qr.opensAt, true)}) açılır ve eğitim bitince kapanır.</p>
        <p className="font-mono text-sm">Yoklaması alınan: {qr.count}</p>
      </div>
    );
  const pct = Math.min(100, (left / qr.validity) * 100);
  return (
    <div className={big ? "fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-paper p-6" : "flex w-full max-w-sm flex-col gap-3"}>
      <button type="button" onClick={() => setBig((b) => !b)} aria-label={big ? "Tam ekrandan çık" : "Kodu tam ekran göster"}
        className={(big ? "h-[min(80vh,80vw)] w-[min(80vh,80vw)]" : "w-full") + " aspect-square rounded-[14px] border-4 border-ink bg-[#FFFDF8] p-3 [&_svg]:h-full [&_svg]:w-full"}
        dangerouslySetInnerHTML={{ __html: qr.svg! }} />
      <div className="w-full max-w-sm" aria-hidden="true"><div className="h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} /></div></div>
      <p className="flex justify-between font-mono text-sm" aria-live="polite">
        <span>Yeni kod: {left} sn</span><span>Yoklaması alınan: <strong>{qr.count}</strong></span>
      </p>
      {big ? <p className="text-sm text-muted">Çıkmak için koda tıklayın ya da Esc.</p> : (
        <details className="text-sm">
          <summary className="cursor-pointer underline">Çevrim içi ders için bağlantıyı göster</summary>
          <p className="mt-1 break-all font-mono text-xs" data-testid="qr-url">{qr.url}</p>
          <p className="mt-1 text-xs text-muted">Bağlantı da kodla birlikte yenilenir; sohbete yapıştırılan eski bağlantı kısa sürede geçersizleşir.</p>
        </details>
      )}
    </div>
  );
}
