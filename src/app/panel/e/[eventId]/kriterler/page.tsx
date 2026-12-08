import { db } from "@/lib/db";
import { requirePanelRole } from "@/modules/panel/context";
import { saveCriteriaAction } from "@/modules/applications/actions";
import { CriteriaEditor } from "@/components/criteria-editor";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";

export const metadata = { title: "Değerlendirme kriterleri" };

export default async function CriteriaPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const [criteria, juryLocked] = await Promise.all([
    db.criterion.findMany({ where: { eventId, isActive: true }, orderBy: { order: "asc" } }),
    db.juryEvaluation.count({ where: { game: { eventId }, status: "SUBMITTED" } }),
  ]);
  const rows = (scope: "APPLICATION" | "JURY") =>
    criteria.filter((c) => c.scope === scope).map((c) => ({ id: c.id, name: c.name, description: c.description ?? "", weight: String(Number(c.weight)), minScore: c.minScore, maxScore: c.maxScore }));
  return (
    <>
      <PageHeader eyebrow="Seçim ve jüri" title="Değerlendirme kriterleri" description="Kriter adları, ağırlıkları ve puan aralıkları bu etkinliğe özeldir. Ağırlıkların toplamı tam olarak 1 olmalıdır. Puan verilmiş bir kriter silinirse geçmiş puanlar korunur, kriter pasifleşir." />
      <div className="flex flex-col gap-6">
        <Card>
          <CardTitle>Başvuru değerlendirme kriterleri</CardTitle>
          <div className="mt-4"><CriteriaEditor key={rows("APPLICATION").map((r) => r.id + r.weight).join()} action={saveCriteriaAction.bind(null, eventId, "APPLICATION")} initial={rows("APPLICATION")} /></div>
        </Card>
        <Card>
          <CardTitle>Jüri kriterleri</CardTitle>
          <div className="mt-4">
            <CriteriaEditor key={rows("JURY").map((r) => r.id + r.weight).join()} action={saveCriteriaAction.bind(null, eventId, "JURY")} initial={rows("JURY")} locked={juryLocked ? `${juryLocked} onaylanmış jüri değerlendirmesi var; kriterler kilitli.` : undefined} />
          </div>
        </Card>
      </div>
    </>
  );
}
