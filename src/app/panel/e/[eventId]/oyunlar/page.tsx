import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listGamesAdmin } from "@/modules/jam/games";
import { voteStats } from "@/modules/jam/votes";
import { setPublishedAction } from "@/modules/jam/actions";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Oyunlar" };

export default async function GamesAdminPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const [games, votes] = await Promise.all([listGamesAdmin(eventId), voteStats(eventId)]);
  const B = `/panel/e/${eventId}`;
  return (
    <>
      <PageHeader eyebrow={event.name} title="Oyunlar" description="Kesinleşmiş ve açıklaması tamam oyunlar onayınızla yayımlanır; yayımlanan oyunun kalıcı sayfası olur, HTML5 oyunlar izole ortamda tarayıcıda oynanır." />
      <Card>
        <Table caption="Etkinlik oyunları">
          <thead><tr><Th>Oyun</Th><Th>Takım</Th><Th>Sürüm</Th><Th>Jüri</Th><Th>Oy</Th><Th>Yayın</Th><Th /></tr></thead>
          <tbody>
            {games.map((g) => (
              <tr key={g.id}>
                <Td><Link href={`/oyun/${g.slug}`} className="font-semibold underline">{g.title}</Link></Td>
                <Td><Link href={`${B}/takim/oyun?t=${g.teamId}`} className="underline">{g.team.name}</Link></Td>
                <Td className="text-xs">{g.finalSubmission ? <>v{g.finalSubmission.version} kesin{g.finalSubmission.isHtml5 && " · HTML5"}<br />{formatDate(g.finalSubmission.createdAt, true)}</> : <span className="text-muted">{g._count.submissions} sürüm, kesin değil</span>}</Td>
                <Td>{g._count.evaluations}</Td>
                <Td>{g._count.votes}</Td>
                <Td>{g.isPublished ? <Badge tone="pine">Yayında</Badge> : <Badge>Taslak</Badge>}</Td>
                <Td>
                  <ActionForm action={setPublishedAction.bind(null, eventId, g.id, !g.isPublished)} confirm={g.isPublished ? "Oyun yayından kaldırılsın mı?" : undefined}>
                    <SubmitButton size="sm" variant={g.isPublished ? "outline" : "primary"}>{g.isPublished ? "Yayından kaldır" : "Yayımla"}</SubmitButton>
                  </ActionForm>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!games.length && <p className="mt-3 text-sm text-muted">Henüz oyun kaydı yok.</p>}
      </Card>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Card>
          <CardTitle as="h3">Halkın favorisi oyları</CardTitle>
          <ol className="mt-3 flex flex-col gap-1 text-sm">{votes.byGame.map((v) => <li key={v.gameId} className="flex justify-between"><span>{v.title}</span><strong>{v.votes}</strong></li>)}</ol>
          {!votes.byGame.length && <p className="mt-2 text-sm text-muted">Henüz oy yok.</p>}
        </Card>
        <Card>
          <CardTitle as="h3">Kötüye kullanım izleme</CardTitle>
          <p className="mt-2 text-sm">Her hesap tek oy verebilir (veritabanı kısıtı), oy için doğrulanmış e-posta gerekir, hesap ve ağ bazında hız sınırı vardır.</p>
          {votes.suspiciousClusters.length ? (
            <p className="mt-2 text-sm font-semibold text-accent">Aynı ağdan 5+ oy gelen {votes.suspiciousClusters.length} küme var ({votes.suspiciousClusters.join(", ")} oy). IP’ler yalnızca özetlenmiş (HMAC) saklanır.</p>
          ) : <p className="mt-2 text-sm text-muted">Şüpheli küme yok.</p>}
        </Card>
      </div>
      <StickyNote className="mt-6">Ödüller “Jüri ve ödüller” ekranından hesaplanır; sonuç açıklama zamanına kadar galeride gizli kalır.</StickyNote>
    </>
  );
}
