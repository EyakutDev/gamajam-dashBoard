import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { AUTO_HIDE_REPORTS, listAlbums, listReports } from "@/modules/media/service";
import { deleteAlbumAction, resolveReportAction, saveAlbumAction } from "@/modules/media/actions";
import { mediaSrc } from "@/components/media/tile";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Medya moderasyonu" };
const INPUT = "min-h-11 min-w-0 flex-1 rounded-[10px] border-2 border-ink bg-card px-3";

export default async function ModerationPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const [reports, albums] = await Promise.all([listReports(eventId), listAlbums(eventId)]);
  const B = `/panel/e/${eventId}`;
  return (
    <>
      <PageHeader eyebrow={event.name} title="Medya moderasyonu" description={`${AUTO_HIDE_REPORTS} kişinin bildirdiği içerik, sen karar verene kadar kendiliğinden gizlenir.`} actions={<><ButtonLink href={`${B}/galeri?g=gizli`} variant="outline">Gizlenenler</ButtonLink><ButtonLink href={`/duvar/${eventId}`} target="_blank" variant="outline">Büyük ekran duvarı ↗</ButtonLink></>} />
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="sikayet">
          <h2 id="sikayet" className="mb-3 text-2xl font-extrabold">Bekleyen şikâyetler</h2>
          {!reports.length ? <EmptyState title="Bekleyen şikâyet yok">Biri içerik bildirdiğinde bildirim alırsın ve burada görünür.</EmptyState> : (
            <ul className="divide-y-2 divide-line border-y-2 border-line">
              {reports.map((g) => {
                const { media: m, comment: c } = g.rows[0];
                const hidden = (c ?? m).status === "HIDDEN";
                return (
                  <li key={g.key} className="flex flex-wrap gap-4 py-5">
                    <Link href={`${B}/galeri/${m.id}`} className="block size-32 shrink-0 bg-[#1b2c25]">{m.file?.mimeType.startsWith("image/") ? <img src={mediaSrc(m.id, "k")} alt="Bildirilen paylaşım" className="size-full object-cover" /> : <span className="grid size-full place-items-center font-bold text-[#f5eedd]">VİDEO</span>}</Link>
                    <div className="min-w-0 flex-[1_1_260px]">
                      <p className="flex flex-wrap items-center gap-2"><strong>{c ? "Yorum" : "Paylaşım"}: {fullName(c ? c.user : m.uploader)}</strong><Badge tone="accent">{g.rows.length} şikâyet</Badge>{hidden && <Badge tone="danger">Şu an gizli</Badge>}</p>
                      <p className="mt-1 [overflow-wrap:anywhere]">{c ? `“${c.body}”` : (m.caption ?? "Açıklama yok")}</p>
                      <ul className="mt-2 text-sm text-ink-soft">{g.rows.map((r) => <li key={r.id} className="[overflow-wrap:anywhere]">{fullName(r.reporter)}, {formatDate(r.createdAt, true)}: {r.reason}</li>)}</ul>
                      <ActionForm action={resolveReportAction.bind(null, eventId, g.key)} className="mt-3">
                        <div className="flex flex-wrap gap-2"><SubmitButton size="sm" variant="danger" name="decision" value="HIDE">Gizle</SubmitButton><SubmitButton size="sm" variant="outline" name="decision" value="KEEP">Sorun yok, yayında kalsın</SubmitButton></div>
                      </ActionForm>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section aria-labelledby="albumler">
          <h2 id="albumler" className="mb-3 text-2xl font-extrabold">Albümler</h2>
          <ul className="flex flex-col gap-4">
            {albums.map((a) => (
              <li key={a.id} className="border-b-2 border-line pb-4">
                <ActionForm action={saveAlbumAction.bind(null, eventId, a.id)}><div className="flex gap-2"><input name="title" defaultValue={a.title} maxLength={80} aria-label={`${a.title} albümünün adı`} className={INPUT} /><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></div></ActionForm>
                <div className="mt-2 flex items-center justify-between text-sm"><Link href={`${B}/galeri?album=${a.id}`} className="underline">{a._count.items} paylaşım</Link><ActionForm action={deleteAlbumAction.bind(null, eventId, a.id)} confirm={`“${a.title}” albümü silinsin mi? İçindeki paylaşımlar galeride kalır.`}><button type="submit" className="min-h-9 underline">Sil</button></ActionForm></div>
              </li>
            ))}
          </ul>
          {event.status !== "ARCHIVED" && <ActionForm action={saveAlbumAction.bind(null, eventId, undefined)} resetOnSuccess className="mt-4"><div className="flex gap-2"><input name="title" maxLength={80} aria-label="Yeni albüm adı" placeholder="Yeni albüm adı" className={INPUT} /><SubmitButton>Ekle</SubmitButton></div></ActionForm>}
        </section>
      </div>
    </>
  );
}
