"use client";

import type { ActionResult } from "@/lib/action";
import { ActionForm, SubmitButton } from "./ui/form";
import { CategoryField, CustomFields, IdentityFields, MotivationField, SchoolFields, WorkFields, type ApplicationDefaults, type Core, type Custom, type Faculty } from "./application-fields";

/** Doğrulanmış başvuruyu güncelleme formu. Yeni başvuru: components/story/story-apply.tsx */
export function ApplicationForm({ action, core, custom, faculties, eventId, defaults, submitLabel }: {
  action: (p: ActionResult, fd: FormData) => Promise<ActionResult>;
  core: Core; custom: Custom[]; faculties: Faculty[]; eventId: string; defaults: ApplicationDefaults; submitLabel: string;
}) {
  const d = defaults;
  const group = (title: string, children: React.ReactNode) => (
    <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-3 font-heading text-xl font-extrabold">{title}</legend>{children}</fieldset>
  );
  return (
    <ActionForm action={action} className="flex flex-col gap-8">
      {group("Kişisel bilgiler", <IdentityFields mode="update" domains={[]} d={d} />)}
      {group("Okul bilgileri", <SchoolFields mode="update" faculties={faculties} eventId={eventId} d={d} />)}
      {group("Kategori ve deneyim", <><CategoryField d={d} /><WorkFields core={core} d={d} /><MotivationField core={core} d={d} /></>)}
      {custom.some((c) => c.isActive) && group("Ek sorular", <CustomFields custom={custom} d={d} />)}
      <SubmitButton variant="accent" size="lg" className="self-start" pendingText="Gönderiliyor…">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
