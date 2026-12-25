import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { getApplyContext, VERIFY_HOURS } from "@/modules/applications/public";
import { readStory } from "@/modules/story/content";
import { checkApplicationAction, requestManageLinkAction, submitApplicationAction } from "@/modules/applications/actions";
import { StoryApply } from "@/components/story/story-apply";
import { EventThemeScope } from "@/components/event-theme";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";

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
  const [ctx, jar] = await Promise.all([load(slug), cookies()]);
  const { event, open, form, faculties, settings } = ctx;
  const story = readStory(event.activeTheme?.story);
  return (
    <EventThemeScope theme={event.activeTheme}>
      {open ? (
        <StoryApply
          story={story}
          initialView={story.enabled && jar.get("gj_view")?.value !== "classic" ? "story" : "classic"}
          vars={{ town: story.town, eventName: event.name, programmers: event.quotaProgrammer, designers: event.quotaDesigner, deadline: event.applicationEnd ? formatDate(event.applicationEnd, true) : "duyurulacak", hours: VERIFY_HOURS }}
          action={submitApplicationAction.bind(null, slug)}
          check={checkApplicationAction.bind(null, slug)}
          core={form.core}
          custom={form.custom}
          faculties={faculties}
          domains={settings.selection.allowedEmailDomains}
          eventId={event.id}
          eventHref={`/etkinlik/${slug}`}
        />
      ) : (
        <div className="mx-auto max-w-4xl px-5 pt-12">
          <h1 className="text-4xl font-extrabold sm:text-5xl">Başvurular kapalı</h1>
          <p role="status" className="mt-3 text-lg">
            {event.applicationStart && event.applicationStart > new Date() ? `Açılış: ${formatDate(event.applicationStart, true)}.` : `${event.name} için başvuru alınmıyor.`}
          </p>
        </div>
      )}
      <div className="mx-auto grid max-w-4xl gap-6 px-5 py-10 sm:grid-cols-2">
        <section id="yonet">
          <h2 className="text-2xl font-extrabold">Başvurumu yönet</h2>
          <p className="mt-2 text-sm text-ink-soft">Başvurunu görmek, güncellemek ya da geri çekmek için e-postana süreli bir bağlantı gönderelim.</p>
          <ActionForm action={requestManageLinkAction.bind(null, slug)} className="mt-4 flex flex-col gap-3" resetOnSuccess>
            <Field name="manageEmail" label="Başvurduğun e-posta"><Input id="manageEmail" name="email" type="email" autoComplete="email" /></Field>
            <SubmitButton variant="outline" className="self-start">Bağlantı gönder</SubmitButton>
          </ActionForm>
        </section>
        <section>
          <h2 className="text-2xl font-extrabold">Geçen yıl da başvurduysan</h2>
          <p className="mt-2 text-sm text-ink-soft">Yer alamadıysan bu yıl öncelik puanı alırsın. Aynı e-posta ya da öğrenci numarasıyla başvurman yeterli.</p>
        </section>
      </div>
    </EventThemeScope>
  );
}
