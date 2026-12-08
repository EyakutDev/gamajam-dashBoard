import type { Event } from "@prisma/client";
import { Field, Input, Textarea } from "./ui/form";
import { toLocalInput } from "@/lib/time";

const dt = toLocalInput;

/** Etkinlik temel bilgileri ve tarih alanları (oluşturma ve düzenleme ortak). */
export function EventBasicsFields({ e }: { e?: Partial<Event> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field name="name" label="Etkinlik adı" required className="sm:col-span-2"><Input name="name" defaultValue={e?.name} required /></Field>
      <Field name="year" label="Yıl" required><Input name="year" type="number" defaultValue={e?.year ?? new Date().getFullYear()} required /></Field>
      <Field name="location" label="Konum"><Input name="location" defaultValue={e?.location ?? ""} /></Field>
      <Field name="description" label="Açıklama" required className="sm:col-span-2"><Textarea name="description" defaultValue={e?.description} rows={4} required /></Field>
      <Field name="contactEmail" label="İletişim e-postası"><Input name="contactEmail" type="email" defaultValue={e?.contactEmail ?? ""} /></Field>
      <Field name="contactPhone" label="İletişim telefonu"><Input name="contactPhone" defaultValue={e?.contactPhone ?? ""} /></Field>
      <Field name="rules" label="Kurallar" className="sm:col-span-2"><Textarea name="rules" defaultValue={e?.rules ?? ""} rows={5} /></Field>
      <Field name="quotaProgrammer" label="Programcı kontenjanı" required><Input name="quotaProgrammer" type="number" min={0} defaultValue={e?.quotaProgrammer ?? 16} /></Field>
      <Field name="quotaDesigner" label="Tasarımcı kontenjanı" required><Input name="quotaDesigner" type="number" min={0} defaultValue={e?.quotaDesigner ?? 8} /></Field>
      {(
        [
          ["applicationStart", "Başvuru başlangıcı"],
          ["applicationEnd", "Başvuru bitişi"],
          ["trainingStart", "Eğitim başlangıcı"],
          ["trainingEnd", "Eğitim bitişi"],
          ["jamStart", "Game Jam başlangıcı"],
          ["jamEnd", "Game Jam bitişi (teslim son anı)"],
          ["resultsAt", "Sonuçların açıklanması"],
        ] as const
      ).map(([k, l]) => (
        <Field key={k} name={k} label={l} hint="Türkiye saati">
          <Input name={k} type="datetime-local" defaultValue={dt(e?.[k] as Date | null | undefined)} />
        </Field>
      ))}
    </div>
  );
}
