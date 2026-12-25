import type { CertificateKind } from "@prisma/client";

export const KIND_LABEL: Record<CertificateKind, string> = { PARTICIPANT: "Katılımcı", INSTRUCTOR: "Eğitmen", ASSISTANT: "Yardımcı eğitmen", JURY: "Jüri", AWARD: "Ödül" };
export const KINDS = Object.keys(KIND_LABEL) as CertificateKind[];

/** Şablon metninde kullanılabilen değişkenler. */
export const KIND_VARS: Record<CertificateKind, string[]> = {
  PARTICIPANT: ["name", "eventName", "year"],
  INSTRUCTOR: ["name", "eventName", "year", "hours"],
  ASSISTANT: ["name", "eventName", "year", "hours"],
  JURY: ["name", "eventName", "year"],
  AWARD: ["name", "eventName", "year", "game", "award"],
};

export const unknownVars = (body: string, kind: CertificateKind) =>
  [...new Set([...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].filter((v) => !KIND_VARS[kind].includes(v));

// Karıştırılan karakterler (0/O, 1/I/L) yok; elle yazılırken hata azalır
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const NUMBER_RE = /^GJ-\d{4}-[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/;

/** Tahmin edilemez belge numarası: ardışık değildir, başkasının belgesi sayarak bulunamaz (~49 bit). */
export function certificateNumber(year: number, rand: (max: number) => number) {
  const block = () => Array.from({ length: 5 }, () => ALPHABET[rand(ALPHABET.length)]).join("");
  return `GJ-${year}-${block()}-${block()}`;
}

/** Kullanıcının yazdığı numarayı biçimler: küçük harf, boşluk ve eksik tire kabul edilir. */
export function normalizeNumber(v: string) {
  const s = v.toUpperCase().replace(/İ/g, "I").replace(/[^0-9A-Z]/g, "");
  const m = /^GJ(\d{4})(\w{5})(\w{5})$/.exec(s);
  const n = m ? `GJ-${m[1]}-${m[2]}-${m[3]}` : "";
  return NUMBER_RE.test(n) ? n : null;
}

const PLACES = ["", "birincilik", "ikincilik", "üçüncülük", "dördüncülük", "beşincilik"];
export const awardText = (category: string, place: number, places: number) =>
  places === 1 ? `“${category}” ödülünü` : `“${category}” kategorisinde ${PLACES[place] ? `${PLACES[place]} ödülünü` : `${place}. sıra ödülünü`}`;

export const hoursText = (minutes: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(minutes / 60);

export type Eligibility = { attendanceOk: boolean; rate: number; threshold: number; submitted: boolean };
export function participantBlockers(e: Eligibility, rules: { participantRequiresAttendance: boolean; participantRequiresSubmission: boolean }) {
  const out: string[] = [];
  if (rules.participantRequiresAttendance && !e.attendanceOk) out.push(`Devam %${e.rate} (şart %${e.threshold})`);
  if (rules.participantRequiresSubmission && !e.submitted) out.push("Kesinleşmiş oyun teslimi yok");
  return out;
}
