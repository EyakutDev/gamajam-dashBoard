import Link from "next/link";
import { getPanelEvent } from "@/modules/panel/context";
import { gallery, listAlbums } from "@/modules/media/service";
import { MediaFilter, pageHref, readFilter, type MediaQuery } from "@/components/media/media-filter";
import { MediaThumb, tileStyle } from "@/components/media/tile";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";

export const metadata = { title: "Galeri" };

export default async function GalleryPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<MediaQuery> }) {
  const { eventId } = await params;
  const q = await searchParams;
  const { event, has } = await getPanelEvent(eventId);
  const f = readFilter(q);
  const [g, albums] = await Promise.all([gallery(eventId, f), listAlbums(eventId)]);
  const B = `/panel/e/${eventId}/galeri`;
  const share = event.status !== "ARCHIVED" && <ButtonLink href={`${B}/paylas`} variant="accent">Paylaş</ButtonLink>;
  const views = [["", "Hepsi"], ["benim", "Paylaştıklarım"], ["etiket", "Etiketlendiklerim"], ...(has("ORGANIZER") ? [["gizli", "Gizlenenler"]] : [])];
  return (
    <>
      <PageHeader eyebrow={event.name} title="Galeri" description="Kamptan ve jamden kareler. Beğenebilir, yorum yapabilir, takımını etiketleyebilirsin." actions={<>{share}<ButtonLink href={`/duvar/${eventId}`} target="_blank" variant="outline">Büyük ekran duvarı ↗</ButtonLink></>} />
      <nav aria-label="Görünüm" className="mb-4 flex flex-wrap gap-2">
        {views.map(([k, l]) => <Link key={k} href={k ? `${B}?g=${k}` : B} aria-current={(f.view ?? "") === k ? "page" : undefined} className="rounded-full border-2 border-ink px-3 py-1.5 text-sm font-semibold aria-[current=page]:bg-ink aria-[current=page]:text-paper">{l}</Link>)}
      </nav>
      <MediaFilter albums={albums} value={f} view={f.view} />
      {!g.items.length ? (
        <EmptyState title="Burada henüz kare yok" action={share}>{f.album || f.day || f.kind || f.view ? "Bu süzgece uyan paylaşım bulunamadı." : "İlk fotoğrafı sen paylaş; etkinlikteki herkes görsün."}</EmptyState>
      ) : (
        <ul className="media-rows">
          {g.items.map((m) => (
            <li key={m.id} style={tileStyle(m)}>
              <Link href={`${B}/${m.id}`} className="media-tile">
                <MediaThumb m={m} />
                <span className="media-meta"><span className="truncate">{m.hidden ? "Gizlendi · " : ""}{m.by}</span><span className="shrink-0">{m.likes > 0 && <span aria-label={`${m.likes} beğeni`}>♥ {m.likes}</span>}{m.comments > 0 && <span className="ml-2">{m.comments} yorum</span>}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={g.page} pageSize={g.pageSize} total={g.total} href={(p) => pageHref(B, q, p)} />
    </>
  );
}
