# BAÜN Game Jam

Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam'in bütün sürecini tek yerden yürüten web uygulaması:
başvuru, seçim, eğitim, yoklama, takım, oyun teslimi, jüri, sertifika, bütçe ve arşiv.

Her yıl yeni bir etkinlik açılır; kuralları, görünümü ve hikâyesi panelden değişir, eski yıllar arşivde kendi temasıyla kalır.

![Ana sayfa](docs/gorseller/ana-sayfa.webp)

> İleri İnternet Programlama dersi bireysel dönem projesi. Canlı site henüz yayında değil; adresi yayımlanınca buraya eklenecek.

## Neler yapar?

- **Başvuru ve seçim:** hikâyeli form, transkript yükleme, e-posta doğrulama, adayın GitHub çalışmaları, birbirini görmeyen puanlama, asil ve yedek liste, süresi dolunca kendiliğinden yedek çağırma.
- **Kamp:** eğitim programı, materyal, soru-cevap, değişen QR kodla yoklama, takvim aboneliği, eğitmen hakedişi.
- **Jam:** dengeli takım kurma, zamanı gelene kadar sunucudan çıkmayan tema, sürümlü oyun teslimi, tarayıcıda yalıtılmış oynatma, jüri ve halk oylaması.
- **Organizasyon:** hedefli duyuru (site, e-posta, Teams), fotoğraf galerisi ve canlı duvar, doğrulanabilir sertifika, bütçe, sponsor, ekipman, görev dağılımı.
- **Kullanım:** açık ve koyu tema, klavyeyle kullanım, Ctrl+K hızlı arama, telefona yüklenebilir uygulama.
- **Yönetim:** altı rapor (PDF, Excel, CSV), yıllar arası karşılaştırma, değiştirilemeyen denetim kaydı, salt okunur arşiv.

| Hikâyeli başvuru | Aday inceleme |
|---|---|
| ![Hikâyeli başvuru](docs/gorseller/basvuru.webp) | ![Aday inceleme](docs/gorseller/aday.webp) |
| **Jam kontrol** | **Raporlar** |
| ![Jam kontrol](docs/gorseller/jam.webp) | ![Raporlar](docs/gorseller/rapor.webp) |

## Hızlı başlangıç

Node.js 22 ve Docker gerekir.

```bash
git clone https://github.com/EyakutDev/gamajam-dashBoard.git && cd gamajam-dashBoard
npm ci
cp .env.example .env
sed -i.bak "s|^APP_SECRET=.*|APP_SECRET=\"$(openssl rand -base64 48 | tr -d '\n')\"|; s|^CRON_SECRET=.*|CRON_SECRET=\"$(openssl rand -hex 24)\"|" .env

docker compose up -d --wait
npx prisma migrate deploy && npm run depo:kur && npm run db:seed
npm run dev
```

http://localhost:3000 adresini açın. `organizator@example.com` ile girin, şifre `Ornek12345!`. Diğer roller ve canlıya alma: [kurulum](docs/kurulum.md).

## Teknoloji

Next.js 15, React 19, TypeScript, PostgreSQL 16, Prisma, Tailwind CSS 4, Zod · Docker Compose, Caddy, RustFS (S3) · Vitest, Playwright.
Neden bunlar: [mimari](docs/mimari.md#teknoloji-gerekçeleri).

## Belgeler

| Belge | İçinde ne var? |
|---|---|
| [Kurulum ve canlıya alma](docs/kurulum.md) | Yerel kurulum, demo hesapları, ortam değişkenleri, Vercel adımları, sorun giderme |
| [Kendi sunucunda yayın](docs/sunucu.md) | Tek komutla kurulum, güncelleme, yedek, geri yükleme |
| [Kullanım kılavuzu](docs/kullanim.md) | Her rolün adım adım yapacakları |
| [Mimari](docs/mimari.md) | Yapı, teknoloji gerekçeleri, önemli akışlar, "nereyi değiştirmeliyim?" |
| [Veri modeli](docs/veri-modeli.md) | ER diyagramları, tablolar, veritabanındaki kurallar |
| [Yetki matrisi](docs/yetki-matrisi.md) | Hangi işlemi hangi rol yapabilir |
| [API](docs/api.md) | HTTP adresleri ve hata kodları |
| [Tehdit analizi](docs/tehdit-analizi.md) | Güvenlik raporu: tehditler, önlemler, kabul edilen riskler |
| [Test raporu](docs/test-raporu.md) | Kabul, birim, entegrasyon, tarayıcı, eş zamanlılık ve yük testi sonuçları |
| [Yedekleme](docs/yedekleme.md) | Yedek alma ve geri yükleme |
| [Bilinen sınırlılıklar](docs/sinirliliklar.md) | Neyi yapmaz, neye dikkat etmeli |
| [Sürüm notları](CHANGELOG.md) | Ne zaman ne eklendi |

Yetki matrisi, veri modeli ve test raporu koddan üretilir; ilk ikisi koddan ayrışırsa CI hata verir.

## Komutlar

| Komut | Ne yapar? |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm test` | Birim ve entegrasyon testleri. Entegrasyon için `DATABASE_URL` ve `DIRECT_URL`, `gamejam_test` veritabanını göstermeli |
| `npm run test:e2e` | Tarayıcı testleri (önce `npm run build`) |
| `npm run test:rapor` | Bütün testleri çalıştırıp raporu yeniler |
| `npm run docs:uret` | Yetki matrisi ve veri modeli belgelerini yeniler |
| `npm run db:seed` | Örnek veri |
| `npm run yonetici` | İlk sistem yöneticisi |
| `npm run db:backup`, `npm run db:restore` | Yedek al, geri yükle |
