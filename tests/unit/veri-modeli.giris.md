# Veri modeli

> Diyagramlar ve tablo listesi `prisma/schema.prisma` dosyasından üretilir (`tests/unit/veri-modeli.test.ts`). Şema değişip
> belge yenilenmezse CI hata verir. Yenileme: `npm run docs:uret`.

## Nasıl okunur?

Modelin iki direği var: **`Event`** (etkinlik) ve **`User`** (kişi). Hemen her kayıt bir etkinliğe bağlıdır; bu yüzden aynı
sistem yıllarca kullanılabilir ve yeni etkinlik eskisine dokunmaz. Kişinin etkinlikteki görevi `User` üzerinde değil,
aradaki `EventRoleAssignment` tablosunda durur: aynı kişi 2026'da katılımcı, 2027'de jüri olabilir.

Bölüm diyagramlarında sadelik için `Event` ve `User` bağları çizilmez, altında yazıyla belirtilir.

## Normalizasyon

Tablolar üçüncü normal formdadır: bir bilgi tek yerde durur. Bilerek yapılan üç istisna var:

| Tekrar eden bilgi | Neden? |
|---|---|
| `Payout.hourlyRate`, `approvedMinutes`, `amount` | Onay anındaki tarife ve süre saklanır. Tarife sonra değişse de onaylı hakediş değişmez (KT-16). |
| `Certificate.title`, `body`, `holderName` | Belge, verildiği günkü metniyle kalır. Şablonun değişmesi eski belgeleri değiştirmez. |
| `TeamMember.eventId` | Takımdan da bulunabilirdi; "bir kişi bir etkinlikte tek takımda olur" kuralını veritabanı kısıtıyla korumak için tutulur. |

**JSON alanlar** yalnızca biçimi etkinlikten etkinliğe değişen ve üzerinde sorgu çalışmayan veriler içindir: `Event.settings`
(iş kuralları), `EventTheme.homeLayout`, `Application.extra` (etkinliğe özel form alanları), `TeamGeneration.config/result`
(takım ön izlemesi) ve `AuditLog.before/after`. Ayarlar okunurken ve yazılırken Zod şemasından geçer (`src/modules/events/settings.ts`).

## Kuralları veritabanı da korur

Uygulamadaki bir hata ya da aynı anda gelen iki istek kuralı bozamasın diye önemli kurallar tablo düzeyindedir.

| Kural | Nasıl korunuyor? |
|---|---|
| Aynı etkinliğe ikinci başvuru olmaz | `Application (eventId, studentNo)` ve `(eventId, email)` benzersiz |
| Bir eğitimde kişi başı tek yoklama | `Attendance (trainingId, userId)` benzersiz |
| Bir etkinlikte tek takım | `TeamMember (eventId, userId)` benzersiz |
| Hesap başına tek oy | `PublicVote (eventId, userId)` benzersiz |
| Jüri başına oyuna tek değerlendirme | `JuryEvaluation (gameId, juryId)` benzersiz |
| Aynı sürüm numarası iki kez verilmez | `GameSubmission (gameId, version)` benzersiz |
| Aynı belge iki kez düzenlenmez, iptalden sonra yenisi verilebilir | `Certificate.activeKey` benzersiz; iptalde boşalır |
| Aynı bildirim iki kez gitmez | `Notification (userId, dedupeKey)` benzersiz |
| Tutar, adet ve kapasite negatif olamaz | `CHECK` kısıtları (`BudgetItem`, `BudgetCategory`, `Equipment`, `Workspace`, `EquipmentAllocation`) |
| Ekipman ya takıma ya çalışma alanına verilir | `CHECK (num_nonnulls("teamId", "workspaceId") = 1)` |
| **Arşivlenen etkinlik değişmez** | `archive_guard` tetikleyicileri: etkinlik, tema, takım, oyun, ödül, eğitim, sponsor ve SSS kayıtlarında ekleme, güncelleme ve silme reddedilir |
| **Denetim kaydı değişmez ve silinmez** | `audit_log_guard` tetikleyicisi. Tek istisna saklama süresi dolan kişisel alanların boşaltılmasıdır |

## Aynı anda gelen istekler

| Durum | Yöntem | Kod |
|---|---|---|
| Son kontenjana iki kabul | Etkinlik satırı `SELECT … FOR UPDATE` ile kilitlenir, sayım kilit altında yapılır | `applications/selection.ts` |
| Süre onayı ile hakediş onayı | Eğitim satırı kilitlenir; ayrıca güncelleme "durum hâlâ beklemede ise" koşuluyla yapılır | `camp/payouts.ts` |
| Tek kullanımlık bağlantı | "Kullanılmamışsa kullanıldı yap" tek SQL cümlesidir; ikinci istek 0 satır günceller ve reddedilir | `auth/tokens.ts` |
| Takım ön izlemesini iki kişinin uygulaması | Ön izleme durumunu ilk değiştiren kazanır, takımlar aynı işlem içinde kurulur | `jam/teams.ts` |
| Aynı e-postayı iki işlemin göndermesi | Mesaj "gönderiliyor" durumuna koşullu geçirilir | `notify/email.ts` |
| Çift oy, çift yoklama, çift başvuru | Benzersizlik kısıtına güvenilir; hata yakalanıp anlaşılır mesaja çevrilir | `votes.ts`, `attendance.ts`, `public.ts` |
| Ekipman, çalışma alanı kapasitesi, sponsor tahsilatı | İlgili satır kilitlenir, kalan miktar kilit altında hesaplanır | `organization/` |
| Hız sınırı sayacı | Tek `INSERT … ON CONFLICT DO UPDATE` | `lib/rate-limit.ts` |

## Silme davranışı

- **Etkinlik silinirse** ona ait kayıtlar da silinir (`Cascade`). Arşivlenen etkinlik ekrandan silinemez.
- **Kişi silinmez, anonimleştirilir.** Silme talebinde ad ve iletişim bilgileri kalkar, satır kalır; takım, puan ve ödeme kayıtları bozulmaz (`src/modules/privacy/retention.ts`).
- **Yan bilgi silinirse kayıt kalır** (`SetNull`): görevin sorumlusu, medyanın albümü, belgenin şablonu.

## Değişiklik nasıl yapılır?

1. `prisma/schema.prisma` düzenlenir.
2. `npm run db:migrate -- --name kisa_aciklama` SQL dosyasını üretir. Dosya okunur; veri taşıma gerekiyorsa elle eklenir.
3. `npm run docs:uret` bu belgeyi yeniler.

Üretimde migrasyonlar dağıtım sırasında `prisma migrate deploy` ile uygulanır. Uygulanmış migrasyon dosyası değiştirilmez.
