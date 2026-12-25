import { Table, Td, Th } from "@/components/ui/table";
import { cn, formatMoney } from "@/lib/utils";
import { SOURCE_HINT } from "@/modules/organization/defaults";
import type { CategoryReport, Totals } from "@/modules/organization/logic";

const tl = (c: number) => formatMoney(c / 100);
const pct = (v: number, of: number) => (of > 0 ? (v / of) * 100 : 0);

/** Plana karşı çubuk: koyu gerçekleşen, açık bekleyen. Plan aşılırsa çubuk dolar ve plan çizgiyle işaretlenir. */
function PlanBar({ c, name }: { c: { planned: number; actual: number; pending: number }; name: string }) {
  const used = c.actual + c.pending;
  const scale = Math.max(c.planned, used);
  if (!c.planned) return null; // plan yoksa oran da yok
  const text = `${name}: gerçekleşen ${tl(c.actual)}, bekleyen ${tl(c.pending)}, plan ${tl(c.planned)}`;
  return (
    <div role="img" aria-label={text} title={text} className="relative mt-2 flex h-2.5 w-full min-w-40 gap-0.5 rounded-[4px] bg-line">
      {c.actual > 0 && <span className="h-full rounded-[4px] bg-pine" style={{ width: `${pct(c.actual, scale)}%` }} />}
      {c.pending > 0 && <span className="h-full rounded-[4px] bg-pine-soft" style={{ width: `${pct(c.pending, scale)}%` }} />}
      {used > c.planned && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${pct(c.planned, scale)}%` }} />}
    </div>
  );
}

export function PlanLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] bg-pine" /> Gerçekleşen</li>
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] bg-pine-soft" /> Bekleyen</li>
      <li className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-[3px] border border-line-strong bg-line" /> Plandan kalan</li>
      <li className="flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-ink" /> Plan aşıldıysa plan sınırı</li>
    </ul>
  );
}

export function CategoryTable({ caption, rows, total, leftLabel }: { caption: string; rows: CategoryReport[]; total: Totals; leftLabel: string }) {
  const num = "text-right font-mono whitespace-nowrap";
  return (
    <Table caption={caption}>
      <thead><tr><Th>Kategori</Th><Th className="text-right">Plan</Th><Th className="text-right">Gerçekleşen</Th><Th className="text-right">Bekleyen</Th><Th className="text-right">{leftLabel}</Th></tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <Td className="min-w-52 sm:w-2/5">
              <strong>{c.name}</strong>
              {c.over && <span className="ml-2 text-xs font-semibold text-danger">⚠ Plan aşıldı</span>}
              {c.source && <span className="block text-xs text-muted">{SOURCE_HINT[c.source]}</span>}
              <PlanBar name={c.name} c={{ planned: c.plannedCents, actual: c.actual, pending: c.pending }} />
            </Td>
            <Td className={num}>{c.plannedCents ? tl(c.plannedCents) : "—"}</Td>
            <Td className={num}>{tl(c.actual)}</Td>
            <Td className={num}>{c.pending ? tl(c.pending) : "—"}</Td>
            <Td className={cn(num, c.over && "font-bold text-danger")}>{c.plannedCents ? tl(c.remaining) : "—"}</Td>
          </tr>
        ))}
        <tr className="bg-paper font-bold">
          <Td>Toplam</Td>
          <Td className={num}>{tl(total.planned)}</Td>
          <Td className={num}>{tl(total.actual)}</Td>
          <Td className={num}>{tl(total.pending)}</Td>
          <Td className={num}>{tl(total.remaining)}</Td>
        </tr>
      </tbody>
    </Table>
  );
}
