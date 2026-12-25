import { Table, Td, Th } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatCell, type Bar, type Row, type Section } from "@/modules/reports/model";

const w = (v: number, max: number) => `${Math.min(100, Math.max(0, (v / (max || 1)) * 100))}%`;

function InlineBar({ bar, soft, label }: { bar: Bar; soft: boolean; label: string }) {
  return (
    <span role="img" aria-label={label} title={label} className="relative mt-1.5 flex h-2 w-full min-w-32 gap-0.5 rounded-[4px] bg-line">
      {bar.a > 0 && <span className={cn("h-full rounded-[4px]", soft ? "bg-pine-soft" : "bg-pine")} style={{ width: w(bar.a, bar.max) }} />}
      {!!bar.b && <span className="h-full rounded-[4px] bg-pine-soft" style={{ width: w(bar.b, bar.max) }} />}
      {bar.mark !== undefined && bar.mark < bar.max && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: w(bar.mark, bar.max) }} />}
    </span>
  );
}

function Legend({ l }: { l: NonNullable<Section["legend"]> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] bg-pine" /> {l.a}</li>
      {l.b && <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] bg-pine-soft" /> {l.b}</li>}
      {l.mark && <li className="flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-ink" /> {l.mark}</li>}
    </ul>
  );
}

/** En yüksek sütun alanın bu kadarını kaplar; üstü etikete kalır. */
const TOP = 0.86;
/** Zaman serisi: sütunun tamamı (boşluğu dahil) fareyle okunabilir; değerler alttaki tabloda da vardır. */
function Columns({ s }: { s: Section }) {
  const max = Math.max(1, ...s.rows.map((r) => Number(r.cells[1])));
  const peak = s.rows.findIndex((r) => r.cells[1] === max);
  return (
    <figure className="rounded-[14px] border-2 border-ink bg-card p-4">
      <div className="flex h-44 items-end gap-0.5 border-b border-line-strong" role="img" aria-label={`${s.title}. En yüksek: ${s.rows[peak].cells[0]}, ${max}.`}>
        {s.rows.map((r, i) => (
          <div key={i} className="group relative h-full min-w-0 max-w-10 flex-1">
            <span className={cn("pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-paper opacity-0 group-hover:opacity-100", i < 3 && "left-0 translate-x-0", i > s.rows.length - 4 && i > 3 && "left-auto right-0 translate-x-0")} style={{ bottom: `calc(${w(Number(r.cells[1]) * TOP, max)} + 4px)` }}>{r.cells[0]}: {r.cells[1]}</span>
            {i === peak && <span className="absolute inset-x-0 text-center font-mono text-xs font-bold group-hover:opacity-0" style={{ bottom: `calc(${TOP * 100}% + 4px)` }}>{max}</span>}
            <span className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-pine group-hover:bg-accent" style={{ height: w(Number(r.cells[1]) * TOP, max) }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between font-mono text-xs text-muted"><span>{s.rows[0].cells[0]}</span>{s.rows.length > 1 && <span>{s.rows.at(-1)!.cells[0]}</span>}</figcaption>
    </figure>
  );
}

function DataTable({ s }: { s: Section }) {
  const emphasis = s.rows.some((r) => r.strong);
  const label = (r: Row) => s.cols.map((c, i) => `${c.header}: ${formatCell(r.cells[i], c.fmt)}`).join(", ");
  // Kısa metinler (tarih, görev, durum) dar ekranda kırılmaz; tablo yana kayar
  const text = (i: number) => (i === 0 ? "" : s.rows.some((r) => String(r.cells[i] ?? "").length > 26) ? "min-w-56" : "whitespace-nowrap");
  const num = (i: number) => (s.cols[i].fmt === "text" ? text(i) : "text-right font-mono whitespace-nowrap");
  return (
    <Table caption={s.title}>
      <thead><tr>{s.cols.map((c, i) => <Th key={i} className={s.cols[i].fmt === "text" ? undefined : "text-right"}>{c.header}</Th>)}</tr></thead>
      <tbody>
        {s.rows.map((r, k) => (
          <tr key={k} className={r.strong ? "font-bold" : undefined}>
            {r.cells.map((v, i) => (
              <Td key={i} className={cn("py-2.5", num(i), i === 0 && "min-w-44")}>
                {formatCell(v, s.cols[i].fmt)}
                {i === 0 && r.bar && <InlineBar bar={r.bar} soft={emphasis && !r.strong} label={label(r)} />}
              </Td>
            ))}
          </tr>
        ))}
        {s.total && <tr className="bg-paper font-bold">{s.total.map((v, i) => <Td key={i} className={num(i)}>{v === null && s.cols[i].fmt === "text" ? "" : formatCell(v, s.cols[i].fmt)}</Td>)}</tr>}
      </tbody>
    </Table>
  );
}

export function ReportSection({ s, csvHref }: { s: Section; csvHref: string }) {
  return (
    <section aria-labelledby={`b-${s.id}`} className={cn("min-w-0", !s.half && "xl:col-span-2")}>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 id={`b-${s.id}`} className="text-xl font-extrabold">{s.title}</h2>
        <div className="flex flex-wrap items-center gap-4">
          {s.legend && s.rows.length > 0 && <Legend l={s.legend} />}
          {s.rows.length > 0 && <a href={csvHref} className="inline-flex min-h-8 items-center text-sm font-semibold underline" aria-label={`${s.title}: CSV indir`}>CSV</a>}
        </div>
      </div>
      {s.note && <p className="mb-2 text-sm text-ink-soft">{s.note}</p>}
      {!s.rows.length ? <p className="rounded-[14px] border-2 border-dashed border-line-strong p-5 text-sm text-ink-soft">Bu bölüm için henüz veri yok.</p>
        : s.timeline ? <><Columns s={s} /><details className="mt-2 text-sm"><summary className="cursor-pointer underline">Tablo olarak göster</summary><div className="mt-2"><DataTable s={{ ...s, rows: s.rows.map((r) => ({ cells: r.cells })) }} /></div></details></>
        : <DataTable s={s} />}
    </section>
  );
}
