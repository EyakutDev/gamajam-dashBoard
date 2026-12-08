import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { getApplyContext } from "@/modules/applications/public";
import { requestManageLinkAction, submitApplicationAction } from "@/modules/applications/actions";
import { ApplicationForm } from "@/components/application-form";
import { EventThemeScope } from "@/components/event-theme";
import { Doodles } from "@/components/sketch/doodles";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, Eyebrow, StickyNote } from "@/components/ui/card";

export const metadata = { title: "Başvuru formu" };
export const dynamic = "force-dynamic";

async function load(slug: string) {
  try {
    return await getApplyContext(slug);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}

export default async function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await load(slug);
  const { event, open, form, faculties, settings } = ctx;
  return (
    <EventThemeScope theme={event.activeTheme}>
      <div className="grid-paper relative">
        <Doodles seed={`apply-${slug}`} count={5} />
        <div className="relative mx-auto grid max-w-6xl gap-8 px-5 py-12 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <Eyebrow>{event.name}</Eyebrow>
            <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">Başvuru formu</h1>
            <p className="mt-3 max-w-2xl text-ink-soft">
              Formu doldurduktan sonra üniversite e-postana bir doğrulama bağlantısı gelir. Başvurun ancak doğrulandığında değerlendirmeye alınır.
              Son başvuru: <strong className="text-ink">{formatDate(event.applicationEnd, true)}</strong>.
            </p>
            <div className="mt-8 rounded-[14px] border-2 border-ink bg-card p-6 shadow-hard sm:p-8">
              {open ? (
                <ApplicationForm
                  mode="create"
                  action={submitApplicationAction.bind(null, slug)}
                  core={form.core}
                  custom={form.custom}
                  faculties={faculties}
                  domains={settings.selection.allowedEmailDomains}
                  eventId={event.id}
                  submitLabel="Başvurumu gönder"
                />
              ) : (
                <p role="status" className="text-lg">
                  Başvurular şu an kapalı.{" "}
                  {event.applicationStart && event.applicationStart > new Date() ? `Açılış: ${formatDate(event.applicationStart, true)}.` : "Bir sonraki dönemi takipte kal!"}
                </p>
              )}
            </div>
          </div>
          <aside className="flex flex-col gap-6">
            <StickyNote tilt={2}>
              Önceki yıl başvurup yer alamadıysan bu yıl <strong>öncelik puanı</strong> alırsın — aynı e-posta veya öğrenci numarasıyla başvurman yeterli.
            </StickyNote>
            <Card id="yonet">
              <CardTitle as="h2">Başvurumu yönet</CardTitle>
              <p className="mt-2 text-sm text-ink-soft">Başvurunu görmek, güncellemek ya da geri çekmek için e-postana tek kullanımlık olmayan, süreli bir yönetim bağlantısı gönderelim.</p>
              <ActionForm action={requestManageLinkAction.bind(null, slug)} className="mt-4 flex flex-col gap-3" resetOnSuccess>
                <Field name="email" label="Başvurduğun e-posta"><Input name="email" type="email" autoComplete="email" /></Field>
                <SubmitButton variant="outline">Bağlantı gönder</SubmitButton>
              </ActionForm>
            </Card>
          </aside>
        </div>
      </div>
    </EventThemeScope>
  );
}
