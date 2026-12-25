"use client";

import { useRef, useState } from "react";
import { uploadFile } from "@/components/file-upload";
import { useFormResult } from "@/components/ui/form";
import { cn } from "@/lib/utils";

type Row = { key: number; name: string; preview: string | null; progress: number; state: "wait" | "up" | "check" | "done" | "error"; id?: string; message?: string };
const TEXT = { wait: "Sırada", up: "Yükleniyor", check: "Hazırlanıyor", done: "Hazır", error: "Yüklenemedi" } as const;

/** Bir seferde birden çok fotoğraf/video: sırayla yüklenir, hazır olanların kimliği forma eklenir. */
export function MediaUploads({ name, eventId, max }: { name: string; eventId: string; max: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState(false);
  const next = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const form = useFormResult();
  const error = !form.ok ? form.fieldErrors?.[name]?.join(" ") : undefined;
  const set = (key: number, p: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));

  function add(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, max - rows.length);
    const fresh = files.map((f) => ({ f, key: next.current++ }));
    setRows((r) => [...r, ...fresh.map(({ f, key }): Row => ({ key, name: f.name, preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null, progress: 0, state: "wait" }))]);
    for (const { f, key } of fresh)
      queue.current = queue.current.then(async () => {
        set(key, { state: "up" });
        try {
          const d = await uploadFile(f, "MEDIA", eventId, (progress) => set(key, { progress }), () => set(key, { state: "check" }));
          set(key, { state: "done", id: d.id });
        } catch (e) {
          set(key, { state: "error", message: e instanceof Error ? e.message : undefined });
        }
      });
  }
  const remove = (r: Row) => { if (r.preview) URL.revokeObjectURL(r.preview); setRows((x) => x.filter((y) => y.key !== r.key)); };
  const busy = rows.some((r) => r.state !== "done" && r.state !== "error");

  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cn("flex min-h-40 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border-2 border-dashed border-ink bg-card p-5 text-center focus-within:outline-3 focus-within:outline-info", over && "bg-highlight/30", error && !rows.length && "border-danger")}
      >
        <span className="text-lg font-bold">Fotoğraf ya da video seç</span>
        <span className="text-sm text-ink-soft">Buraya sürükleyebilirsin. En fazla {max} dosya; fotoğraf 15 MB, video 50 MB (MP4, WebM).</span>
        <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="sr-only" disabled={rows.length >= max} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </label>
      {error && !rows.length && <p className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
      {rows.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 border-b-2 border-line pb-2">
              {r.preview ? <img src={r.preview} alt="" className="size-14 shrink-0 object-cover" /> : <span className="flex size-14 shrink-0 items-center justify-center bg-[#1b2c25] text-xs font-bold text-[#f5eedd]">VİDEO</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{r.name}</span>
                <span className={cn("block text-xs text-ink-soft", r.state === "error" && "text-danger", r.state === "done" && "text-pine")}>{r.state === "error" ? (r.message ?? TEXT.error) : TEXT[r.state]}{r.state === "up" && ` %${r.progress}`}</span>
              </span>
              {r.id && <input type="hidden" name={name} value={r.id} />}
              <button type="button" onClick={() => remove(r)} disabled={r.state === "up" || r.state === "check"} aria-label={`${r.name} dosyasını çıkar`} className="min-h-9 px-2 text-sm font-semibold underline disabled:opacity-40">Çıkar</button>
            </li>
          ))}
        </ul>
      )}
      {/* Yükleme sürerken form gönderilmez: yarım kalan dosyalar sessizce atlanmasın */}
      <input type="hidden" name="pendingUploads" value={busy ? "1" : ""} />
      {busy && <p className="mt-2 text-sm">Yüklemeler bitince paylaşabilirsin.</p>}
    </div>
  );
}
