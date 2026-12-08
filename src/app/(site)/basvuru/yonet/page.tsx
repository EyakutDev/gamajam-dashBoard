import type { ApplicationStatus } from "@prisma/client";
import { formatDate } from "@/lib/utils";
import { getApplyContext, getManagedApplication } from "@/modules/applications/public";
import { updateApplicationAction, withdrawApplicationAction } from "@/modules/applications/actions";
import { CATEGORY_LABEL } from "@/modules/applications/selection";
import { ApplicationForm } from "@/components/application-form";
import { AuthCard } from "@/components/auth-card";
import { EventThemeScope } from "@/components/event-theme";
import { Doodles } from "@/components/sketch/doodles";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardTitle, Eyebrow } from "@/components/ui/card";
import { Stamp } from "@/components/ui/badge";

export const metadata = { title: "Başvurum", robots: { index: false } };
export const dynamic = "force-dynamic";

const STATUS: Record<ApplicationStatus, { t: string; d: string; tone: "accent" | "pine" | "kraft" | "info" }> = {
  PENDING_VERIFICATION: { t: "Doğrulama bekliyor", d: "E-postandaki bağlantıyla başvurunu doğrula.", tone: "kraft" },
  SUBMITTED: { t: "Değerlendirmede", d: "Başvurun alındı. Organizatörler kriterlere göre puanlıyor; sonuç e-postayla bildirilecek.", tone: "info" },
  ACCEPTED: { t: "Kabul edildi", d: "Tebrikler! Giriş bilgilerin e-postanda. Katılımını panelden onaylamayı unutma.", tone: "pine" },
  WAITLISTED: { t: "Yedek listede", d: "Bir koltuk boşalırsa sıradaki yedek olarak otomatik davet edilirsin.", tone: "kraft" },
  REJECTED: { t: "Bu yıl olmadı", d: "Bu dönem yer alamadın. Gelecek yıl başvurursan öncelik puanı alırsın.", tone: "accent" },
  WITHDRAWN: { t: "Geri çekildi", d: "Bu başvuru artık değerlendirmede değil.", tone: "accent" },
};

export default async function ManagePage({ searchParams }: { searchParams: Promise<{ token?: string; dogrulandi?: string }> }) {
  const { token, dogrulandi } = await searchParams;
  const app = token ? await getManagedApplication(token) : null;
  if (!app || !token) {
    return (
      <AuthCard title="Başvurum" seed="manage">
        <p role="alert" className="text-danger">Bağlantı geçersiz ya da süresi dolmuş. Etkinlik sayfasından yeni bir yönetim bağlantısı isteyebilirsin.</p>
      </AuthCard>
    );
  }
  const st = STATUS[app.status];
  const editable = app.status === "SUBMITTED" && (!app.event.applicationEnd || app.event.applicationEnd > new Date());
  const ctx = editable ? await getApplyContext(app.event.slug).catch(() => null) : null;

  return (
    <EventThemeScope theme={app.event.activeTheme}>
      <div className="grid-paper relative">
        <Doodles seed="manage-app" count={4} />
        <div className="relative mx-auto flex max-w-4xl flex-col gap-6 px-5 py-12">
          {dogrulandi && <p role="status" className="rounded-[12px] border-2 border-pine bg-pine/10 p-4 font-semibold text-pine">✓ E-postan doğrulandı, başvurun değerlendirmeye alındı. Bu sayfanın bağlantısı e-postana da gönderildi.</p>}
          <Card raised className="relative">
            <Eyebrow>{app.event.name}</Eyebrow>
            <h1 className="mt-1 text-4xl font-extrabold">Merhaba {app.firstName}</h1>
            <div className="absolute right-6 top-6"><Stamp tone={st.tone}>{st.t}</Stamp></div>
            <p className="mt-4 max-w-xl text-ink-soft">{st.d}</p>
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted">Kategori</dt><dd className="font-semibold">{CATEGORY_LABEL[app.category]}</dd></div>
              <div><dt className="text-muted">Bölüm</dt><dd className="font-semibold">{app.department.name}, {app.classYear}. sınıf</dd></div>
              <div><dt className="text-muted">Gönderim</dt><dd className="font-semibold">{formatDate(app.submittedAt, true)}</dd></div>
            </dl>
            {app.status === "ACCEPTED" && <ButtonLink href={`/panel/e/${app.eventId}/katilimci`} variant="accent" className="mt-5">Katılımcı paneline git</ButtonLink>}
          </Card>

          {editable && ctx && (
            <Card>
              <CardTitle as="h2">Başvurunu güncelle</CardTitle>
              <p className="mt-1 text-sm text-ink-soft">Son başvuru tarihine ({formatDate(app.event.applicationEnd, true)}) kadar değişiklik yapabilirsin.</p>
              <div className="mt-6">
                <ApplicationForm
                  mode="update"
                  action={updateApplicationAction.bind(null, token)}
                  core={ctx.form.core}
                  custom={ctx.form.custom}
                  faculties={ctx.faculties}
                  domains={ctx.settings.selection.allowedEmailDomains}
                  eventId={app.eventId}
                  submitLabel="Değişiklikleri kaydet"
                  defaults={{
                    firstName: app.firstName, lastName: app.lastName, email: app.email, studentNo: app.studentNo, phone: app.phone,
                    facultyId: app.facultyId, departmentId: app.departmentId, classYear: app.classYear, gpa: app.gpa.toString(), category: app.category,
                    githubUsername: app.githubUsername, portfolioUrl: app.portfolioUrl, experience: app.experience, technologies: app.technologies,
                    motivation: app.motivation, extra: (app.extra as Record<string, unknown>) ?? {},
                    transcript: app.transcriptFile ? { id: app.transcriptFile.id, name: app.transcriptFile.originalName } : null,
                  }}
                />
              </div>
            </Card>
          )}

          {(app.status === "SUBMITTED" || app.status === "WAITLISTED") && (
            <Card>
              <CardTitle as="h2">Başvuruyu geri çek</CardTitle>
              <p className="mt-1 text-sm text-ink-soft">Geri çektiğin başvuru tekrar açılamaz; aynı dönem için yeniden başvuramazsın.</p>
              <ActionForm action={withdrawApplicationAction.bind(null, token)} confirm="Başvurunu geri çekmek istediğine emin misin? Bu işlem geri alınamaz." className="mt-4">
                <SubmitButton variant="danger">Başvurumu geri çek</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </EventThemeScope>
  );
}
