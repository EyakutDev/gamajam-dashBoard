import { redirect } from "next/navigation";
import { getPanelEvent } from "@/modules/panel/context";
import { MAX_BATCH, shareOptions } from "@/modules/media/service";
import { shareMediaAction } from "@/modules/media/actions";
import { MediaFields } from "@/components/media/media-fields";
import { MediaUploads } from "@/components/media/media-uploads";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";

export const metadata = { title: "Galeriye ekle" };

export default async function SharePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await getPanelEvent(eventId);
  if (event.status === "ARCHIVED") redirect(`/panel/e/${eventId}/galeri`);
  const options = await shareOptions(eventId);
  return (
    <>
      <PageHeader eyebrow={event.name} title="Galeriye ekle" description="Fotoğraflardaki konum ve cihaz bilgisi yüklenirken silinir; videolardaki silinmez." />
      <ActionForm action={shareMediaAction.bind(null, eventId)} className="flex max-w-2xl flex-col gap-6">
        <MediaUploads name="fileIds" eventId={eventId} max={MAX_BATCH} />
        <Field name="videoUrl" label="YouTube bağlantısı" hint="Uzun videolar için dosya yerine bağlantı ekle."><Input name="videoUrl" type="url" inputMode="url" placeholder="https://youtu.be/…" /></Field>
        <MediaFields options={options} />
        <div className="flex flex-wrap gap-3" data-share-bar><SubmitButton variant="accent" size="lg">Paylaş</SubmitButton><ButtonLink href={`/panel/e/${eventId}/galeri`} variant="ghost" size="lg">Vazgeç</ButtonLink></div>
      </ActionForm>
    </>
  );
}
