import type { Metadata } from "next";
import Link from "next/link";
import { listEvents } from "@/modules/archive/service";
import { EventCard } from "@/components/event-card";
import { PixelBits } from "@/components/story/pixel-art";
import { EmptyState } from "@/components/ui/card";

export const metadata: Metadata = { title: "Etkinlikler", description: "Süren ve yaklaşan oyun geliştirme kampları ile Game Jam etkinlikleri." };

export default async function EventsPage() {
  const { active, past, pastTotal } = await listEvents();
  return (
    <div className="relative mx-auto max-w-6xl px-5 py-12">
      <PixelBits seed="etkinlikler" count={5} />
      <h1 className="text-4xl sm:text-5xl">Etkinlikler</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">Başvurusu açık olanlar ve şu an devam edenler. Kart seni etkinliğin sayfasına götürür.</p>
      {active.length ? (
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{active.map((e) => <li key={e.id}><EventCard e={e} /></li>)}</ul>
      ) : (
        <div className="mt-8"><EmptyState title="Şu an süren etkinlik yok">Yenisi yayınlandığında burada görünecek. O zamana kadar geçmiş yılların oyunlarını oynayabilirsin.</EmptyState></div>
      )}
      {past.length > 0 && (
        <section aria-labelledby="gecmis" className="mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="gecmis" className="text-3xl">Geçmiş etkinlikler</h2>
            <Link href="/arsiv" className="font-semibold underline">Arşivin tamamı ({pastTotal})</Link>
          </div>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{past.map((e) => <li key={e.id}><EventCard e={e} /></li>)}</ul>
        </section>
      )}
    </div>
  );
}
