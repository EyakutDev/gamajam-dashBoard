"use client";

import { useEffect, useId, useRef, useState } from "react";
import { finalizeUploadAction, requestUploadAction } from "@/modules/files/actions";
import { cn } from "@/lib/utils";
import { useFormResult } from "./ui/form";

type Purpose = "TRANSCRIPT" | "AVATAR" | "MATERIAL" | "GAME_BUILD" | "GAME_COVER" | "GAME_SCREENSHOT" | "MEDIA" | "EVENT_ASSET" | "TEAM_LOGO";

function put(url: string, file: File, headers: Record<string, string>, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Yükleme başarısız (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Ağ hatası"));
    xhr.send(file);
  });
}

/** Yükleme adresi al → doğrudan depoya gönder → sunucuda doğrulat. */
export async function uploadFile(f: File, purpose: Purpose, eventId: string | undefined, onProgress: (p: number) => void, onChecking?: () => void) {
  const slot = await requestUploadAction({ purpose, name: f.name, size: f.size, contentType: f.type || "application/octet-stream", eventId });
  if (!slot.ok || !slot.data) throw new Error(slot.ok ? "Yükleme başlatılamadı" : slot.error);
  await put(slot.data.url, f, slot.data.headers, onProgress);
  onChecking?.();
  const fin = await finalizeUploadAction(slot.data.fileId);
  if (!fin.ok || !fin.data) throw new Error(fin.ok ? "Doğrulama başarısız" : fin.error);
  return fin.data;
}

/**
 * Doğrudan depolamaya yükleme (ilerleme çubuğuyla). Tamamlanınca gizli input'a dosya kimliğini yazar;
 * form gönderildiğinde sunucu dosyanın sahipliğini ve doğrulandığını tekrar kontrol eder.
 */
export function FileUpload({
  name,
  purpose,
  accept,
  label,
  hint,
  required,
  eventId,
  initial,
  onUploaded,
}: {
  name: string;
  purpose: Purpose;
  accept: string;
  label: string;
  hint?: string;
  required?: boolean;
  eventId?: string;
  initial?: { id: string; name: string } | null;
  onUploaded?: (f: { id: string; name: string; url: string | null }) => void;
}) {
  const [state, setState] = useState<{ status: "idle" | "uploading" | "checking" | "done" | "error"; progress: number; message?: string; file?: { id: string; name: string } }>(
    initial ? { status: "done", progress: 100, file: initial } : { status: "idle", progress: 0 },
  );
  const inputRef = useRef<HTMLInputElement>(null);

  // Form başarıyla gönderilip sıfırlandığında (resetOnSuccess) kullanılmış dosya kimliği de temizlenir
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => setState(initial ? { status: "done", progress: 100, file: initial } : { status: "idle", progress: 0 });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initial]);

  async function onChange(f: File | undefined) {
    if (!f) return;
    setState({ status: "uploading", progress: 0 });
    try {
      const done = await uploadFile(f, purpose, eventId, (p) => setState((s) => ({ ...s, progress: p })), () => setState((s) => ({ ...s, status: "checking", progress: 100 })));
      setState({ status: "done", progress: 100, file: { id: done.id, name: done.name } });
      onUploaded?.(done);
    } catch (e) {
      setState({ status: "error", progress: 0, message: e instanceof Error ? e.message : "Yükleme başarısız" });
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const uid = useId();
  const id = `upload-${name}${uid}`;
  const form = useFormResult();
  const fieldError = !form.ok ? form.fieldErrors?.[name]?.join(" ") : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {required && <span className="text-accent" aria-hidden="true">*</span>}
      </label>
      <input type="hidden" name={name} value={state.file?.id ?? ""} />
      <div className={cn("rounded-[10px] border-2 border-dashed border-ink bg-card p-3", (state.status === "error" || (fieldError && state.status !== "done")) && "border-danger")}>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={state.status === "uploading" || state.status === "checking"}
          onChange={(e) => onChange(e.target.files?.[0])}
          aria-describedby={`${id}-status`}
          className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-lg file:border-2 file:border-ink file:bg-paper file:px-3 file:font-semibold"
        />
        {(state.status === "uploading" || state.status === "checking") && (
          <div className="mt-2 h-2 overflow-hidden rounded-full border border-ink bg-paper" role="progressbar" aria-valuenow={state.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Yükleme ilerlemesi">
            <div className="h-full bg-pine transition-all" style={{ width: `${state.progress}%` }} />
          </div>
        )}
        <p id={`${id}-status`} className={cn("mt-1.5 text-xs", state.status === "error" ? "text-danger" : "text-ink-soft")} aria-live="polite">
          {state.status === "uploading" && `Yükleniyor… %${state.progress}`}
          {state.status === "checking" && "Dosya güvenlik kontrolünden geçiriliyor…"}
          {state.status === "done" && <>✓ Yüklendi: <strong>{state.file?.name}</strong></>}
          {state.status === "error" && state.message}
          {state.status === "idle" && hint}
        </p>
        {fieldError && state.status !== "done" && <p className="mt-1 text-xs font-medium text-danger">{fieldError}</p>}
      </div>
    </div>
  );
}
