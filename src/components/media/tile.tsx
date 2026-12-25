import type { MediaCard } from "@/modules/media/service";

export const mediaSrc = (id: string, size: "k" | "b") => `/api/medya/${id}?b=${size}`;
export const mediaAlt = (m: Pick<MediaCard, "caption" | "kind">) => m.caption ?? (m.kind === "photo" ? "Etkinlikten fotoğraf" : "Etkinlikten video");

/** Satırları dolduran döşeme: her kare kendi oranını korur, satır yükseklikleri eşitlenir. */
export const tileStyle = (m: Pick<MediaCard, "width" | "height">) => {
  const r = Math.min(2.4, Math.max(0.6, m.width / m.height));
  return { flexGrow: r, flexBasis: `calc(var(--row, 200px) * ${r.toFixed(3)})` };
};

/** Karenin kendisi. Video ve YouTube ağa yük bindirmeden, oynat işaretli bir kutu olarak görünür. */
export function MediaThumb({ m }: { m: MediaCard }) {
  if (m.kind === "photo") return <img src={mediaSrc(m.id, "k")} alt={mediaAlt(m)} loading="lazy" decoding="async" className="media-img" />;
  return (
    <span className="media-img media-video">
      <svg aria-hidden="true" viewBox="0 0 12 12" shapeRendering="crispEdges" className="size-12 text-highlight" fill="currentColor"><path d="M3 1h2v1h2v1h2v2h1v2H9v2H7v1H5v1H3z" /></svg>
      <span className="line-clamp-2 text-center text-sm">{m.caption ?? (m.kind === "youtube" ? "YouTube videosu" : "Video")}</span>
    </span>
  );
}
