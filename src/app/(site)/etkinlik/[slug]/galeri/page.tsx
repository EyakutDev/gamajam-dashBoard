import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { publicGallery } from "@/modules/media/service";
import { EventThemeScope } from "@/components/event-theme";
import { MediaFilter, pageHref, readFilter, type MediaQuery } from "@/components/media/media-filter";
import { PublicPhotos } from "@/components/media/public-photos";
import { EmptyState } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<MediaQuery> };
const load = cache(async (slug: string, q: MediaQuery) => publicGallery(slug, readFilter(q)));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const g = await load((await params).slug, await searchParams);
  return { title: g ? `${g.event.name} galerisi` : "Galeri bulunamadı" };
}

export default async function PublicGalleryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const q = await searchParams;
  const g = await load(slug, q);
  if (!g) notFound();
  return (
    <EventThemeScope theme={g.event.activeTheme} className="min-h-full">
      <div className="mx-auto max-w-6xl px-5 py-12">
        <Link href={`/etkinlik/${slug}`} className="font-semibold underline">Etkinlik sayfasına dön</Link>
        <h1 className="mb-6 mt-3 text-4xl sm:text-5xl">{g.event.name} galerisi</h1>
        <MediaFilter albums={g.albums} value={readFilter(q)} />
        {g.items.length ? <PublicPhotos items={g.items} /> : <EmptyState title="Gösterilecek kare yok">Herkese açık paylaşımlar burada görünür. Katılımcıysan etkinliğe özel galeriyi panelinden açabilirsin.</EmptyState>}
        <Pagination page={g.page} pageSize={g.pageSize} total={g.total} href={(p) => pageHref(`/etkinlik/${slug}/galeri`, q, p)} />
      </div>
    </EventThemeScope>
  );
}
