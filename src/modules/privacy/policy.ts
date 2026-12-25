/**
 * Saklama süreleri tek yerde: gizlilik sayfası bu değerleri gösterir, zamanlanmış iş bu değerleri uygular.
 * "Etkinlik bitince" = sonuç tarihi, yoksa Jam bitişi, yoksa arşivlenme anı (yalnızca tamamlanan etkinlikler).
 */
export const RETENTION = {
  unverifiedApplicationDays: 7,
  orphanUploadDays: 2,
  transcriptDaysAfterEvent: 180,
  /** Önceki yıl reddedilenlere öncelik verebilmek için başvuru kimliği bu süre boyunca gerekir */
  applicationDaysAfterEvent: 730,
  emailDays: 180,
  voteIpDays: 180,
  githubCacheDays: 180,
  auditIpDays: 365,
} as const;

export const durationText = (days: number) => (days % 365 === 0 ? `${days / 365} yıl` : days >= 60 && days % 30 === 0 ? `${days / 30} ay` : `${days} gün`);
