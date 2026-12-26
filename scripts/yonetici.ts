/**
 * İlk sistem yöneticisini oluşturur: npm run yonetici -- ad.soyad@balikesir.edu.tr "Ad" "Soyad"
 * Şifre burada belirlenmez; 24 saat geçerli, tek kullanımlık bir bağlantı yazdırılır ve kişi şifresini kendisi seçer.
 * Kayıtlı bir kişiye verilirse o hesabı yönetici yapar. Bundan sonraki yöneticiler panelden atanır.
 */
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { issueToken } from "@/modules/auth/tokens";

(async () => {
  const [email, firstName, lastName] = process.argv.slice(2);
  const eposta = z.email().safeParse(email?.toLowerCase());
  if (!eposta.success) throw new Error('Kullanım: npm run yonetici -- ad.soyad@balikesir.edu.tr "Ad" "Soyad"');
  const eski = await db.user.findUnique({ where: { email: eposta.data } });
  if (!eski && (!firstName || !lastName)) throw new Error("Bu e-posta kayıtlı değil; ad ve soyadı da yazın.");
  const u = eski ? await db.user.update({ where: { id: eski.id }, data: { systemRole: "ADMIN", isActive: true } }) : await db.user.create({ data: { email: eposta.data, firstName, lastName, systemRole: "ADMIN" } });
  await audit({ action: "user.system_role", entityType: "User", entityId: u.id, after: { admin: true }, reason: "Komut satırından" });
  console.log(`${u.firstName} ${u.lastName} artık sistem yöneticisi.`);
  if (u.passwordHash) return console.log(`Şifresi zaten var: ${env.APP_URL}/giris`);
  console.log(`Şifre belirleme bağlantısı (24 saat, tek kullanımlık):\n${env.APP_URL}/hesap/aktivasyon?token=${await issueToken("ACCOUNT_ACTIVATION", 24 * 60, { userId: u.id })}`);
})().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => db.$disconnect());
