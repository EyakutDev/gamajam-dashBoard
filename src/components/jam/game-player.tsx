"use client";

import { useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";

/**
 * HTML5 oyun oynatıcı. Oyun ana siteden AYRI bir origin'den gelir ve sandbox'lıdır:
 * allow-same-origin YOK → oyun kendi origin'inde bile çerez/depolama kullanamaz, üst pencereye erişemez,
 * form gönderemez, açılır pencere açamaz. Sunucu ayrıca CSP sandbox başlığı gönderir (çift katman).
 * Oyun tıklanınca yüklenir (sayfa açılışını yavaşlatmaz). Konsol modunda tuşlar oyuna bırakılır.
 */
export function GamePlayer({ src, title }: { src: string; title: string }) {
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  return (
    <div data-console-capture className="flex flex-col gap-2">
      <div ref={box} className="relative aspect-video w-full overflow-hidden rounded-[12px] border-2 border-ink bg-[#151413]">
        {on ? (
          <iframe
            src={src}
            title={`${title} – oyun`}
            sandbox="allow-scripts allow-pointer-lock"
            allow="fullscreen; gamepad; autoplay"
            referrerPolicy="no-referrer"
            loading="lazy"
            className="absolute inset-0 size-full border-0 bg-black"
          />
        ) : (
          <button type="button" onClick={() => setOn(true)} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[#f6f1e7] focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-[#f2c230]">
            <span className="flex size-20 items-center justify-center rounded-full border-4 border-current text-4xl">▶</span>
            <span className="font-heading text-xl font-extrabold">Tarayıcıda oyna</span>
            <span className="text-xs opacity-80">İzole ortamda çalışır · oturum bilgilerinize erişemez</span>
          </button>
        )}
      </div>
      {on && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass("outline", "sm")} onClick={() => box.current?.requestFullscreen?.()}>Tam ekran</button>
          <button type="button" className={buttonClass("outline", "sm")} onClick={() => setOn(false)}>Durdur</button>
        </div>
      )}
    </div>
  );
}
