"use client";

import { useState } from "react";
import type { ActionResult } from "@/lib/action";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton, Textarea } from "./ui/form";
import { FileUpload } from "./file-upload";

type Core = Record<"githubUsername" | "portfolioUrl" | "experience" | "technologies" | "motivation", { visible: boolean; required: boolean; label: string }>;
type Custom = { key: string; label: string; type: string; required: boolean; options: unknown; helpText: string | null; isActive: boolean };
type Faculty = { id: string; name: string; departments: { id: string; name: string }[] };
export type ApplicationDefaults = Partial<{
  firstName: string; lastName: string; email: string; studentNo: string; phone: string; facultyId: string; departmentId: string;
  classYear: number; gpa: string; category: string; githubUsername: string | null; portfolioUrl: string | null; experience: string | null;
  technologies: string | null; motivation: string | null; extra: Record<string, unknown>; transcript: { id: string; name: string } | null;
}>;

/**
 * Başvuru formu (oluşturma ve güncelleme). Alanlar etkinlik ayarlarından gelir; doğrulama sunucuda
 * aynı yapılandırmadan üretilen şemayla yapılır, buradaki ipuçları yalnızca kullanıcıya yardım içindir.
 */
export function ApplicationForm({
  mode, action, core, custom, faculties, domains, eventId, defaults = {}, submitLabel,
}: {
  mode: "create" | "update";
  action: (p: ActionResult, fd: FormData) => Promise<ActionResult>;
  core: Core; custom: Custom[]; faculties: Faculty[]; domains: string[]; eventId: string; defaults?: ApplicationDefaults; submitLabel: string;
}) {
  const [facultyId, setFacultyId] = useState(defaults.facultyId ?? "");
  const [sent, setSent] = useState<string | null>(null);
  const depts = faculties.find((f) => f.id === facultyId)?.departments ?? [];
  const d = defaults;

  if (sent && mode === "create") {
    return (
      <div role="status" className="rounded-[14px] border-2 border-pine bg-pine/10 p-6">
        <h2 className="text-2xl font-extrabold">Neredeyse bitti! ✉️</h2>
        <p className="mt-2 leading-relaxed">
          <strong>{sent}</strong> adresine bir doğrulama bağlantısı gönderdik. Başvurun, bu bağlantıya 48 saat içinde tıkladığında
          değerlendirmeye alınır. E-posta gelmediyse gereksiz klasörünü kontrol et.
        </p>
      </div>
    );
  }

  const coreField = (k: keyof Core, el: React.ReactNode, hint?: string) =>
    core[k].visible ? <Field name={k} label={core[k].label} required={core[k].required} hint={hint}>{el}</Field> : null;

  return (
    <ActionForm action={action} className="flex flex-col gap-8" onSuccess={(r) => r.ok && mode === "create" && setSent((r.data as { email: string })?.email ?? "e-posta")}>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-heading text-xl font-extrabold">1 · Kimlik</legend>
        <Field name="firstName" label="Ad" required><Input name="firstName" autoComplete="given-name" defaultValue={d.firstName} /></Field>
        <Field name="lastName" label="Soyad" required><Input name="lastName" autoComplete="family-name" defaultValue={d.lastName} /></Field>
        {mode === "create" ? (
          <>
            <Field name="email" label="Üniversite e-postası" required hint={`Yalnızca ${domains.map((x) => "@" + x).join(", ")} adresleri.`}><Input name="email" type="email" autoComplete="email" inputMode="email" /></Field>
            <Field name="studentNo" label="Öğrenci numarası" required><Input name="studentNo" inputMode="numeric" /></Field>
          </>
        ) : (
          <p className="text-sm text-ink-soft sm:col-span-2">E-posta: <strong>{d.email}</strong> · Öğrenci no: <strong>{d.studentNo}</strong> (değiştirilemez)</p>
        )}
        <Field name="phone" label="Cep telefonu" required><Input name="phone" type="tel" autoComplete="tel" placeholder="05xx xxx xx xx" defaultValue={d.phone} /></Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-heading text-xl font-extrabold">2 · Öğrencilik</legend>
        <Field name="facultyId" label="Fakülte" required>
          <Select name="facultyId" value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
            <option value="">Seçin…</option>
            {faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </Field>
        <Field name="departmentId" label="Bölüm" required>
          <Select name="departmentId" defaultValue={d.departmentId} key={facultyId} disabled={!facultyId}>
            <option value="">{facultyId ? "Seçin…" : "Önce fakülte seçin"}</option>
            {depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </Field>
        <Field name="classYear" label="Sınıf" required>
          <Select name="classYear" defaultValue={d.classYear ? String(d.classYear) : ""}>
            <option value="">Seçin…</option>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}. sınıf</option>)}
          </Select>
        </Field>
        <Field name="gpa" label="Genel not ortalaması (4’lük)" required><Input name="gpa" inputMode="decimal" placeholder="3.12" defaultValue={d.gpa} /></Field>
        <div className="sm:col-span-2">
          <FileUpload name="transcriptFileId" purpose="TRANSCRIPT" accept="application/pdf" label="Transkript (PDF)" required={mode === "create"} eventId={eventId} initial={d.transcript ?? null}
            hint="En fazla 10 MB, yalnızca PDF. Transkriptini yalnızca seçim yapan organizatörler görebilir." />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-heading text-xl font-extrabold">3 · Kategori ve deneyim</legend>
        <Field name="category" label="Hangi kategoride katılmak istiyorsun?" required className="sm:col-span-2">
          <div className="flex flex-wrap gap-3">
            {[["PROGRAMMER", "Programcı", "Kod, oyun mantığı, motor"], ["DESIGNER", "Tasarımcı", "Görsel, ses, seviye, UI"]].map(([v, t, s]) => (
              <label key={v} className="flex min-w-48 flex-1 cursor-pointer items-start gap-3 rounded-[12px] border-2 border-ink bg-card p-3 has-[:checked]:bg-highlight has-[:checked]:shadow-hard">
                <input type="radio" name="category" value={v} defaultChecked={d.category === v} className="mt-1 size-4 accent-[var(--ink)]" />
                <span><strong>{t}</strong><br /><span className="text-sm text-ink-soft">{s}</span></span>
              </label>
            ))}
          </div>
        </Field>
        {coreField("githubUsername", <Input name="githubUsername" defaultValue={d.githubUsername ?? ""} placeholder="kullanici-adi" autoComplete="off" />, "Herkese açık depoların seçimde dikkate alınır.")}
        {coreField("portfolioUrl", <Input name="portfolioUrl" type="url" defaultValue={d.portfolioUrl ?? ""} placeholder="https://" />, "itch.io, ArtStation, Behance, kişisel site…")}
        {coreField("experience", <Textarea name="experience" defaultValue={d.experience ?? ""} />)}
        {coreField("technologies", <Textarea name="technologies" defaultValue={d.technologies ?? ""} placeholder="Unity, Godot, Blender, Aseprite…" />)}
        {core.motivation.visible && (
          <Field name="motivation" label={core.motivation.label} required={core.motivation.required} className="sm:col-span-2"><Textarea name="motivation" defaultValue={d.motivation ?? ""} rows={5} /></Field>
        )}
      </fieldset>

      {custom.filter((c) => c.isActive).length > 0 && (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 font-heading text-xl font-extrabold">4 · Ek sorular</legend>
          {custom.filter((c) => c.isActive).map((c) => {
            const dv = d.extra?.[c.key];
            const errKey = `extra.${c.key}`;
            if (c.type === "CHECKBOX") return <div key={c.key} className="sm:col-span-2"><Field name={errKey} label="" hint={c.helpText ?? undefined}><Checkbox name={c.key} label={<>{c.label} {c.required && <span className="text-accent">*</span>}</>} defaultChecked={dv === true} /></Field></div>;
            return (
              <Field key={c.key} name={errKey} label={c.label} required={c.required} hint={c.helpText ?? undefined} className={c.type === "TEXTAREA" ? "sm:col-span-2" : undefined}>
                {c.type === "TEXTAREA" ? <Textarea name={c.key} id={errKey} defaultValue={(dv as string) ?? ""} />
                  : c.type === "SELECT" ? (
                    <Select name={c.key} id={errKey} defaultValue={(dv as string) ?? ""}>
                      <option value="">Seçin…</option>
                      {((c.options as string[]) ?? []).map((o) => <option key={o}>{o}</option>)}
                    </Select>
                  ) : <Input name={c.key} id={errKey} type={c.type === "NUMBER" ? "number" : c.type === "URL" ? "url" : "text"} defaultValue={dv as string | undefined} />}
              </Field>
            );
          })}
        </fieldset>
      )}

      {mode === "create" && (
        <Field name="kvkk" label="">
          <Checkbox name="kvkk" label={<>Kişisel verilerimin başvurunun değerlendirilmesi amacıyla işlenmesine ilişkin <a href="/gizlilik" target="_blank" className="underline">aydınlatma metnini</a> okudum ve kabul ediyorum.</>} />
        </Field>
      )}
      <SubmitButton variant="accent" size="lg" className="self-start" pendingText="Gönderiliyor…">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
