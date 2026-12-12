import type { AttendanceStatus, TrainingStatus } from "@prisma/client";
import { toLocalInput } from "@/lib/time";
import { Badge, type Tone } from "./ui/badge";
import { Field, Input, Textarea } from "./ui/form";

export const TRAINING_STATUS: Record<TrainingStatus, [string, Tone]> = { SCHEDULED: ["Planlandı", "info"], COMPLETED: ["Tamamlandı", "pine"], CANCELLED: ["İptal", "accent"] };
export const ATT: Record<AttendanceStatus, [string, Tone, string]> = {
  PRESENT: ["Katıldı", "pine", "✓"], LATE: ["Geç", "kraft", "◐"], EXCUSED: ["Mazeretli", "info", "M"], ABSENT: ["Gelmedi", "accent", "✕"],
};

export function TrainingStatusBadge({ status }: { status: TrainingStatus }) {
  const [t, tone] = TRAINING_STATUS[status];
  return <Badge tone={tone}>{t}</Badge>;
}

export function TrainingFields({ t }: { t?: { title: string; description: string | null; location: string | null; startsAt: Date; endsAt: Date } }) {
  return (
    <>
      <Field name="title" label="Başlık" required className="sm:col-span-2"><Input name="title" defaultValue={t?.title} placeholder="Unity ile 2D platform oyunu" /></Field>
      <Field name="startsAt" label="Başlangıç" required><Input name="startsAt" type="datetime-local" defaultValue={toLocalInput(t?.startsAt)} /></Field>
      <Field name="endsAt" label="Bitiş" required><Input name="endsAt" type="datetime-local" defaultValue={toLocalInput(t?.endsAt)} /></Field>
      <Field name="location" label="Konum" hint="Derslik ya da çevrim içi bağlantı"><Input name="location" defaultValue={t?.location ?? ""} /></Field>
      <Field name="description" label="Açıklama" className="sm:col-span-2"><Textarea name="description" defaultValue={t?.description ?? ""} rows={3} /></Field>
    </>
  );
}
