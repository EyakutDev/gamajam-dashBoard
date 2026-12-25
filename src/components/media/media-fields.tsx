"use client";

import { useState } from "react";
import { Checkbox, Field, Select, Textarea, useFormResult } from "@/components/ui/form";
import { TagPicker, type TagOption } from "./tag-picker";

type Options = { albums: { id: string; name: string }[]; teams: { id: string; name: string }[]; people: { id: string; name: string }[] };
type Initial = { caption: string | null; albumId: string | null; visibility: "PUBLIC" | "EVENT"; tags: string[] };

/** Açıklama, albüm, etiket ve görünürlük: paylaşma ve düzenleme formlarının ortak alanları. */
export function MediaFields({ options, initial, canPublish = true }: { options: Options; initial?: Initial; canPublish?: boolean }) {
  const [vis, setVis] = useState(initial?.visibility ?? "EVENT");
  const form = useFormResult();
  const consentError = !form.ok ? form.fieldErrors?.consent?.join(" ") : undefined;
  const tags: TagOption[] = [...options.teams.map((t) => ({ ...t, kind: "tagTeams" as const })), ...options.people.map((p) => ({ ...p, kind: "tagUsers" as const }))];
  return (
    <>
      <Field name="caption" label="Açıklama"><Textarea name="caption" maxLength={300} className="min-h-20" defaultValue={initial?.caption ?? ""} /></Field>
      {options.albums.length > 0 && (
        <Field name="albumId" label="Albüm">
          <Select name="albumId" defaultValue={initial?.albumId ?? ""}><option value="">Albümsüz</option>{options.albums.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field>
      )}
      <TagPicker options={tags} initial={initial?.tags} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold">Kim görsün?</legend>
        {([["EVENT", "Yalnızca etkinliktekiler", "Katılımcılar, ekip ve jüri; salondaki büyük ekran dahil."], ["PUBLIC", "Herkes", "Etkinlik sayfasında ve arşivde adın olmadan görünür."]] as const).map(([v, l, d]) => (
          <label key={v} className="flex items-start gap-3">
            <input type="radio" name="visibility" value={v} checked={vis === v} disabled={v === "PUBLIC" && !canPublish} onChange={() => setVis(v)} className="mt-1 size-5 accent-[var(--pine)]" />
            <span><span className="font-semibold">{l}</span><span className="block text-sm text-ink-soft">{d}</span></span>
          </label>
        ))}
      </fieldset>
      {vis === "PUBLIC" && initial?.visibility !== "PUBLIC" && (
        <div>
          <Checkbox name="consent" value="1" label="Bu içerikte tanınan kişiler herkese açık paylaşıma izin verdi." />
          {consentError && <p className="mt-1 text-xs font-medium text-danger">{consentError}</p>}
        </div>
      )}
    </>
  );
}
