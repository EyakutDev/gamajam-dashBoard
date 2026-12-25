import { formatDate } from "@/lib/utils";
import { fieldLabel, valueLabel } from "./labels";

type Json = unknown;
export type Change = { field: string; from: string | null; to: string | null };
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === "object" && !Array.isArray(v);
export const ID = /^c[a-z0-9]{24}$/;

/** Nesneyi düz yollara açar; diziler tek değer sayılır. */
function flatten(v: Json, prefix = "", out = new Map<string, Json>()) {
  if (isObj(v)) for (const [k, x] of Object.entries(v)) flatten(x, prefix ? `${prefix}.${k}` : k, out);
  else if (prefix) out.set(prefix, v);
  return out;
}

const empty = (v: Json) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
const numeric = (v: Json) => (typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) ? Number(v) : null);
function same(a: Json, b: Json) {
  if (empty(a) && empty(b)) return true;
  if (empty(a) || empty(b)) return false;
  const [x, y] = [numeric(a), numeric(b)];
  return x !== null && y !== null ? x === y : JSON.stringify(a) === JSON.stringify(b);
}

export function show(v: Json, names: Map<string, string>): string | null {
  if (empty(v)) return null;
  if (typeof v === "boolean") return v ? "Evet" : "Hayır";
  if (Array.isArray(v)) return v.map((x) => show(x, names) ?? "—").join(", ");
  if (isObj(v)) return Object.entries(v).filter(([k, x]) => k !== "id" && !empty(x)).map(([k, x]) => `${fieldLabel(k, names)}: ${show(x, names)}`).join(" · ");
  const s = String(v);
  if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s)) return formatDate(s, true);
  if (ID.test(s)) return names.get(s) ?? "Silinmiş kayıt";
  const label = valueLabel(s) ?? s;
  return label.length > 400 ? `${label.slice(0, 400)}…` : label;
}

/**
 * Eski ve yeni değerden okunur değişiklik listesi. Eski kayıt satırın tamamını, yenisi yalnızca formu içerebildiği için
 * iki taraf da doluysa sadece yeni tarafta bulunan ve gerçekten değişen alanlar gösterilir.
 */
export function changes(before: Json, after: Json, names: Map<string, string>): Change[] {
  const a = flatten(before), b = flatten(after);
  const keys = b.size ? [...b.keys()].filter((k) => !a.size || !same(a.get(k), b.get(k))) : [...a.keys()];
  return keys.map((k) => ({ field: fieldLabel(k, names), from: show(a.get(k), names), to: show(b.get(k), names) })).filter((c) => c.from !== c.to);
}

/** Kayıttaki kimlikler (ada çevrilmek üzere): alan adı olarak da değer olarak da geçebilir. */
export function idsIn(...values: Json[]): string[] {
  const out = new Set<string>();
  const walk = (v: Json) => {
    if (typeof v === "string") { if (ID.test(v)) out.add(v); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { walk(k); walk(x); }
  };
  values.forEach(walk);
  return [...out];
}
