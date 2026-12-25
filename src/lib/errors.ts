/**
 * Merkezi hata modeli. Servisler bu hataları fırlatır; action/route katmanı bunları
 * kullanıcıya güvenli mesajlara çevirir. Beklenmeyen hatalar loglanır, ayrıntı sızdırılmaz.
 */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "BUSINESS_RULE"
  | "UNAVAILABLE"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  BUSINESS_RULE: 422,
  UNAVAILABLE: 503,
  INTERNAL: 500,
};

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public fieldErrors?: Record<string, string[] | undefined>,
  ) {
    super(message);
    this.name = "AppError";
  }
  get status() {
    return STATUS[this.code];
  }
}

export const unauthenticated = (m = "Bu işlem için giriş yapmalısınız.") => new AppError("UNAUTHENTICATED", m);
export const forbidden = (m = "Bu işlem için yetkiniz yok.") => new AppError("FORBIDDEN", m);
export const notFound = (m = "Kayıt bulunamadı.") => new AppError("NOT_FOUND", m);
export const conflict = (m: string) => new AppError("CONFLICT", m);
export const rule = (m: string) => new AppError("BUSINESS_RULE", m);
export const invalid = (m: string, fieldErrors?: Record<string, string[] | undefined>) =>
  new AppError("VALIDATION", m, fieldErrors);

/** Prisma benzersizlik ihlalini (P2002) yakalar. */
export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

export function toSafeError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (isUniqueViolation(e)) return conflict("Bu kayıt zaten mevcut.");
  // Arşiv kilidi veritabanı tetikleyicisinden gelir (migration: archive_guard)
  if (e instanceof Error && e.message.includes("ARCHIVED_EVENT")) return rule("Arşivlenmiş etkinliğin kayıtları değiştirilemez.");
  // Ayrıntılar yalnızca sunucu loguna gider; kullanıcıya genel mesaj.
  console.error("[unexpected]", e instanceof Error ? `${e.name}: ${e.message}` : e);
  return new AppError("INTERNAL", "Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.");
}
