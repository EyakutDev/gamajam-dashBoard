import "server-only";

/**
 * Modüllerin zamanlanmış işleri burada toplanır (eğitim hatırlatmaları, sonuç açıklama, sertifika üretimi…).
 * Her iş idempotent olmalıdır.
 */
export const cronJobs: Record<string, () => Promise<unknown>> = {};
