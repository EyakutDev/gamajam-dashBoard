import { Button } from "@/components/ui/button";

const box = "min-h-11 rounded-[10px] border-2 border-ink bg-card px-3 text-[15px] text-ink";
/** Albüm, gün ve tür süzgeci (JavaScript gerektirmez). */
export function MediaFilter({ albums, value, view }: { albums: { id: string; title: string }[]; value: { album?: string; day?: string; kind?: string }; view?: string }) {
  return (
    <form key={JSON.stringify(value)} method="get" className="mb-5 flex flex-wrap items-end gap-3 text-sm font-semibold">
      {view && <input type="hidden" name="g" value={view} />}
      {albums.length > 0 && <label className="flex min-w-40 flex-1 flex-col gap-1 sm:max-w-60">Albüm<select name="album" defaultValue={value.album ?? ""} className={box}><option value="">Hepsi</option>{albums.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label>}
      <label className="flex flex-col gap-1">Gün<input type="date" name="gun" defaultValue={value.day ?? ""} className={box} /></label>
      <label className="flex flex-col gap-1">Tür<select name="tur" defaultValue={value.kind ?? ""} className={box}><option value="">Hepsi</option><option value="foto">Fotoğraf</option><option value="video">Video</option></select></label>
      <Button type="submit" variant="outline">Süz</Button>
    </form>
  );
}
export type MediaQuery = { album?: string; gun?: string; tur?: string; g?: string; s?: string };
const one = (v: unknown) => (typeof v === "string" && v ? v : undefined);
export const readFilter = (q: MediaQuery) => ({ album: one(q.album), day: one(q.gun), kind: one(q.tur), view: one(q.g), page: Math.min(5000, Math.max(1, parseInt(one(q.s) ?? "1", 10) || 1)) });
export const pageHref = (base: string, q: MediaQuery, p: number) => {
  const u = new URLSearchParams(Object.entries({ album: one(q.album), gun: one(q.gun), tur: one(q.tur), g: one(q.g) }).filter((x): x is [string, string] => !!x[1]));
  u.set("s", String(p));
  return `${base}?${u}`;
};
