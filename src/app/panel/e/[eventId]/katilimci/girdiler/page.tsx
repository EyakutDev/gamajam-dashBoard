import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { myCreative, KIND_LABEL } from "@/modules/jam/creative";
import { saveCreativeAction } from "@/modules/jam/actions";
import { ColorField } from "@/components/jam/color-field";
import { Countdown } from "@/components/sketch/countdown";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Yaratıcı girdiler" };

const HINT = { CONCEPT: "Tek kelime ya da kısa ifade: “gölge”, “zaman döngüsü”…", COLOR: "Takım paletine girecek renk.", SENTENCE: "Oyunun ruhunu anlatan bir cümle." } as const;

export default async function CreativePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "PARTICIPANT");
  const c = await myCreative(eventId);
  const now = new Date();
  return (
    <>
      <PageHeader
        eyebrow={event.name}
        title="Yaratıcı girdiler"
        description="Jam öncesi her katılımcı kavram, renk ve cümle önerir. Takımlar kurulduğunda takım arkadaşlarının girdileri çalışma alanında birlikte görünür ve oyunun ilham panosu olur."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          {!c.open && <p role="status" className="mb-4 rounded-[10px] border-2 border-ink bg-line/40 p-3 text-sm font-semibold">Son tarih geçti; girdilerin kilitlendi ve yalnızca okunabilir.</p>}
          <ActionForm action={saveCreativeAction.bind(null, eventId)} className="flex flex-col gap-6">
            {c.fields.map((f) => (
              <fieldset key={f.kind} className="rounded-[12px] border-2 border-dashed border-ink p-4">
                <legend className="px-2 font-heading text-lg font-extrabold">{f.label} <span className="text-sm font-normal text-muted">({KIND_LABEL[f.kind]} · {f.count} adet)</span></legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {Array.from({ length: f.count }, (_, i) => {
                    const key = `${f.kind}.${i}`;
                    return f.kind === "COLOR" ? (
                      <ColorField key={key} name={key} label={`${f.label} ${i + 1}`} initial={c.values[key]} disabled={!c.open} />
                    ) : (
                      <Field key={key} name={key} label={`${f.label} ${i + 1}`} hint={i === 0 ? HINT[f.kind] : undefined} className={f.kind === "SENTENCE" ? "sm:col-span-2" : undefined}>
                        <Input name={key} defaultValue={c.values[key] ?? ""} maxLength={f.kind === "SENTENCE" ? 200 : 40} disabled={!c.open} />
                      </Field>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {c.open && <div><SubmitButton>Kaydet</SubmitButton></div>}
          </ActionForm>
        </Card>
        <aside className="flex flex-col gap-4">
          <Card>
            <CardTitle as="h3">Durum</CardTitle>
            <p className="mt-2 text-3xl font-extrabold">{c.filled}<span className="text-lg text-muted"> / {c.required}</span></p>
            <Badge tone={c.filled >= c.required ? "pine" : "kraft"}>{c.filled >= c.required ? "Tamamlandı" : "Eksik alan var"}</Badge>
            {c.deadline && (
              <div className="mt-4 text-sm">
                <p>Son tarih: <strong>{formatDate(c.deadline, true)}</strong></p>
                {c.open && <div className="mt-2"><Countdown target={c.deadline.toISOString()} serverNow={now.toISOString()} compact doneText="Süre doldu" /></div>}
              </div>
            )}
          </Card>
          <StickyNote>Boş bıraktığın alan kaydedilmez; dilediğin kadar taslak gibi kaydedip son tarihe kadar değiştirebilirsin.</StickyNote>
        </aside>
      </div>
    </>
  );
}
