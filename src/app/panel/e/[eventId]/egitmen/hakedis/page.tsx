import type { PayoutStatus } from "@prisma/client";
import { formatDate, formatMoney } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { myPayouts } from "@/modules/camp/payouts";
import { EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Hakedişim" };

const PS: Record<PayoutStatus, [string, Tone]> = { PENDING: ["Onay bekliyor", "kraft"], APPROVED: ["Onaylandı", "info"], PAID: ["Ödendi", "pine"] };

export default async function MyPayoutsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "INSTRUCTOR", "ASSISTANT");
  const { items, total, pending, approved, paid } = await myPayouts(eventId);
  return (
    <>
      <PageHeader eyebrow="Eğitmen" title="Hakedişim" description="Tutar, eğitimin onaylanan gerçek süresi ile o andaki saatlik ücretinizden hesaplanır ve sabitlenir. Bir hata görürseniz organizatöre bildirin; düzeltmeler gerekçesiyle burada görünür." />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Toplam" value={formatMoney(total)} />
        <Stat label="Onay bekliyor" value={formatMoney(pending)} tone="kraft" />
        <Stat label="Onaylandı" value={formatMoney(approved)} />
        <Stat label="Ödendi" value={formatMoney(paid)} tone="pine" />
      </div>
      {items.length === 0 ? <EmptyState title="Henüz hakediş yok">Eğitimin süresi organizatörce onaylanınca burada görünür.</EmptyState> : (
        <Table caption="Hakedişlerim">
          <thead><tr><Th>Eğitim</Th><Th>Planlanan</Th><Th>Onaylanan</Th><Th>Saatlik</Th><Th>Tutar</Th><Th>Durum</Th></tr></thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <Td><strong>{p.training.title}</strong><div className="text-xs text-muted">{formatDate(p.training.startsAt)}</div>
                  {p.adjustments.map((a, i) => <div key={i} className="mt-1 text-xs text-kraft">Düzeltme: {a.oldMinutes}→{a.newMinutes} dk · “{a.reason}” · {formatDate(a.createdAt)}</div>)}
                </Td>
                <Td className="font-mono">{p.training.plannedMinutes} dk</Td>
                <Td className="font-mono">{p.approvedMinutes} dk</Td>
                <Td className="font-mono whitespace-nowrap">{formatMoney(p.hourlyRate.toString())}</Td>
                <Td className="font-mono font-bold whitespace-nowrap">{formatMoney(p.amount.toString())}</Td>
                <Td><Badge tone={PS[p.status][1]}>{PS[p.status][0]}</Badge>{p.paidAt && <div className="mt-1 text-xs text-muted">{formatDate(p.paidAt)}</div>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
