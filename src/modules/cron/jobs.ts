import "server-only";

/**
 * Modüllerin zamanlanmış işleri burada toplanır (tema açıklama, teslim kesinleştirme, sonuç açıklama…).
 * Her iş idempotent olmalıdır. Modüller tembel yüklenir: cron dışındaki isteklerin paketine girmez.
 */
export const cronJobs: Record<string, () => Promise<unknown>> = {
  "announcements": async () => (await import("@/modules/announce/service")).dispatchDue(),
  reminders: async () => (await import("@/modules/announce/reminders")).runReminders(),
  "jam.theme": async () => (await import("@/modules/jam/control")).announceRevealedThemes(),
  "jam.autoFinalize": async () => (await import("@/modules/jam/games")).autoFinalize(),
  "jam.results": async () => (await import("@/modules/jam/jury")).announceResults(),
  retention: async () => (await import("@/modules/privacy/retention")).runRetention(),
  certificates: async () => (await import("@/modules/certificates/service")).autoIssue(),
};
