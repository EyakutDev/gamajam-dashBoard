"use client";

import { useEffect, useRef, useState } from "react";
import type { WallItem } from "@/modules/media/service";
import { mediaAlt, mediaSrc } from "./tile";

const HOLD_MS = 8000;

/** Büyük ekran duvarı. Yeni gelen paylaşım sıradaki kare olur; akış koparsa tarayıcı kendiliğinden bağlanır. */
export function MediaWall({ eventId, name, initial, qr }: { eventId: string; name: string; initial: WallItem[]; qr: string }) {
  const [items, setItems] = useState(initial);
  const [at, setAt] = useState<string | undefined>(initial[0]?.id);
  const [live, setLive] = useState(true);
  const list = useRef(initial);
  const fresh = useRef<string[]>([]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const es = new EventSource(`/api/medya/akis?e=${encodeURIComponent(eventId)}`);
    let retry: ReturnType<typeof setTimeout> | undefined;
    es.onmessage = (ev) => {
      const next = JSON.parse(ev.data) as WallItem[];
      const known = new Set(list.current.map((x) => x.id));
      fresh.current = [...next.filter((x) => !known.has(x.id)).map((x) => x.id).reverse(), ...fresh.current].filter((id) => next.some((x) => x.id === id));
      list.current = next;
      setItems(next);
      // Ekrandaki kare gizlendiyse hemen değiştir
      setAt((cur) => (cur && next.some((x) => x.id === cur) ? cur : (fresh.current.shift() ?? next[0]?.id)));
    };
    es.onopen = () => { clearTimeout(retry); setLive(true); };
    // Planlı yeniden bağlanma birkaç saniye sürer; yalnızca uzarsa uyar
    es.onerror = () => { clearTimeout(retry); retry = setTimeout(() => setLive(false), 10_000); };
    return () => { es.close(); clearTimeout(retry); };
  }, [eventId]);

  const cur = items.find((x) => x.id === at) ?? items[0];
  const advance = () => setAt((id) => {
    const l = list.current;
    return fresh.current.shift() ?? l[(l.findIndex((x) => x.id === id) + 1) % l.length]?.id;
  });
  useEffect(() => {
    if (!cur || cur.kind === "video") return; // video bitince geçilir
    const t = setTimeout(advance, HOLD_MS);
    return () => clearTimeout(t);
  }, [cur, items.length]);

  return (
    <div ref={root} className="wall">
      <header>
        <h1>{name}</h1>
        {!live && <p role="status">Bağlantı koptu, yeniden deneniyor</p>}
        <button type="button" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}>Tam ekran</button>
      </header>
      {cur ? (
        <figure key={cur.id}>
          {cur.kind === "video" ? <video src={mediaSrc(cur.id, "b")} autoPlay muted playsInline onEnded={advance} onError={advance} aria-label={mediaAlt(cur)} /> : <img src={mediaSrc(cur.id, "b")} alt={mediaAlt(cur)} />}
          <figcaption>
            {cur.caption && <strong>{cur.caption}</strong>}
            <span>{[cur.by, ...cur.teams].join(", ")}{cur.likes > 0 && ` · ${cur.likes} beğeni`}</span>
          </figcaption>
        </figure>
      ) : <p className="wall-empty">İlk kareyi sen paylaş. Kodu okut, fotoğrafını yükle, birkaç saniye içinde burada görünsün.</p>}
      <aside>
        <ul>{items.slice(0, 8).map((m) => <li key={m.id} data-now={m.id === cur?.id || undefined}>{m.kind === "photo" ? <img src={mediaSrc(m.id, "k")} alt="" /> : <span>VİDEO</span>}</li>)}</ul>
        <div className="wall-qr"><div dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="Fotoğraf paylaşma sayfasının karekodu" /><p>Okut, fotoğrafını paylaş</p></div>
      </aside>
    </div>
  );
}
