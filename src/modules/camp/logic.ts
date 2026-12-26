/**
 * Kamp modülünün saf (veritabanı ve oturumdan bağımsız) iş kuralları.
 * Hakediş, tarife önceliği, QR yoklama ve devam oranı burada hesaplanır; birim testleri bu dosyayı sınar.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type StaffRoleT = "INSTRUCTOR" | "ASSISTANT";
export type AttendanceStatusT = "PRESENT" | "LATE" | "EXCUSED" | "ABSENT";

/* ── Tarife önceliği ── */
export type RateCardLike = { id: string; role: StaffRoleT; userId: string | null; trainingId: string | null; hourlyRate: number | string | { toString(): string }; isActive: boolean };

/** Öncelik: kişi+eğitim (4) > kişi (3) > eğitim (2) > rol varsayılanı (1). Eşit öncelikte en son eklenen (dizide sonra gelen) kazanır. */
export function rateSpecificity(c: RateCardLike, q: { userId: string; trainingId: string; role: StaffRoleT }): number {
  if (!c.isActive || c.role !== q.role) return 0;
  if (c.userId && c.userId !== q.userId) return 0;
  if (c.trainingId && c.trainingId !== q.trainingId) return 0;
  if (c.userId && c.trainingId) return 4;
  if (c.userId) return 3;
  if (c.trainingId) return 2;
  return 1;
}

export function resolveRate<T extends RateCardLike>(cards: T[], q: { userId: string; trainingId: string; role: StaffRoleT }): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const c of cards) {
    const s = rateSpecificity(c, q);
    if (s > 0 && s >= bestScore) { best = c; bestScore = s; }
  }
  return best;
}

export const RATE_LEVEL_LABEL: Record<number, string> = { 4: "Kişi + eğitim", 3: "Kişiye özel", 2: "Eğitime özel", 1: "Rol varsayılanı" };

