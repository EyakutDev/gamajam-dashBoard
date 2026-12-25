import { db } from "@/lib/db";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { readSettings } from "@/modules/events/settings";
import { getFormConfig, CORE_OPTIONAL, type CoreKey } from "@/modules/applications/form-fields";
import {
  addCustomFieldAction, addFaqAction, deleteFaqAction, saveCoreFieldsAction, toggleCustomFieldAction, updateBasicsAction, updateSettingsAction,
} from "@/modules/events/actions";
import { EventBasicsFields } from "@/components/event-basics-form";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Etkinlik ayarları" };

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-[12px] border-2 border-line-strong p-4">
      <legend className="px-2 font-heading text-lg font-extrabold">{title}</legend>
      {desc && <p className="mb-3 text-sm text-ink-soft">{desc}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ yeni?: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const s = readSettings(event.settings);
  const [form, faqs] = await Promise.all([getFormConfig(eventId), db.faq.findMany({ where: { eventId }, orderBy: { order: "asc" } })]);
  const { yeni } = await searchParams;
  const locked = event.status === "ARCHIVED";
  const creative = (k: string) => s.creative.fields.find((f) => f.kind === k);

  return (
    <>
      <PageHeader eyebrow="Yapılandırma" title="Etkinlik ayarları" description="Kontenjan, öncelik, devam eşiği, takım kuralları, yaratıcı girdiler ve diğer tüm iş kuralları buradan yönetilir; kodda sabit değer yoktur." />
      {yeni && <p role="status" className="mb-6 rounded-[12px] border-2 border-pine bg-pine/10 px-4 py-3 text-sm font-semibold text-pine">Etkinlik taslak olarak oluşturuldu. Ayarları gözden geçirip yayınlayabilirsiniz.</p>}
      {locked && <p className="mb-6 rounded-[12px] border-2 border-kraft bg-kraft/15 px-4 py-3 text-sm">Bu etkinlik arşivlendi; ayarlar salt okunur.</p>}

      <Card className="mb-6">
        <CardTitle>Temel bilgiler ve takvim</CardTitle>
        <ActionForm action={updateBasicsAction.bind(null, eventId)} className="mt-4 flex flex-col gap-4">
          <EventBasicsFields e={event} />
          <SubmitButton className="self-start" variant="accent">Kaydet</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="mb-6">
        <CardTitle>İş kuralları</CardTitle>
        <ActionForm action={updateSettingsAction.bind(null, eventId)} className="mt-4 flex flex-col gap-5">
          <Section title="Seçim ve kabul" desc="Öncelikli sınıflar ve önceki yıllarda reddedilenler puanlamada ek puan alır.">
            <Field name="selection.priorityClassYears" label="Öncelikli sınıflar" hint="Virgülle: 2,3"><Input name="selection.priorityClassYears" defaultValue={s.selection.priorityClassYears.join(",")} /></Field>
            <Field name="selection.classYearBonus" label="Sınıf önceliği ek puanı"><Input name="selection.classYearBonus" type="number" step="0.5" defaultValue={s.selection.classYearBonus} /></Field>
            <Field name="selection.previouslyRejectedBonus" label="Önceki ret ek puanı"><Input name="selection.previouslyRejectedBonus" type="number" step="0.5" defaultValue={s.selection.previouslyRejectedBonus} /></Field>
            <Field name="selection.reserveCount" label="Yedek liste uzunluğu (kategori başına)"><Input name="selection.reserveCount" type="number" defaultValue={s.selection.reserveCount} /></Field>
            <Field name="selection.confirmationDays" label="Katılım onayı süresi (gün)"><Input name="selection.confirmationDays" type="number" defaultValue={s.selection.confirmationDays} /></Field>
            <Field name="selection.acceptanceMethod" label="Kabul sonrası hesap">
              <Select name="selection.acceptanceMethod" defaultValue={s.selection.acceptanceMethod}>
                <option value="ACTIVATION_LINK">Süreli aktivasyon bağlantısı</option>
                <option value="TEMP_PASSWORD">Tek kullanımlık geçici şifre</option>
              </Select>
            </Field>
            <Field name="selection.allowedEmailDomains" label="İzinli e-posta alan adları" hint="Virgülle ayırın"><Input name="selection.allowedEmailDomains" defaultValue={s.selection.allowedEmailDomains.join(",")} /></Field>
            <Field name="selection.studentNoPattern" label="Öğrenci no deseni (regex)"><Input name="selection.studentNoPattern" defaultValue={s.selection.studentNoPattern} /></Field>
            <Field name="selection.minGpa" label="Asgari not ortalaması"><Input name="selection.minGpa" type="number" step="0.01" defaultValue={s.selection.minGpa} /></Field>
          </Section>
          <Section title="Yoklama ve devam">
            <Field name="attendance.threshold" label="Devam koşulu (%)"><Input name="attendance.threshold" type="number" defaultValue={s.attendance.threshold} /></Field>
            <Field name="attendance.warnBelow" label="Uyarı eşiği (%)"><Input name="attendance.warnBelow" type="number" defaultValue={s.attendance.warnBelow} /></Field>
            <Field name="attendance.lateAfterMinutes" label="Geç sayılma (dk)"><Input name="attendance.lateAfterMinutes" type="number" defaultValue={s.attendance.lateAfterMinutes} /></Field>
            <Field name="attendance.lateWeight" label="Geç katılım ağırlığı (0–1)"><Input name="attendance.lateWeight" type="number" step="0.1" defaultValue={s.attendance.lateWeight} /></Field>
            <Field name="attendance.qrValiditySeconds" label="QR geçerlilik süresi (sn)"><Input name="attendance.qrValiditySeconds" type="number" defaultValue={s.attendance.qrValiditySeconds} /></Field>
            <div className="flex items-end"><Checkbox name="attendance.excusedCountsAsPresent" label="Mazeretli devamsızlık katılım sayılır" defaultChecked={s.attendance.excusedCountsAsPresent} /></div>
          </Section>
          <Section title="Takım kuralları" desc="Örnek: 8 takım, her takımda 2 programcı + 1 tasarımcı.">
            <Field name="teams.teamCount" label="Takım sayısı"><Input name="teams.teamCount" type="number" defaultValue={s.teams.teamCount} /></Field>
            <Field name="teams.programmersPerTeam" label="Takım başına programcı"><Input name="teams.programmersPerTeam" type="number" defaultValue={s.teams.programmersPerTeam} /></Field>
            <Field name="teams.designersPerTeam" label="Takım başına tasarımcı"><Input name="teams.designersPerTeam" type="number" defaultValue={s.teams.designersPerTeam} /></Field>
          </Section>
          <Section title="Yaratıcı girdiler" desc="Katılımcıdan istenen girdi türleri ve sayıları.">
            {(["CONCEPT", "COLOR", "SENTENCE"] as const).map((k) => (
              <div key={k} className="grid grid-cols-[1fr_80px] gap-2">
                <Field name={`creative.${k}.label`} label={`${k === "CONCEPT" ? "Kavram" : k === "COLOR" ? "Renk" : "Cümle"} etiketi`}><Input name={`creative.${k}.label`} defaultValue={creative(k)?.label} /></Field>
                <Field name={`creative.${k}.count`} label="Adet"><Input name={`creative.${k}.count`} type="number" min={0} max={5} defaultValue={creative(k)?.count ?? 0} /></Field>
              </div>
            ))}
            <Field name="creative.deadline" label="Girdi son tarihi"><Input name="creative.deadline" type="datetime-local" defaultValue={toLocalInput(s.creative.deadline)} /></Field>
          </Section>
          <Section title="Game Jam, jüri ve oylama">
            <Field name="jam.maxBuildSizeMb" label="Azami oyun dosyası (MB)"><Input name="jam.maxBuildSizeMb" type="number" defaultValue={s.jam.maxBuildSizeMb} /></Field>
            <Field name="jury.tieBreak" label="Eşitlik kuralı">
              <Select name="jury.tieBreak" defaultValue={s.jury.tieBreak}>
                <option value="FIRST_CRITERION">İlk (en önemli) kriter puanı</option>
                <option value="PUBLIC_VOTES">Halk oyu sayısı</option>
                <option value="EARLIEST_FINAL">Önce kesinleştiren takım</option>
              </Select>
            </Field>
            <div className="flex items-end"><Checkbox name="voting.enabled" label="Halkın favorisi oylaması açık" defaultChecked={s.voting.enabled} /></div>
            <Field name="voting.startsAt" label="Oylama başlangıcı"><Input name="voting.startsAt" type="datetime-local" defaultValue={toLocalInput(s.voting.startsAt)} /></Field>
            <Field name="voting.endsAt" label="Oylama bitişi"><Input name="voting.endsAt" type="datetime-local" defaultValue={toLocalInput(s.voting.endsAt)} /></Field>
          </Section>
          <Section title="Hatırlatmalar" desc="Zamanlanmış iş bu sürelere göre uygulama içi bildirim (ve isteğe bağlı e-posta) gönderir; her hatırlatma kişi başına bir kez gider.">
            <Field name="reminders.applicationHoursBefore" label="Başvuru kapanışından önce (saat)" hint="E-postasını doğrulamamış adaylara"><Input name="reminders.applicationHoursBefore" type="number" min={0} max={168} defaultValue={s.reminders.applicationHoursBefore} /></Field>
            <Field name="reminders.trainingHoursBefore" label="Eğitimden önce (saat)"><Input name="reminders.trainingHoursBefore" type="number" min={0} max={168} defaultValue={s.reminders.trainingHoursBefore} /></Field>
            <Field name="reminders.submissionHoursBefore" label="Teslim bitişinden önce (saat)" hint="Kesinleştirmemiş takımlara"><Input name="reminders.submissionHoursBefore" type="number" min={0} max={72} defaultValue={s.reminders.submissionHoursBefore} /></Field>
            <Field name="reminders.taskHoursBefore" label="Organizatör görevinden önce (saat)" hint="Görevin sorumlusuna"><Input name="reminders.taskHoursBefore" type="number" min={0} max={168} defaultValue={s.reminders.taskHoursBefore} /></Field>
            <div className="flex items-end"><Checkbox name="reminders.juryDaily" label="Eksik jüri değerlendirmesine günlük hatırlatma" defaultChecked={s.reminders.juryDaily} /></div>
            <div className="flex items-end"><Checkbox name="reminders.email" label="Hatırlatmaları e-postayla da gönder" defaultChecked={s.reminders.email} /></div>
            <p className="self-end text-xs text-muted">0 saat = o hatırlatma kapalı.</p>
          </Section>
          <Section title="Sertifika, depolama ve entegrasyon">
            <Checkbox name="certificates.autoIssue" label="Sonuçlar açıklanınca belgeler otomatik düzenlensin" defaultChecked={s.certificates.autoIssue} />
            <Checkbox name="certificates.participantRequiresAttendance" label="Katılım belgesi için devam koşulu gerekir" defaultChecked={s.certificates.participantRequiresAttendance} />
            <Checkbox name="certificates.participantRequiresSubmission" label="Katılım belgesi için oyun teslimi gerekir" defaultChecked={s.certificates.participantRequiresSubmission} />
            <Field name="storage.userQuotaMb" label="Kişi başı depolama kotası (MB)"><Input name="storage.userQuotaMb" type="number" defaultValue={s.storage.userQuotaMb} /></Field>
            <Field name="integrations.teamsWebhookUrl" label="Teams kanal webhook adresi" hint="Teams kanalı › Workflows › “Post to a channel when a webhook request is received”" className="sm:col-span-2 lg:col-span-3">
              <Input name="integrations.teamsWebhookUrl" type="url" defaultValue={s.integrations.teamsWebhookUrl ?? ""} placeholder="https://…" />
            </Field>
          </Section>
          {!locked && <SubmitButton className="self-start" variant="accent">Kuralları kaydet</SubmitButton>}
        </ActionForm>
      </Card>

      <Card className="mb-6">
        <CardTitle>Başvuru formu</CardTitle>
        <p className="mt-1 text-sm text-ink-soft">Ad-soyad, öğrenci no, telefon, e-posta, fakülte/bölüm, sınıf, not ortalaması, kategori ve transkript her zaman zorunludur. Diğer alanları ayarlayın ya da yeni alan ekleyin.</p>
        <ActionForm action={saveCoreFieldsAction.bind(null, eventId)} className="mt-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(CORE_OPTIONAL) as CoreKey[]).map((k) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-strong px-3 py-2">
                <span className="font-medium">{CORE_OPTIONAL[k]}</span>
                <span className="flex gap-4">
                  <Checkbox name={`${k}.visible`} label="Göster" defaultChecked={form.core[k].visible} />
                  <Checkbox name={`${k}.required`} label="Zorunlu" defaultChecked={form.core[k].required} />
                </span>
              </div>
            ))}
          </div>
          <SubmitButton className="mt-3" size="sm">Kaydet</SubmitButton>
        </ActionForm>

        <h3 className="mt-6 text-lg font-extrabold">Ek alanlar</h3>
        <ul className="mt-2 flex flex-col gap-2">
          {form.custom.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-strong px-3 py-2">
              <span className={f.isActive ? "" : "line-through opacity-60"}>{f.label} <Badge>{f.type}</Badge> {f.required && <Badge tone="accent">Zorunlu</Badge>}</span>
              <form action={toggleCustomFieldAction.bind(null, eventId, f.id, !f.isActive)}><Button type="submit" size="sm" variant="ghost">{f.isActive ? "Kaldır" : "Geri al"}</Button></form>
            </li>
          ))}
        </ul>
        <ActionForm action={addCustomFieldAction.bind(null, eventId)} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <Field name="label" label="Alan etiketi" required><Input name="label" /></Field>
          <Field name="type" label="Tür">
            <Select name="type" defaultValue="TEXT">
              <option value="TEXT">Kısa metin</option><option value="TEXTAREA">Uzun metin</option><option value="URL">Bağlantı</option>
              <option value="NUMBER">Sayı</option><option value="SELECT">Seçim listesi</option><option value="CHECKBOX">Onay kutusu</option>
            </Select>
          </Field>
          <Field name="options" label="Seçenekler (seçim listesi için, her satıra bir)"><Textarea name="options" rows={3} /></Field>
          <Field name="helpText" label="Yardım metni"><Input name="helpText" /></Field>
          <Field name="order" label="Sıra"><Input name="order" type="number" defaultValue={form.custom.length + 1} /></Field>
          <div className="flex items-end"><Checkbox name="required" label="Zorunlu alan" /></div>
          <SubmitButton size="sm" className="self-start">Alan ekle</SubmitButton>
        </ActionForm>
      </Card>

      <Card>
        <CardTitle>Sıkça sorulan sorular</CardTitle>
        <ul className="mt-3 flex flex-col gap-2">
          {faqs.map((f) => (
            <li key={f.id} className="flex items-start justify-between gap-3 rounded-lg border border-line-strong p-3">
              <div><strong>{f.question}</strong><p className="text-sm text-ink-soft">{f.answer}</p></div>
              <form action={deleteFaqAction.bind(null, eventId, f.id)}><Button type="submit" size="sm" variant="ghost">Sil</Button></form>
            </li>
          ))}
        </ul>
        <ActionForm action={addFaqAction.bind(null, eventId)} className="mt-4 grid gap-3" resetOnSuccess>
          <Field name="question" label="Soru" required><Input name="question" /></Field>
          <Field name="answer" label="Cevap" required><Textarea name="answer" rows={3} /></Field>
          <input type="hidden" name="order" value={faqs.length + 1} />
          <SubmitButton size="sm" className="self-start">Soru ekle</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
