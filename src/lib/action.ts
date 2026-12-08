import "./zod-tr";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { AppError, invalid, toSafeError, type ErrorCode } from "./errors";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; code: ErrorCode; fieldErrors?: Record<string, string[] | undefined> };

export const initialActionState: ActionResult = { ok: true };

/**
 * Tüm server action'lar bu sarmalayıcıdan geçer: hatalar güvenli mesaja çevrilir,
 * Next.js'in redirect/notFound sinyalleri korunur.
 */
export async function runAction<T>(fn: () => Promise<T>, successMessage?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message: successMessage };
  } catch (e) {
    unstable_rethrow(e);
    const err = toSafeError(e);
    return { ok: false, error: err.message, code: err.code, fieldErrors: err.fieldErrors };
  }
}

/** Zod ile doğrula; hata durumunda alan bazlı mesajlarla VALIDATION fırlat. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of r.error.issues) {
      const k = issue.path.join(".") || "_";
      (fieldErrors[k] ??= []).push(issue.message);
    }
    throw invalid("Lütfen işaretli alanları düzeltin.", fieldErrors);
  }
  return r.data;
}

/** FormData → düz nesne (aynı isimli alanlar diziye dönüşür, boş string → undefined). */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    const val = typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v;
    if (k in out) {
      const prev = out[k];
      out[k] = Array.isArray(prev) ? [...prev, val] : [prev, val];
    } else out[k] = val;
  }
  return out;
}

export { AppError };
