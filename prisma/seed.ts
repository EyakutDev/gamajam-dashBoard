/**
 * Örnek veri: npm run db:seed
 * Aşama başına bir etkinlik kurar (başvuru açık, eğitimde, jam sürüyor, jüri ve oylamada, arşivde) ve her rol için
 * bir hesap açar. Bütün kişiler ve kurumlar uydurmadır; e-postalar gerçek kutusu olamayan example.com adresleridir.
 * Yeniden çalıştırılırsa etkinliklere dokunmaz, yalnızca bu hesapların şifresini yeniler.
 */
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { passwordPolicy } from "@/lib/password";
import { seedFaculties } from "./seed-base";
import { ornekVeri, ROLLER } from "./seed/kur";

const yerel = /@(localhost|127\.0\.0\.1|postgres)[:/]/.test(process.env.DATABASE_URL ?? "");
// Kod herkese açık: internetteki kurulumda bilinen bir şifre asla kullanılmaz
const sifre = process.env.SEED_PASSWORD || (yerel ? "Ornek12345!" : randomBytes(12).toString("base64url") + "aA1!");

(async () => {
  if (!passwordPolicy.test(sifre)) throw new Error(`SEED_PASSWORD uygun değil: ${passwordPolicy.message}`);
  await seedFaculties(db);
  if (process.argv.includes("--yalniz-temel")) return console.log("Fakülte ve bölümler hazır.");
  await ornekVeri(sifre);
  console.log(`\nHesaplar (şifre: ${sifre})`);
  for (const [k, [, , giris]] of Object.entries(ROLLER)) if (giris) console.log(`  ${k}@example.com`);
})()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => db.$disconnect());