/* ── Para hesabı (kuruş cinsinden tamsayı; kayan nokta hatası yok) ── */
export function toCents(v: number | string | { toString(): string }): number {
  const s = String(v).trim().replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Geçersiz tutar: ${s}`);
  const [i, f = ""] = s.replace("-", "").split(".");
  const cents = Number(i) * 100 + Number((f + "00").slice(0, 2));
  return s.startsWith("-") ? -cents : cents;
}
export const fromCents = (c: number) => (c / 100).toFixed(2);

/** Tutar = dakika × saatlik ücret / 60, kuruşa yuvarlanır (yarım kuruş yukarı). */
export function payoutAmountCents(minutes: number, hourlyRate: number | string | { toString(): string }) {
  if (!Number.isInteger(minutes) || minutes < 0) throw new Error("Süre negatif olamaz.");
  return Math.round((minutes * toCents(hourlyRate)) / 60);
}

/* ── QR yoklama ── */
export const QR_GRACE_WINDOWS = 1; // bir önceki pencere de kabul edilir (ekran yenilenirken okutan kaybetmesin)

export function qrWindow(nowMs: number, validitySec: number) {
  return Math.floor(nowMs / 1000 / validitySec);
}

function sig(payload: string, secret: string) {
  return createHmac("sha256", secret).update(`qr:${payload}`).digest("base64url").slice(0, 22);
}

/** Kısa ömürlü yoklama anahtarı: eğitim kimliği + zaman penceresi + HMAC. Sunucuda durum tutmaz. */
export function signQr(trainingId: string, nowMs: number, validitySec: number, secret: string) {
  const w = qrWindow(nowMs, validitySec);
  return `${trainingId}.${w.toString(36)}.${sig(`${trainingId}.${w}`, secret)}`;
}

export type QrCheck = { ok: true; trainingId: string } | { ok: false; reason: "invalid" | "expired" };

export function verifyQr(token: string, nowMs: number, validitySec: number, secret: string): QrCheck {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "invalid" };
  const [trainingId, wRaw, given] = parts;
  const w = parseInt(wRaw, 36);
  if (!trainingId || !Number.isFinite(w) || !/^[a-z0-9]{1,40}$/i.test(trainingId)) return { ok: false, reason: "invalid" };
  const expected = sig(`${trainingId}.${w}`, secret);
  const a = Buffer.from(given), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "invalid" };
  const cur = qrWindow(nowMs, validitySec);
  if (w > cur || cur - w > QR_GRACE_WINDOWS) return { ok: false, reason: "expired" };
  return { ok: true, trainingId };
}

/** Yoklama penceresi: başlangıçtan 15 dk önce açılır, bitişte kapanır. */
export const CHECKIN_OPENS_BEFORE_MIN = 15;
export function checkInOpen(nowMs: number, t: { startsAt: Date; endsAt: Date; status: string }) {
  if (t.status === "CANCELLED") return false;
  return nowMs >= t.startsAt.getTime() - CHECKIN_OPENS_BEFORE_MIN * 60e3 && nowMs <= t.endsAt.getTime();
}

export function statusForCheckIn(nowMs: number, startsAt: Date, lateAfterMinutes: number): AttendanceStatusT {
  return nowMs > startsAt.getTime() + lateAfterMinutes * 60e3 ? "LATE" : "PRESENT";
}

/* ── Devam oranı ── */
export type AttendanceRules = { threshold: number; warnBelow: number; lateWeight: number; excusedCountsAsPresent: boolean };

/**
 * Devam oranı yalnızca gerçekleşmiş (başlamış ve iptal edilmemiş) eğitimler üzerinden hesaplanır.
 * Kaydı olmayan geçmiş eğitim "gelmedi" sayılır. Mazeretli, ayara göre ya tam katılım sayılır ya da paydadan düşülür.
 */
export function attendanceSummary(
  trainings: { id: string; startsAt: Date; status: string }[],
  records: { trainingId: string; status: AttendanceStatusT }[],
  rules: AttendanceRules,
  nowMs = Date.now(),
) {
  const held = trainings.filter((t) => t.status !== "CANCELLED" && t.startsAt.getTime() <= nowMs);
  const by = new Map(records.map((r) => [r.trainingId, r.status]));
  const counts = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0 };
  let score = 0, denom = 0;
  for (const t of held) {
    const st = by.get(t.id) ?? "ABSENT";
    counts[st]++;
    if (st === "EXCUSED") {
      if (rules.excusedCountsAsPresent) { score += 1; denom += 1; }
      continue;
    }
    denom += 1;
    if (st === "PRESENT") score += 1;
    else if (st === "LATE") score += rules.lateWeight;
  }
  const rate = denom ? Math.round((score / denom) * 1000) / 10 : 100;
  const state = rate < rules.threshold ? "BELOW" : rate < rules.warnBelow ? "WARN" : "OK";
  return { rate, counts, held: held.length, state: state as "BELOW" | "WARN" | "OK", eligible: rate >= rules.threshold };
}

/* ── iCalendar (RFC 5545) ── */
function icsEscape(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
/** 75 sekizliği aşan satırlar katlanır (RFC 5545 §3.1). */
function fold(line: string) {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = " " + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
}

export function buildIcs(cal: { name: string; prodId?: string }, events: { uid: string; title: string; description?: string | null; location?: string | null; startsAt: Date; endsAt: Date; cancelled?: boolean; url?: string; updatedAt?: Date }[]) {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:${cal.prodId ?? "-//BAUN Game Jam//Platform//TR"}`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(cal.name)}`, "X-WR-TIMEZONE:Europe/Istanbul", "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${icsDate(e.updatedAt ?? new Date())}`, `DTSTART:${icsDate(e.startsAt)}`, `DTEND:${icsDate(e.endsAt)}`,
      `SUMMARY:${icsEscape((e.cancelled ? "İPTAL: " : "") + e.title)}`,
      ...(e.description ? [`DESCRIPTION:${icsEscape(e.description)}`] : []),
      ...(e.location ? [`LOCATION:${icsEscape(e.location)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      `STATUS:${e.cancelled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Takvim aboneliği bağlantısı için imza (kullanıcı + etkinlik); oturum gerektirmeden takvim uygulamaları okuyabilsin. */
export function calendarSig(userId: string, eventId: string, secret: string) {
  return createHmac("sha256", secret).update(`ics:${userId}:${eventId}`).digest("base64url").slice(0, 32);
}

/** Takvim görünümü: eğitim olan haftalar, pazartesiden pazara; günler Türkiye saatine göredir. Boş haftalar atlanır. */
export function calendarWeeks<T extends { startsAt: Date }>(items: T[]) {
  const key = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const byDay = new Map<string, T[]>();
  for (const t of [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) byDay.set(key(t.startsAt), [...(byDay.get(key(t.startsAt)) ?? []), t]);
  const mondays = new Set([...byDay.keys()].map((d) => { const x = new Date(`${d}T00:00:00Z`); return x.getTime() - ((x.getUTCDay() + 6) % 7) * 864e5; }));
  return [...mondays].map((m) => Array.from({ length: 7 }, (_, i) => { const date = new Date(m + i * 864e5).toISOString().slice(0, 10); return { date, items: byDay.get(date) ?? [] }; }));
}
