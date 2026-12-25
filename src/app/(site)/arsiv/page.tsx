import type { Metadata } from "next";
import Link from "next/link";
import { listArchive } from "@/modules/archive/service";
import { EventCard } from "@/components/event-card";
import { PixelBits } from "@/components/story/pixel-art";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";

export const metadata: Metadata = { title: "Arşiv", description: "Tamamlanan etkinliklerin takımları, oyunları, ödülleri ve istatistikleri." };

export default async function ArchivePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };
  const year = /^\d{4}$/.test(one("yil") ?? "") ? Number(one("yil")) : undefined;
  const q = one("q")?.trim().slice(0, 60) || undefined;
  const r = await listArchive({ year, q, page: Math.min(1000, Math.trunc(Number(one("s"))) || 1) });
  const href = (p: number) => `/arsiv?${new URLSearchParams({ ...(year && { yil: String(year) }), ...(q && { q }), s: String(p) })}`;
  return (
    <div className="relative mx-auto max-w-6xl px-5 py-12">
      <PixelBits seed="arsiv" count={5} />
      <h1 className="text-4xl sm:text-5xl">Arşiv</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">Tamamlanan her etkinlik kendi renkleriyle burada durur: takımlar, oyunlar, ödüller ve kadro.</p>
      <form key={`${q}|${year}`} role="search" className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-60 flex-col gap-1 text-sm font-semibold sm:max-w-sm">Ara
          <input type="search" name="q" defaultValue={q} placeholder="Etkinlik, oyun, takım ya da tema" className="min-h-11 border-2 border-ink bg-card px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">Yıl
          <select name="yil" defaultValue={year ?? ""} className="min-h-11 border-2 border-ink bg-card px-3 font-normal">
            <option value="">Tümü</option>
            {r.years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <Button type="submit">Filtrele</Button>
        {(q || year) && <Link href="/arsiv" className="py-2.5 underline">Temizle</Link>}
      </form>
      {(q || year) && r.total > 0 && <p role="status" className="mt-5 text-sm text-ink-soft">{r.total} etkinlik bulundu.</p>}
      {r.items.length ? (
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{r.items.map((e) => <li key={e.id}><EventCard e={e} theme={e.theme} /></li>)}</ul>
      ) : (
        <div className="mt-8">
          {q || year ? <EmptyState title="Eşleşen etkinlik yok" action={<Link href="/arsiv" className="underline">Bütün arşivi göster</Link>}>Aramayı kısaltmayı ya da başka bir yılı dene.</EmptyState>
            : <EmptyState title="Arşiv henüz boş" action={<Link href="/etkinlikler" className="underline">Etkinliklere bak</Link>}>İlk etkinlik tamamlandığında burada yerini alacak.</EmptyState>}
        </div>
      )}
      <Pagination page={r.page} pageSize={r.pageSize} total={r.total} href={href} />
    </div>
  );
}
