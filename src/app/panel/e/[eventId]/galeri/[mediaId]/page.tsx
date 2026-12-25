import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { formatDate, fullName } from "@/lib/utils";
import { getPanelEvent } from "@/modules/panel/context";
import { mediaDetail, shareOptions } from "@/modules/media/service";
import { commentAction, deleteCommentAction, deleteMediaAction, editMediaAction, reportAction, setHiddenAction, untagMeAction } from "@/modules/media/actions";
import { LikeButton } from "@/components/media/like-button";
import { MediaFields } from "@/components/media/media-fields";
import { MediaFull } from "@/components/media/public-photos";
import { ActionForm, Field, SubmitButton, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Paylaşım" };
const SUM = "cursor-pointer py-3 font-semibold";

export default async function MediaPage({ params }: { params: Promise<{ eventId: string; mediaId: string }> }) {
  const { eventId, mediaId } = await params;
  const { event } = await getPanelEvent(eventId);
  const m = await mediaDetail(eventId, mediaId).catch((e) => { if (e instanceof AppError) notFound(); throw e; });
  const canEdit = m.mine || m.organizer;
  const options = canEdit ? await shareOptions(eventId) : null;
  const B = `/panel/e/${eventId}/galeri`;
  const tagged = m.tags.some((t) => t.user?.id === m.user.id);
  const open = event.status !== "ARCHIVED";
  return (
    <>
      <nav aria-label="Galeride gezin" className="mb-4 flex flex-wrap items-center gap-5 font-semibold">
        <Link href={B} className="mr-auto underline">Galeriye dön</Link>
        {m.newer && <Link href={`${B}/${m.newer}`} className="underline">← Daha yeni</Link>}
        {m.older && <Link href={`${B}/${m.older}`} className="underline">Daha eski →</Link>}
      </nav>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <h1 className="sr-only">{m.caption ?? "Paylaşım"}</h1>
          <div className="bg-[#14211c]"><MediaFull m={m.card} /></div>
          {m.caption && <p className="mt-4 whitespace-pre-line text-xl leading-snug">{m.caption}</p>}
          <p className="mt-2 text-sm text-ink-soft">{fullName(m.uploader)}, {formatDate(m.createdAt, true)}{m.album && <> · <Link href={`${B}?album=${m.albumId}`} className="underline">{m.album.title}</Link></>}</p>
          {m.tags.length > 0 && <p className="mt-2 text-sm">Etiketlenenler: {m.tags.map((t) => t.team?.name ?? (t.user && fullName(t.user))).join(", ")}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <LikeButton id={m.id} liked={m.liked} count={m.likes} />
            <Badge tone={m.visibility === "PUBLIC" ? "info" : "neutral"}>{m.visibility === "PUBLIC" ? "Herkese açık" : "Etkinliğe özel"}</Badge>
            {m.status === "HIDDEN" && <Badge tone="danger">Gizlendi</Badge>}
          </div>
          {m.status === "HIDDEN" && <p className="mt-3 text-sm">{m.organizer ? "Bu paylaşımı yalnızca yükleyen ve organizatörler görüyor." : "Paylaşımın incelemede ya da organizatör tarafından gizlendi. Şu an senden başka katılımcı göremiyor."}</p>}

          <div className="mt-6 divide-y-2 divide-line border-y-2 border-line">
            {tagged && <ActionForm action={untagMeAction.bind(null, eventId, m.id)} className="py-3"><SubmitButton size="sm" variant="outline">Etiketimi kaldır</SubmitButton></ActionForm>}
            {canEdit && options && (
              <details>
                <summary className={SUM}>Düzenle</summary>
                <ActionForm action={editMediaAction.bind(null, m.id)} className="flex max-w-xl flex-col gap-5 pb-5">
                  <MediaFields options={options} canPublish={m.mine || m.visibility === "PUBLIC"} initial={{ caption: m.caption, albumId: m.albumId, visibility: m.visibility, tags: m.tags.map((t) => (t.team ?? t.user)!.id) }} />
                  <div><SubmitButton>Kaydet</SubmitButton></div>
                </ActionForm>
              </details>
            )}
            {!m.mine && (
              <details>
                <summary className={SUM}>Bildir</summary>
                <ActionForm action={reportAction.bind(null, eventId, m.id)} resetOnSuccess className="flex max-w-xl flex-col gap-3 pb-5">
                  <Field name="reason" label="Sorun nedir?" hint="Uygunsuz içerik ya da izinsiz paylaşım. Adını yalnızca organizatörler görür."><Textarea name="reason" maxLength={500} className="min-h-20" /></Field>
                  <div><SubmitButton>Gönder</SubmitButton></div>
                </ActionForm>
              </details>
            )}
            {canEdit && (
              <div className="flex flex-wrap gap-3 py-3">
                {m.organizer && <ActionForm action={setHiddenAction.bind(null, eventId, m.id, m.status !== "HIDDEN")}><SubmitButton size="sm" variant="outline">{m.status === "HIDDEN" ? "Yeniden göster" : "Gizle"}</SubmitButton></ActionForm>}
                <ActionForm action={deleteMediaAction.bind(null, eventId, m.id)} confirm="Paylaşım, yorumları ve dosyasıyla birlikte kalıcı olarak silinsin mi?"><SubmitButton size="sm" variant="danger">Sil</SubmitButton></ActionForm>
              </div>
            )}
          </div>
        </div>

        <section aria-labelledby="yorumlar">
          <h2 id="yorumlar" className="text-2xl font-extrabold">Yorumlar</h2>
          <ol className="mt-3 divide-y-2 divide-line">
            {m.comments.map((c) => (
              <li key={c.id} className="py-3">
                <p className="text-sm text-ink-soft"><strong className="text-ink">{fullName(c.user)}</strong> {formatDate(c.createdAt, true)}{c.status === "HIDDEN" && <Badge tone="danger" className="ml-2">Gizlendi</Badge>}</p>
                <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{c.body}</p>
                <div className="mt-1 flex flex-wrap gap-4 text-sm">
                  {(c.user.id === m.user.id || m.organizer) && <ActionForm action={deleteCommentAction.bind(null, eventId, c.id)} confirm="Yorum silinsin mi?"><button type="submit" className="min-h-9 underline">Sil</button></ActionForm>}
                  {c.user.id !== m.user.id && c.status === "VISIBLE" && (
                    <details className="min-w-0 open:w-full">
                      <summary className="min-h-9 cursor-pointer py-2 underline">Bildir</summary>
                      <ActionForm action={reportAction.bind(null, eventId, m.id)} resetOnSuccess className="flex flex-col gap-2">
                        <input type="hidden" name="commentId" value={c.id} />
                        <label className="flex flex-col gap-1 font-semibold">Sorun nedir?<textarea name="reason" maxLength={500} className="min-h-16 rounded-[10px] border-2 border-ink bg-card px-3 py-2 font-normal" /></label>
                        <div><SubmitButton size="sm">Gönder</SubmitButton></div>
                      </ActionForm>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!m.comments.length && <p className="text-ink-soft">Henüz yorum yok.</p>}
          {open && (
            <ActionForm action={commentAction.bind(null, m.id)} resetOnSuccess className="mt-4 flex flex-col gap-3">
              <Field name="body" label="Yorum yaz"><Textarea name="body" maxLength={500} className="min-h-20" /></Field>
              <div><SubmitButton>Gönder</SubmitButton></div>
            </ActionForm>
          )}
        </section>
      </div>
    </>
  );
}
