import { formatDate } from "@/lib/utils";
import { getPanelEvent } from "@/modules/panel/context";
import { feed, ROLE_LABEL } from "@/modules/announce/service";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge, Stamp } from "@/components/ui/badge";

export const metadata = { title: "Duyuru panosu" };
export const dynamic = "force-dynamic";

/** Panoyu açmak, buradaki duyuruların bildirimlerini okundu olarak işaretler. */
export default async function AnnouncementBoard({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event, has } = await getPanelEvent(eventId);
  const items = await feed(eventId);
  return (
    <>
      <PageHeader eyebrow={event.name} title="Duyuru panosu" description="Etkinlikten sana yönelik tüm duyurular." />
      {!items.length ? <EmptyState title="Duyuru yok">Yeni duyurular burada ve bildirimlerinde görünür.</EmptyState> : (
        <ol className="flex max-w-3xl flex-col gap-4">
          {items.map((a, i) => (
            <li key={a.id} id={`d-${a.id}`} className="scroll-mt-24">
              <Card className={`relative ${a.pinned ? "border-accent" : ""} ${i % 2 ? "rotate-[0.3deg]" : "-rotate-[0.3deg]"}`}>
                {a.isNew && <div className="absolute -right-2 -top-3"><Stamp tilt={6}>Yeni</Stamp></div>}
                <p className="font-mono text-xs text-muted">{formatDate(a.publishAt, true)}{a.pinned && " · sabitlendi"}</p>
                <h2 className="mt-1 font-heading text-2xl font-extrabold">{a.title}</h2>
                {has("ORGANIZER") && <p className="mt-1"><Badge className="whitespace-normal">{a.audience.length ? a.audience.map((r) => ROLE_LABEL[r]).join(", ") : "Herkes"}</Badge></p>}
                <p className="mt-3 whitespace-pre-line">{a.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
