import type { Metadata } from "next";
import Link from "next/link";
import { publicGames } from "@/modules/jam/games";
import { PixelBits } from "@/components/story/pixel-art";
import { Card, EmptyState, Eyebrow } from "@/components/ui/card";
import { Badge, Stamp } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";

export const metadata: Metadata = { title: "Oyunlar", description: "Game Jam'de geliştirilen oyunlar: yıllara göre arşiv, ödüller ve tarayıcıda oynanabilen HTML5 oyunlar." };

export default async function GamesGallery({ searchParams }: { searchParams: Promise<{ yil?: string; q?: string; s?: string; etkinlik?: string }> }) {
  const sp = await searchParams;
  const year = sp.yil && /^\d{4}$/.test(sp.yil) ? Number(sp.yil) : undefined;
  const q = sp.q?.trim().slice(0, 60) || undefined;
  const page = Math.max(1, Number(sp.s) || 1);
  const event = sp.etkinlik && /^[a-z0-9-]{1,80}$/.test(sp.etkinlik) ? sp.etkinlik : undefined;
  const r = await publicGames({ year, q, page, event });
  const href = (p: number) => `/oyunlar?${new URLSearchParams({ ...(year && { yil: String(year) }), ...(q && { q }), ...(event && { etkinlik: event }), s: String(p) })}`;

  return (
    <div className="relative mx-auto max-w-6xl px-4 py-10">
      <PixelBits seed="oyunlar" count={5} />
      <Eyebrow>Arşiv</Eyebrow>
      <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">Oyunlar</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">48 saatte kâğıttan ekrana. Tarayıcı simgesi olan oyunları hemen oynayabilirsiniz.</p>

      <form key={`${q}|${year}|${event}`} className="mt-6 flex flex-wrap items-end gap-3" role="search">
        <label className="flex flex-col gap-1 text-sm font-semibold">Ara
          <input name="q" defaultValue={q} placeholder="Oyun adı ya da tür" className="rounded-[10px] border-2 border-ink bg-card px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">Yıl
          <select name="yil" defaultValue={year ?? ""} className="rounded-[10px] border-2 border-ink bg-card px-3 py-2">
            <option value="">Tümü</option>
            {r.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-[10px] border-2 border-ink bg-ink px-4 py-2 font-semibold text-bg">Filtrele</button>
        {(q || year || event) && <Link href="/oyunlar" className="py-2 text-sm underline">Temizle</Link>}
      </form>

      {!r.items.length ? <div className="mt-8"><EmptyState title="Oyun bulunamadı">Filtreleri değiştirin ya da yayımlanan ilk oyunları bekleyin.</EmptyState></div> : (
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {r.items.map((g, i) => {
            const top = g.awards.sort((a, b) => a.place - b.place)[0];
            return (
              <li key={g.id}>
                <Link href={`/oyun/${g.slug}`} className="group block focus-visible:outline-none">
                  <Card className={`relative h-full overflow-hidden p-0 transition-transform group-hover:-translate-y-1 group-focus-visible:ring-4 group-focus-visible:ring-accent ${i % 2 ? "rotate-[0.4deg]" : "-rotate-[0.4deg]"}`}>
                    {g.coverUrl ? <img src={g.coverUrl} alt="" loading="lazy" className="aspect-video w-full border-b-2 border-ink object-cover" /> : (
                      <div aria-hidden="true" className="flex aspect-video items-center justify-center border-b-2 border-ink bg-paper font-heading text-3xl font-extrabold text-muted">{g.title.slice(0, 2)}</div>
                    )}
                    {top && <div className="absolute right-3 top-3"><Stamp tone={top.place === 1 ? "accent" : "kraft"}>{top.place}. {top.category.name}</Stamp></div>}
                    <div className="p-4">
                      <p className="font-heading text-xl font-extrabold">{g.title}</p>
                      <p className="text-sm text-muted">{g.team.name} · {g.event.year}</p>
                      <p className="mt-2 flex flex-wrap gap-1.5">
                        {g.genre && <Badge>{g.genre}</Badge>}
                        {g.finalSubmission?.isHtml5 && <Badge tone="pine">▶ Tarayıcıda</Badge>}
                      </p>
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-8"><Pagination page={r.page} pageSize={24} total={r.total} href={href} /></div>
    </div>
  );
}
