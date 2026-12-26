import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { activateThemeAction, saveThemeAction } from "@/modules/events/actions";
import { BOX_MAX, readStory, STORY_KEYS, STORY_TEXTS, STORY_VARS } from "@/modules/story/content";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Görsel tema" };

const SECTIONS: Record<string, string> = {
  hero: "Kapak ve başlık", timeline: "Takvim ve yolculuk", about: "Kısa bilgiler", crew: "Ekip (organizatör ve eğitmenler)", rules: "Kurallar", faq: "SSS", sponsors: "Sponsorlar", games: "Oyunlar",
};
const GROUPS = [...new Set(STORY_KEYS.map((k) => STORY_TEXTS[k].group))];

export default async function ThemePage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const versions = await db.eventTheme.findMany({ where: { eventId }, orderBy: { version: "desc" } });
  const t = event.activeTheme ?? versions[0];
  const saved = ((t?.homeLayout as { key: string; visible: boolean }[]) ?? []).filter((l) => l.key in SECTIONS);
  const layout = saved.length ? saved : Object.keys(SECTIONS).map((key) => ({ key, visible: true }));
  const story = readStory(t?.story);
  const missing = Object.keys(SECTIONS).filter((k) => !layout.some((l) => l.key === k)).map((key) => ({ key, visible: true }));
  const rows = [...layout, ...missing];

  return (
    <>
      <PageHeader
        eyebrow="Etkinliğe özel görünüm"
        title="Görsel tema"
        description="Her kayıt yeni bir tema sürümü oluşturur. Geçmiş sürümler silinmez; arşivlenen etkinlikler kendi sürümleriyle görünmeye devam eder."
        actions={<ButtonLink href={`/etkinlik/${event.slug}?onizleme=1`} variant="outline" target="_blank">Yayın ön izlemesi ↗</ButtonLink>}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card>
          <CardTitle>Tema düzenle</CardTitle>
          <ActionForm action={saveThemeAction.bind(null, eventId)} className="mt-4 flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["primaryColor", "Ana renk", t?.primaryColor],
                  ["accentColor", "Vurgu (fosforlu kalem)", t?.accentColor],
                  ["backgroundColor", "Arka plan", t?.backgroundColor],
                  ["textColor", "Metin", t?.textColor],
                ] as const
              ).map(([k, l, v]) => (
                <Field key={k} name={k} label={l}>
                  <Input name={k} type="color" defaultValue={v ?? "#000000"} className="h-12 p-1" />
                </Field>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="headingFont" label="Başlık yazı tipi">
                <Select name="headingFont" defaultValue={t?.headingFont}>
                  {["Jersey 10", "Atkinson Hyperlegible", "Bricolage Grotesque", "Inter", "JetBrains Mono", "Caveat", "Serif"].map((f) => <option key={f}>{f}</option>)}
                </Select>
              </Field>
              <Field name="bodyFont" label="Metin yazı tipi">
                <Select name="bodyFont" defaultValue={t?.bodyFont}>
                  {["Atkinson Hyperlegible", "Inter", "Bricolage Grotesque", "Serif"].map((f) => <option key={f}>{f}</option>)}
                </Select>
              </Field>
              <Field name="logoUrl" label="Logo adresi" hint="Medya bölümüne yüklediğiniz görselin bağlantısı"><Input name="logoUrl" type="url" defaultValue={t?.logoUrl ?? ""} /></Field>
              <Field name="coverUrl" label="Kapak görseli adresi"><Input name="coverUrl" type="url" defaultValue={t?.coverUrl ?? ""} /></Field>
              <Field name="backgroundUrl" label="Arka plan görseli adresi"><Input name="backgroundUrl" type="url" defaultValue={t?.backgroundUrl ?? ""} /></Field>
            </div>
            <fieldset className="rounded-[12px] border-2 border-line-strong p-4">
              <legend className="px-2 font-heading font-extrabold">Etkinlik sayfası düzeni</legend>
              <p className="mb-3 text-sm text-ink-soft">Bölümlerin sırasını numarayla, görünürlüğünü kutucukla belirleyin.</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {rows.map((r, i) => (
                  <li key={r.key} className="flex items-center gap-3 rounded-lg border border-line-strong px-3 py-2">
                    <label className="sr-only" htmlFor={`pos.${r.key}`}>{SECTIONS[r.key]} sırası</label>
                    <input id={`pos.${r.key}`} name={`pos.${r.key}`} type="number" min={1} max={20} defaultValue={i + 1} className="w-16 rounded-md border-2 border-ink bg-card px-2 py-1" />
                    <Checkbox name={`layout.${r.key}`} label={SECTIONS[r.key]} defaultChecked={r.visible} />
                  </li>
                ))}
              </ul>
            </fieldset>
            <fieldset className="rounded-[12px] border-2 border-line-strong p-4">
              <legend className="px-2 font-heading font-extrabold">Hikâye</legend>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <Field name="story.town" label="Kasabanın adı" hint="İstasyon tabelasında yazar"><Input name="story.town" defaultValue={story.town} maxLength={18} /></Field>
                <div className="pb-6"><Checkbox name="story.enabled" label="Hikâyeli görünüm açık (kapalıysa herkes düz formu ve düz ana sayfayı görür)" defaultChecked={story.enabled} /></div>
              </div>
              <p className="mt-2 text-sm text-ink-soft">Her satır ayrı bir konuşma kutusudur, en fazla {BOX_MAX} karakter. Kullanılabilen değişkenler: {STORY_VARS.map((v) => `{{${v}}}`).join(" ")}</p>
              {GROUPS.map((g) => (
                <details key={g} className="mt-3 border-t border-line-strong pt-3">
                  <summary className="cursor-pointer font-semibold">{g}</summary>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    {STORY_KEYS.filter((k) => STORY_TEXTS[k].group === g).map((k) => (
                      <Field key={k} name={`story.texts.${k}`} label={STORY_TEXTS[k].label}><Textarea name={`story.texts.${k}`} defaultValue={story.texts[k]} rows={STORY_TEXTS[k].boxes > 1 ? 6 : 3} /></Field>
                    ))}
                  </div>
                </details>
              ))}
            </fieldset>
            <SubmitButton variant="accent" className="self-start">Yeni sürüm olarak kaydet</SubmitButton>
          </ActionForm>
        </Card>
        <Card>
          <CardTitle as="h3">Sürüm geçmişi</CardTitle>
          <ul className="mt-3 flex flex-col gap-2">
            {versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-line-strong p-2">
                <span className="flex items-center gap-2">
                  <span className="flex gap-0.5" aria-hidden="true">
                    {[v.primaryColor, v.accentColor, v.backgroundColor].map((c, i) => <span key={i} className="size-4 rounded-full border border-ink" style={{ background: c }} />)}
                  </span>
                  <span className="text-sm">v{v.version} · {formatDate(v.createdAt)}</span>
                </span>
                {v.id === event.activeThemeId ? (
                  <Badge tone="pine">Etkin</Badge>
                ) : (
                  <form action={activateThemeAction.bind(null, eventId, v.id)}><Button type="submit" size="sm" variant="ghost">Geri dön</Button></form>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
