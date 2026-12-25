"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { initialActionState, type ActionResult } from "@/lib/action";
import { cn } from "@/lib/utils";
import { buttonClass, type ButtonVariant } from "./button";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
const FormState = createContext<ActionResult>(initialActionState);
const FormPending = createContext(false);
const FormScope = createContext("");
/** Aynı sayfadaki formlarda alan kimlikleri çakışmasın diye scope verilirse kimlik "scope-ad" olur. */
const useFieldId = (name?: string) => { const s = useContext(FormScope); return s && name ? `${s}-${name}` : name; };

/**
 * Server action'ı useActionState ile bağlayan form. Başarı/hata mesajını ve alan hatalarını gösterir.
 * confirm verilirse gönderimden önce onay penceresi açılır (kritik işlemler).
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  confirm,
  onSuccess,
  id,
  scope = "",
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
  onSuccess?: (r: ActionResult) => void;
  id?: string;
  /** Sayfada aynı alan adlarını taşıyan birden çok form varsa benzersiz bir ek */
  scope?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const submitter = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (state.ok && state.message) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    }
  }, [state, resetOnSuccess, onSuccess]);

  return (
    <FormState.Provider value={state}>
     <FormPending.Provider value={pending}>
     <FormScope.Provider value={scope}>
      <form
        id={id}
        ref={ref}
        className={className}
        noValidate
        onSubmit={(e) => {
          // React 19 "action" prop'u gönderimden sonra formu sıfırlar; hata durumunda kullanıcının
          // girdiği değerler kaybolmasın diye gönderimi elle yapıyoruz.
          e.preventDefault();
          const sub = (e.nativeEvent as SubmitEvent).submitter ?? submitter.current;
          if (confirm && !confirmed.current) {
            submitter.current = sub;
            dialogRef.current?.showModal();
            return;
          }
          confirmed.current = false;
          submitter.current = null;
          const fd = new FormData(e.currentTarget, sub ?? undefined);
          startTransition(() => formAction(fd));
        }}
      >
        {children}
        <FormMessage />
      </form>
      {confirm && (
        <dialog ref={dialogRef} className="m-auto max-w-sm rounded-[14px] border-2 border-ink bg-card p-6 text-ink shadow-hard backdrop:bg-black/40">
          <p className="font-semibold">{confirm}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={buttonClass("outline", "sm")} onClick={() => dialogRef.current?.close()}>
              Vazgeç
            </button>
            <button
              type="button"
              className={buttonClass("danger", "sm")}
              onClick={() => {
                dialogRef.current?.close();
                confirmed.current = true;
                ref.current?.requestSubmit();
              }}
            >
              Onayla
            </button>
          </div>
        </dialog>
      )}
     </FormScope.Provider>
     </FormPending.Provider>
    </FormState.Provider>
  );
}

/** Alan hatalarını dışarıdan veren kapsam (adım adım denetlenen formlar için) */
export function FieldErrors({ errors, children }: { errors: Record<string, string[] | undefined>; children: ReactNode }) {
  const value = useMemo<ActionResult>(() => ({ ok: false, code: "VALIDATION", error: "", fieldErrors: errors }), [errors]);
  return <FormState.Provider value={value}>{children}</FormState.Provider>;
}

export function useFormResult() {
  return useContext(FormState);
}

export function FormMessage() {
  const s = useContext(FormState);
  if (s.ok && !s.message) return null;
  return (
    <p
      role={s.ok ? "status" : "alert"}
      className={cn(
        "mt-3 rounded-[10px] border-2 px-3 py-2 text-sm font-medium",
        s.ok ? "border-pine bg-pine/10 text-pine" : "border-danger bg-danger/10 text-danger",
      )}
    >
      {s.ok ? s.message : s.error}
    </p>
  );
}

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingText, name, value }: { children: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" | "lg"; className?: string; pendingText?: string; name?: string; value?: string }) {
  const status = useFormStatus();
  const pending = useContext(FormPending) || status.pending;
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending} className={buttonClass(variant, size, className)}>
      {pending && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {pending ? (pendingText ?? "İşleniyor…") : children}
    </button>
  );
}

const inputBase =
  "w-full rounded-[10px] border-2 border-ink bg-card px-3 py-2.5 text-[15px] text-ink placeholder:text-muted disabled:opacity-60 aria-[invalid=true]:border-danger";

export function Field({
  name,
  label,
  hint,
  required,
  children,
  className,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  required?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const s = useContext(FormState);
  const errors = !s.ok ? s.fieldErrors?.[name] : undefined;
  const fid = useFieldId(name);
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={fid} className="text-sm font-semibold">
        {label} {required && <span className="text-accent" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !errors && <p id={`${fid}-hint`} className="text-xs text-ink-soft">{hint}</p>}
      {errors && (
        <p id={`${fid}-error`} className="text-xs font-medium text-danger">
          {errors.join(" ")}
        </p>
      )}
    </div>
  );
}

function useInvalid(name?: string) {
  const s = useContext(FormState);
  return !!(name && !s.ok && s.fieldErrors?.[name]);
}

export function Input({ className, name, ...p }: ComponentProps<"input">) {
  const bad = useInvalid(name);
  const fid = useFieldId(name);
  return (
    <input
      id={fid}
      name={name}
      aria-invalid={bad || undefined}
      aria-describedby={bad ? `${fid}-error` : undefined}
      className={cn(inputBase, className)}
      {...p}
    />
  );
}

export function Textarea({ className, name, ...p }: ComponentProps<"textarea">) {
  const bad = useInvalid(name);
  const fid = useFieldId(name);
  return <textarea id={fid} name={name} aria-invalid={bad || undefined} className={cn(inputBase, "min-h-24", className)} {...p} />;
}

export function Select({ className, name, children, ...p }: ComponentProps<"select">) {
  const bad = useInvalid(name);
  const fid = useFieldId(name);
  return (
    <select id={fid} name={name} aria-invalid={bad || undefined} className={cn(inputBase, className)} {...p}>
      {children}
    </select>
  );
}

export function Checkbox({ name, label, ...p }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={name} className="mt-0.5 size-5 accent-[var(--pine)]" {...p} />
      <span>{label}</span>
    </label>
  );
}

/** Basit kopyala butonu */
export function CopyButton({ text, label = "Kopyala" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("outline", "sm")}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Kopyalandı ✓" : label}
    </button>
  );
}
