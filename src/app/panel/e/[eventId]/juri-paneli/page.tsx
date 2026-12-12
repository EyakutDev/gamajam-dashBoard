import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { jurorGames } from "@/modules/jam/jury";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Jüri değerlendirmesi" };

export default async function JurorHome({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "JURY");
  const { rows, done, total } = await jurorGames(eventId);
  return (
    <>
      <PageHeader eyebrow={event.name} title="Değerlendirme" description={`Kesinleşmiş ${total} oyunun ${done} tanesini onayladınız. Taslaklarınızı istediğiniz zaman güncelleyebilirsiniz; onayladığınız değerlendirme kilitlenir.`} />
      {!rows.length ? <EmptyState title="Değerlendirilecek oyun yok">Takımlar teslimlerini kesinleştirdiğinde oyunlar burada listelenir.</EmptyState> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((g) => (
            <Link key={g.id} href={`/panel/e/${eventId}/juri-paneli/${g.id}`} className="group">
              <Card className="h-full transition-transform group-hover:-rotate-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-heading text-xl font-extrabold">{g.title}</p>
                  {g.mine?.status === "SUBMITTED" ? <Badge tone="pine">Onaylandı</Badge> : g.mine ? <Badge tone="kraft">Taslak</Badge> : <Badge tone="danger">Bekliyor</Badge>}
                </div>
                <p className="text-sm text-muted">{g.team.name}{g.genre && ` · ${g.genre}`}{g.finalSubmission?.isHtml5 && " · tarayıcıda oynanır"}</p>
                {g.mine?.total != null && <p className="mt-2 font-mono text-sm">Toplam: {Number(g.mine.total).toFixed(1)} / 100</p>}
                {g.mine && <p className="mt-1 text-xs text-muted">Son kayıt {formatDate(g.mine.updatedAt, true)}</p>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
