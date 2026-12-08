import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { requireUser } from "@/modules/auth/session";
import { respondInviteAction } from "@/modules/applications/actions";
import { CATEGORY_LABEL } from "@/modules/applications/selection";
import { Journey } from "@/components/journey";
import { Countdown } from "@/components/sketch/countdown";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, StickyNote } from "@/components/ui/card";
import { Stamp } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Katılımcı paneli" };

export default async function ParticipantHome({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "PARTICIPANT");
  const user = await requireUser();
  const [invite, member, nextTraining] = await Promise.all([
    db.participationInvite.findFirst({ where: { eventId, userId: user.id }, include: { application: { select: { category: true } } } }),
    db.teamMember.findFirst({ where: { eventId, userId: user.id }, include: { team: { select: { name: true } } } }),
    db.training.findFirst({ where: { eventId, startsAt: { gt: new Date() }, status: { not: "CANCELLED" } }, orderBy: { startsAt: "asc" } }),
  ]);
  const now = new Date();
  const B = `/panel/e/${eventId}`;

  return (
    <>
      <PageHeader eyebrow={event.name} title={`Merhaba ${user.firstName}!`} description={invite ? `${CATEGORY_LABEL[invite.application.category]} olarak kabul edildin.` : undefined} />

      {invite?.status === "PENDING" && (
        <Card raised className="relative mb-6 border-accent">
          <div className="absolute right-6 top-5"><Stamp>Onay bekliyor</Stamp></div>
          <CardTitle>Katılımını onayla</CardTitle>
          <p className="mt-2 max-w-2xl text-ink-soft">
            Kontenjandaki yerin sana ayrıldı. <strong className="text-ink">{formatDate(invite.deadline, true)}</strong> tarihine kadar onaylamazsan yerin sıradaki yedek adaya geçer.
          </p>
          <div className="mt-3"><Countdown target={invite.deadline.toISOString()} serverNow={now.toISOString()} compact doneText="Süre doldu" /></div>
          <div className="mt-5 flex flex-wrap gap-3">
            <ActionForm action={respondInviteAction.bind(null, eventId)}>
              <input type="hidden" name="answer" value="yes" />
              <SubmitButton variant="accent" size="lg">Katılıyorum</SubmitButton>
            </ActionForm>
            <ActionForm action={respondInviteAction.bind(null, eventId)} confirm="Katılmayacağını onaylıyor musun? Yerin hemen sıradaki yedeğe geçer ve bu işlem geri alınamaz.">
              <input type="hidden" name="answer" value="no" />
              <SubmitButton variant="ghost" size="lg">Katılamayacağım</SubmitButton>
            </ActionForm>
          </div>
        </Card>
      )}
      {invite?.status === "CONFIRMED" && <p className="mb-6 rounded-[12px] border-2 border-pine bg-pine/10 p-3 font-semibold text-pine">✓ Katılımını {formatDate(invite.respondedAt, true)} tarihinde onayladın.</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardTitle as="h2">Sıradaki eğitim</CardTitle>
          {nextTraining ? (
            <>
              <p className="mt-2 text-lg font-semibold">{nextTraining.title}</p>
              <p className="text-sm text-ink-soft">{formatDate(nextTraining.startsAt, true)} · {nextTraining.location ?? "Çevrim içi"}</p>
              <ButtonLink href={`${B}/katilimci/program`} variant="outline" size="sm" className="mt-3">Programın tamamı</ButtonLink>
            </>
          ) : <p className="mt-2 text-sm text-muted">Yaklaşan eğitim yok.</p>}
        </Card>
        <Card>
          <CardTitle as="h2">Takımın</CardTitle>
          {member ? <p className="mt-2 text-lg font-semibold">{member.team.name}</p> : <p className="mt-2 text-sm text-muted">Takımlar yaratıcı girdiler toplandıktan sonra oluşturulacak.</p>}
          <ButtonLink href={`${B}/takim`} variant="outline" size="sm" className="mt-3">Takım sayfası</ButtonLink>
        </Card>
        <StickyNote tilt={2}>
          Jam Pasaportunda her eğitim bir damga. Devam şartını sağlarsan Game Jam’e katılırsın! <a href={`${B}/katilimci/pasaport`} className="underline">Pasaportum →</a>
        </StickyNote>
      </div>
      <div className="mt-8"><Journey phase={event.phase} /></div>
    </>
  );
}
