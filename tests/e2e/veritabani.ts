/** Tarayıcı testlerinin veritabanını ve dosya klasörünü sıfırdan kurar. */
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

(async () => {
  if (!/_e2e(\?|$)/.test(process.env.DATABASE_URL ?? "") || process.env.LOCAL_STORAGE_DIR !== ".storage-e2e") throw new Error("Yalnızca _e2e veritabanı boşaltılabilir.");
  const db = new PrismaClient();
  await db.$executeRawUnsafe("DROP SCHEMA public CASCADE");
  await db.$executeRawUnsafe("CREATE SCHEMA public");
  await db.$disconnect();
  rmSync(".storage-e2e", { recursive: true, force: true });
  for (const c of ["npx prisma migrate deploy", "npm run depo:kur", "npm run db:seed"]) execSync(c, { stdio: "inherit" });
})().catch((e) => { console.error(e); process.exit(1); });
