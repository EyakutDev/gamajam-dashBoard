/** Rapor hesapları: veritabanına dokunmayan saf fonksiyonlar. */
export type AppRow = { status: string; invite: string | null };
export type Outcome = { label: string; applied: number; accepted: number; confirmed: number; waitlisted: number; rejected: number; rate: number | null };

export const percent = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

/** Kabul edilen: davet gönderilmiş herkes. Daveti reddeden ya da süresi dolan da kabul edilmiş sayılır, onaylayan ayrıca gösterilir. */
export const wasAccepted = (a: AppRow) => a.status === "ACCEPTED" || a.invite !== null;

export function outcome(label: string, apps: AppRow[]): Outcome {
  const accepted = apps.filter(wasAccepted).length;
  const n = (s: string) => apps.filter((a) => a.status === s).length;
  return { label, applied: apps.length, accepted, confirmed: apps.filter((a) => a.invite === "CONFIRMED").length, waitlisted: n("WAITLISTED"), rejected: n("REJECTED"), rate: percent(accepted, apps.length) };
}

export function groupOutcomes<T extends AppRow>(apps: T[], key: (a: T) => string, order: "count" | "label" = "count"): Outcome[] {
  const groups = new Map<string, T[]>();
  for (const a of apps) {
    const k = key(a), g = groups.get(k);
    if (g) g.push(a);
    else groups.set(k, [a]);
  }
  const rows = [...groups].map(([k, v]) => outcome(k, v));
  return rows.sort((a, b) => (order === "count" ? b.applied - a.applied : 0) || a.label.localeCompare(b.label, "tr", { numeric: true }));
}

const DAY = 86400e3;
/** İstanbul gününe göre (UTC+3) günlük sayım. Aradaki boş günler 0 yazılır; 62 günden uzun aralık haftalık toplanır. */
export function timeline(dates: Date[]): { start: Date; n: number; weekly: boolean }[] {
  if (!dates.length) return [];
  const day = (d: Date) => Math.floor((d.getTime() + 3 * 3600e3) / DAY);
  const days = dates.map(day);
  const min = Math.min(...days), max = Math.max(...days);
  const step = max - min + 1 > 62 ? 7 : 1;
  const out = Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => ({ start: new Date((min + i * step) * DAY - 3 * 3600e3), n: 0, weekly: step === 7 }));
  for (const d of days) out[Math.floor((d - min) / step)].n++;
  return out;
}

export const average = (v: number[]) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);
