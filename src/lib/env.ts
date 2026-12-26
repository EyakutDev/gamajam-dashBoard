import { z } from "zod";

/**
 * Ortam değişkenleri tek noktadan, tip güvenli okunur. Gizli değerler yalnızca sunucuda kullanılır
 * (bu dosya "server-only" modüllerden içe aktarılır).
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1),
  APP_SECRET: z.string().min(32).default("dev-only-secret-change-me-0123456789abcdef"),
  CRON_SECRET: z.string().min(16).default("dev-cron-secret-123456"),
  ALLOWED_EMAIL_DOMAINS: z.string().default("ogr.balikesir.edu.tr,balikesir.edu.tr"),
  STUDENT_EMAIL_DOMAIN: z.string().default("ogr.balikesir.edu.tr"),
  // E-posta
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default("BAÜN Game Jam <noreply@gamejam.local>"),
  // Dosya depolama (S3 uyumlu: MinIO / Cloudflare R2). S3 boşsa dosyalar bu klasöre yazılır
  LOCAL_STORAGE_DIR: z.string().default(".storage"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PRIVATE_BUCKET: z.string().default("gamejam-private"),
  S3_PUBLIC_BUCKET: z.string().default("gamejam-public"),
  /** Genel dosyaların ve HTML5 oyunların sunulduğu AYRI origin (ör. https://cdn.gamejam.example) */
  PUBLIC_FILES_URL: z.string().default("http://localhost:9000/gamejam-public"),
  GAMES_ORIGIN: z.string().default("http://localhost:9000"),
  // GitHub
  GITHUB_TOKEN: z.string().optional(),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Geçersiz ortam değişkenleri", parsed.error.flatten().fieldErrors);
    throw new Error("Geçersiz ortam değişkenleri");
  }
  // Kod herkese açık: varsayılan anahtarlar üretimde herkesin bildiği anahtar olur
  if (parsed.data.NODE_ENV === "production" && (parsed.data.APP_SECRET.startsWith("dev-only") || parsed.data.CRON_SECRET.startsWith("dev-"))) {
    throw new Error("Üretimde APP_SECRET ve CRON_SECRET ayarlanmalıdır");
  }
  return parsed.data;
}

export const env = load();
