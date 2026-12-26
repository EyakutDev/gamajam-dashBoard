import { defineConfig } from "@playwright/test";

/**
 * Tarayıcı testleri. Önce derleme gerekir: npm run build && npm run test:e2e
 * Adı "_e2e" ile biten ayrı bir veritabanı kullanılır; her koşuda boşaltılıp örnek veriyle kurulur.
 */
const DB = process.env.E2E_DATABASE_URL ?? "postgresql://gamejam:gamejam@localhost:5432/gamejam_e2e";
if (!/_e2e(\?|$)/.test(DB)) throw new Error("E2E_DATABASE_URL adı _e2e ile bitmeli; testler bu veritabanını boşaltır.");
const env = { DATABASE_URL: DB, DIRECT_URL: DB, LOCAL_STORAGE_DIR: ".storage-e2e", SEED_PASSWORD: "Ornek12345!", APP_URL: "http://localhost:3000", GAMES_ORIGIN: "http://127.0.0.1:3000", S3_ENDPOINT: "", SMTP_HOST: "", RESEND_API_KEY: "" };
Object.assign(process.env, env);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    viewport: { width: 1280, height: 800 },
    screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined },
  },
  projects: [
    { name: "hazirlik", testMatch: /hazirlik\.setup\.ts/ },
    { name: "chromium", dependencies: ["hazirlik"] },
  ],
  webServer: { command: "npx tsx tests/e2e/veritabani.ts && npm run start", url: "http://localhost:3000/giris", timeout: 120_000, env, stdout: "ignore" },
});
