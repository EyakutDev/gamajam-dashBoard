import { requirePanelRole } from "@/modules/panel/context";
import { listTemplates } from "@/modules/notify/manage";
import { resetTemplateAction, saveTemplateAction } from "@/modules/notify/actions";
import { ActionForm, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Mesaj şablonları" };

export default async function TemplatesPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const list = await listTemplates(eventId);
  return (
    <>
      <PageHeader eyebrow="İletişim" title="Mesaj şablonları" description="E-posta ve Teams mesajlarının metnini bu etkinlik için düzenleyin. {{değişken}} yer tutucuları gönderimde doldurulur; tanımsız değişken kabul edilmez." />
      {(["EMAIL", "TEAMS"] as const).map((ch) => (
        <section key={ch} className="mb-8">
          <h2 className="mb-3 text-2xl font-extrabold">{ch === "EMAIL" ? "E-posta" : "Microsoft Teams"}</h2>
          <div className="flex flex-col gap-3">
            {list.filter((t) => t.channel === ch).map((t) => (
              <details key={t.key} className="rounded-[14px] border-2 border-ink bg-card p-4 open:shadow-hard">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <strong>{t.description}</strong>
                  <code className="font-mono text-xs text-muted">{t.key}</code>
                  {t.customized && <Badge tone="highlight">Özelleştirildi</Badge>}
                </summary>
                <ActionForm action={saveTemplateAction.bind(null, eventId)} className="mt-4 flex flex-col gap-3">
                  <input type="hidden" name="channel" value={t.channel} />
                  <input type="hidden" name="key" value={t.key} />
                  {t.channel === "EMAIL" && <Field name="subject" label="Konu"><Input name="subject" id={`s-${t.key}`} defaultValue={t.subject} /></Field>}
                  <Field name="body" label="Metin" hint={<>Değişkenler: {t.vars.map((v) => <code key={v} className="mr-1 rounded bg-paper px-1 font-mono">{`{{${v}}}`}</code>)}</>}>
                    <Textarea name="body" id={`b-${t.key}`} defaultValue={t.body} rows={8} className="font-mono text-sm" />
                  </Field>
                  <SubmitButton size="sm" className="self-start">Kaydet</SubmitButton>
                </ActionForm>
                {t.customized && (
                  <ActionForm action={resetTemplateAction.bind(null, eventId)} confirm="Şablon varsayılan metne döndürülecek." className="mt-2">
                    <input type="hidden" name="channel" value={t.channel} /><input type="hidden" name="key" value={t.key} />
                    <SubmitButton size="sm" variant="ghost">Varsayılana döndür</SubmitButton>
                  </ActionForm>
                )}
              </details>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
