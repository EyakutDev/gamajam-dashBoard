"use client";

import { useRef, useState } from "react";
import type { MediaCard } from "@/modules/media/service";
import { MediaThumb, mediaAlt, mediaSrc, tileStyle } from "./tile";

/** Herkese açık kareler: ad ve etkileşim yok; tıklayınca büyür, ok tuşlarıyla gezilir. */
export function PublicPhotos({ items }: { items: MediaCard[] }) {
  const [at, setAt] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const m = at === null ? null : items[at];
  const go = (d: number) => setAt((i) => (i === null ? i : (i + d + items.length) % items.length));
  return (
    <>
      <ul className="media-rows">
        {items.map((x, i) => (
          <li key={x.id} style={tileStyle(x)}>
            <button type="button" className="media-tile" onClick={() => { setAt(i); dialog.current?.showModal(); }}><MediaThumb m={x} /></button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        aria-label="Büyük görünüm"
        onClose={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } }}
        className="media-box"
      >
        {m && (
          <figure>
            <MediaFull m={m} />
            {m.caption && <figcaption>{m.caption}</figcaption>}
          </figure>
        )}
        <div className="media-box-bar">
          {items.length > 1 && <><button type="button" onClick={() => go(-1)}>← Önceki</button><button type="button" onClick={() => go(1)}>Sonraki →</button></>}
          <button type="button" onClick={() => dialog.current?.close()}>Kapat</button>
        </div>
      </dialog>
    </>
  );
}

export function MediaFull({ m }: { m: MediaCard }) {
  if (m.kind === "youtube") return m.embed ? <iframe src={m.embed} title={mediaAlt(m)} allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full" /> : null;
  if (m.kind === "video") return <video key={m.id} src={mediaSrc(m.id, "b")} controls playsInline preload="metadata" aria-label={mediaAlt(m)} className="mx-auto max-h-[72dvh] w-full bg-[#14211c]" />;
  return <img key={m.id} src={mediaSrc(m.id, "b")} alt={mediaAlt(m)} width={m.width} height={m.height} className="mx-auto h-auto max-h-[72dvh] w-auto max-w-full" />;
}
