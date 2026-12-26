import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;

export function slugify(s: string) {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", İ: "i" };
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüİ]/g, (c) => map[c] ?? c)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 60);
}

// Biçimleyici kurmak biçimlemekten çok daha pahalıdır; uzun tablolarda fark ettiği için bir kez kurulur
const TZ = "Europe/Istanbul";
const timeFmt = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dateFmt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: TZ });
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
const moneyFmt = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });

export const formatTime = (d: Date | string) => timeFmt.format(new Date(d));

export const formatDate = (d: Date | string | null | undefined, withTime = false) =>
  d ? (withTime ? dateTimeFmt : dateFmt).format(new Date(d)) : "—";

export const formatMoney = (v: number | string | { toString(): string }) =>
  moneyFmt.format(Number(v.toString()));

/** Basit {{değişken}} şablon doldurma – HTML kaçışı çağıran tarafın sorumluluğunda. */
export function renderTemplate(tpl: string, vars: Record<string, string | number | null | undefined>) {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(vars[k] ?? ""));
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
