# Kurulum ve canlıya alma

- [Yerel kurulum](#yerel-kurulum)
- [Örnek veri ve demo hesapları](#örnek-veri-ve-demo-hesapları)
- [Ortam değişkenleri](#ortam-değişkenleri)
- [Canlıya alma](#canlıya-alma)
- [Sorun giderme](#sorun-giderme)

## Yerel kurulum

Gerekenler: Node.js 22, Docker (Compose ile), Git.

```bash
git clone https://github.com/EyakutDev/gamajam-dashBoard.git
cd gamajam-dashBoard
npm ci

cp .env.example .env
# .env içindeki APP_SECRET ve CRON_SECRET boş gelir, doldurulmadan uygulama açılmaz:
#   APP_SECRET   → openssl rand -base64 48
#   CRON_SECRET  → openssl rand -hex 24

docker compose up -d --wait   # PostgreSQL, S3 deposu, sahte posta kutusu
npx prisma migrate deploy     # tabloları kurar
npm run depo:kur              # dosya kovalarını hazırlar
npm run db:seed               # örnek veri (isteğe bağlı)
npm run dev                   # http://localhost:3000
```

| Adres | Ne var? |
|---|---|
| http://localhost:3000 | Site |
| http://localhost:8025 | Uygulamanın gönderdiği e-postalar (Mailpit) |
| http://localhost:9001 | Dosya deposunun yönetim ekranı (`gamejam` / `gamejam-yerel`) |

**Docker yoksa** PostgreSQL 16 yeterlidir. `.env` içinde `S3_ENDPOINT=""`, `SMTP_HOST=""` ve
`GAMES_ORIGIN="http://127.0.0.1:3000"` yapın: dosyalar `.storage` klasörüne yazılır, e-postalar terminale basılır.

Zamanlanmış işler (planlı duyuru, hatırlatma, tema açıklama, sonuç) yerelde kendiliğinden çalışmaz. Denemek için:

```bash
curl -X POST http://localhost:3000/api/cron -H "Authorization: Bearer $CRON_SECRET"
```

## Örnek veri ve demo hesapları

`npm run db:seed` her aşamadan bir etkinlik kurar: başvurusu açık, eğitimleri süren, Jam'i süren, jüri ve oylamada olan, arşivlenmiş.
Bütün kişiler ve kurumlar uydurmadır; `example.com` adreslerine posta gönderilmez.

| Hesap | Rol |
|---|---|
| `yonetici@example.com` | Sistem yöneticisi |
| `organizator@example.com` | Organizatör |
| `egitmen@example.com` | Eğitmen |
| `asistan@example.com` | Yardımcı eğitmen |
| `juri@example.com` | Jüri |
| `katilimci@example.com` | Katılımcı (programcı) |
| `katilimci2@example.com` | Katılımcı (tasarımcı) |
| `ziyaretci@example.com` | Etkinlikte görevi olmayan kullanıcı (halk oylaması için) |

Yerelde hepsinin şifresi `Ornek12345!`. **İnternetteki kurulumda bu şifre kullanılmaz:** depo herkese açık olduğu için
komut rastgele bir şifre üretip bir kez ekrana yazar (ya da `SEED_PASSWORD` ile siz verirsiniz). Canlı sitenin demo
şifresi depoda yer almaz, yalnızca dersin hocasına iletilir.

Komut yeniden çalıştırılırsa etkinliklere dokunmaz, yalnızca bu hesapların şifresini yeniler.

## Ortam değişkenleri

Hepsi `src/lib/env.ts` içinde denetlenir; eksik ya da hatalıysa uygulama açılmaz ve nedenini yazar.

| Değişken | Zorunlu | Açıklama |
|---|:-:|---|
| `APP_URL` | ✓ | Sitenin adresi. E-postalardaki bağlantılar buradan üretilir |
| `APP_SECRET` | ✓ | En az 32 karakter. QR kodu, takvim bağlantısı ve yerel dosya adresi imzaları |
| `CRON_SECRET` | ✓ | En az 16 karakter. Zamanlanmış işleri tetikleyen anahtar |
| `DATABASE_URL` | ✓ | PostgreSQL. Üretimde havuzlu (pooler) adres |
| `DIRECT_URL` | ✓ | Havuzsuz adres; migrasyon ve yedekleme kullanır |
| `RESEND_API_KEY` | ✱ | E-posta için Resend anahtarı |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE` | ✱ | Resend yerine SMTP. 465 portu için `SMTP_SECURE=true` |
| `MAIL_FROM` | ✓ | Gönderen, ör. `BAÜN Game Jam <noreply@alanadi>` |
| `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION` | ✓ (üretim) | S3 uyumlu depo. Vercel'de disk kalıcı olmadığı için zorunludur |
| `S3_PRIVATE_BUCKET`, `S3_PUBLIC_BUCKET` | ✓ (üretim) | Özel ve genel kova adları |
| `PUBLIC_FILES_URL` | ✓ (üretim) | Genel kovanın internet adresi |
| `GAMES_ORIGIN` | ✓ | HTML5 oyunların adresi. **Ana siteden farklı köken olmalı** |
| `GITHUB_TOKEN` | | Yetkisiz (salt okunur) token. Yoksa saatte 60 istek |
| `LOCAL_STORAGE_DIR` | | S3 yokken dosya klasörü (`.storage`) |
| `SEED_PASSWORD` | | Demo hesaplarının şifresi |

✱ Üretimde ikisinden biri gerekir. İkisi de yoksa mesajlar kuyrukta "başarısız" görünür, kabul ve başvuru yine çalışır.

Başvurunun hangi e-posta alan adlarına açık olduğu ortam değişkeni değil, etkinlik ayarıdır (varsayılan `ogr.balikesir.edu.tr`).

`APP_URL`, `S3_ENDPOINT`, `PUBLIC_FILES_URL` ve `GAMES_ORIGIN` güvenlik başlıklarına **derleme sırasında** yazılır. Değiştirilirse yeniden dağıtım gerekir.

## Canlıya alma

**Kendi sunucunuz varsa:** tek komutla kurulum [sunucu.md](sunucu.md) belgesindedir. Aşağıdaki adımlar sunucusuz (Vercel) seçenek içindir.

Kullanılan hizmetlerin hepsinin ücretsiz planı yeterlidir: Vercel (uygulama), Neon (PostgreSQL), Cloudflare R2 (dosyalar), Resend ya da bir SMTP hesabı (e-posta), GitHub Actions (zamanlanmış işler).

### 1. Veritabanı: Neon

1. Yeni proje açın. Bölge: **Frankfurt** (`eu-central-1`), sürüm: PostgreSQL 16.
2. Bağlantı ekranından iki adres alın: *Connection pooling* açıkken olan `DATABASE_URL`, kapalıyken olan `DIRECT_URL`.

### 2. Dosyalar: Cloudflare R2

1. `gamejam-private` ve `gamejam-public` kovalarını açın. (Cloudflare, ücretsiz kota için de ödeme yöntemi isteyebilir.)
2. `gamejam-public` için *Settings → Public access* bölümünden bir alan adı bağlayın ya da `r2.dev` adresini açın.
   Bu adres hem `PUBLIC_FILES_URL` hem `GAMES_ORIGIN` olur. `gamejam-private` kapalı kalmalıdır.
3. *Manage API tokens* ile bu iki kovaya **Object Read & Write** yetkili anahtar üretin. Uygulama bunu kullanır.
4. Tarayıcının doğrudan yükleyebilmesi için iki kovanın *CORS policy* alanına şunu yazın (adresi değiştirin):

```json
[{ "AllowedOrigins": ["https://site-adresiniz"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type", "if-none-match"], "MaxAgeSeconds": 3600 }]
```

Aynı ayarı `npm run depo:kur` da yazabilir; bunun için geçici olarak **Admin** yetkili bir anahtar gerekir.

### 3. Uygulama: Vercel

1. *Add New → Project* ile GitHub deposunu seçin. Framework kendiliğinden Next.js olarak tanınır, ayar değiştirmeyin.
2. *Settings → Functions* bölümünde bölgeyi veritabanıyla aynı yapın: **Frankfurt (fra1)**.
3. *Environment Variables* bölümüne yukarıdaki değişkenleri girin.
4. *Deploy*. Derleme sırasında `vercel-build` komutu migrasyonları da uygular.

Bundan sonra `main` dalına giden her commit kendiliğinden yayınlanır.

### 4. İlk yönetici ve veri

Bilgisayarınızda, üretim adresleriyle:

```bash
export APP_URL="https://site-adresiniz" APP_SECRET="…" CRON_SECRET="…" DATABASE_URL="…" DIRECT_URL="…"
npm run db:seed -- --yalniz-temel                                  # yalnızca fakülte ve bölümler
npm run yonetici -- ad.soyad@balikesir.edu.tr "Ad" "Soyad"         # tek kullanımlık şifre bağlantısı yazar
```

Demo sitesi için `--yalniz-temel` olmadan çalıştırın ve `S3_…` değişkenlerini de verin; örnek dosyalar depoya yüklenir.

### 5. Zamanlanmış işler: GitHub Actions

Depoda *Settings → Secrets and variables → Actions* altına iki gizli değer ekleyin: `APP_URL` ve `CRON_SECRET` (Vercel'dekiyle aynı).
`.github/workflows/cron.yml` beş dakikada bir `/api/cron` adresini çağırır. *Actions* sekmesinden elle de başlatılabilir.

### 6. Yayın sonrası denetim

- [ ] `/giris` açılıyor, yönetici girişi çalışıyor
- [ ] Başvuru formunda transkript yükleniyor (R2 ve CORS doğru)
- [ ] Doğrulama e-postası geliyor (spam klasörüne de bakın)
- [ ] Bir HTML5 oyun *Tarayıcıda oyna* ile açılıyor
- [ ] *Actions → Zamanlanmış işler* yeşil ve günlüğünde "atlanıyor" yazmıyor (gizli değerler eksikse iş çalışmadan yeşil görünür)
- [ ] *E-posta durumu* ekranında bekleyen ya da başarısız ileti yok

### Geri alma

Vercel'de *Deployments* listesinden önceki sürümü seçip *Instant Rollback* deyin. Migrasyonlar geri alınmaz; bu yüzden
kolon silen ya da adını değiştiren değişiklikler iki sürümde yapılır: önce yenisi eklenir, eskisi bir sonraki sürümde kaldırılır.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| `Geçersiz ortam değişkenleri` | Günlükte hangi değişken olduğu yazar. Çoğunlukla `APP_SECRET` boş kalmıştır |
| Dosya yüklemede "Ağ hatası" | Kovanın CORS ayarında site adresi yok ya da `if-none-match` başlığına izin verilmemiş |
| Oyun ya da kapak görseli açılmıyor | `PUBLIC_FILES_URL` / `GAMES_ORIGIN` değişti ama yeniden dağıtılmadı, ya da genel kova dışa kapalı |
| E-posta gitmiyor | *E-posta durumu* ekranında hata metni yazar. Resend, alan adı doğrulanmadan başkasına ileti göndermez |
| Planlı duyuru yayımlanmadı | GitHub Actions çalışmıyor. 60 gün hareketsiz depolarda GitHub zamanlanmış işleri durdurur; *Actions* sekmesinden yeniden açın |
| `Can't reach database server` | Neon boştayken uyur, ilk istekte uyanır; yeniden deneyin. Yerelde `docker compose up -d` |
| 5432 ya da 9000 portu dolu | Bilgisayarda başka bir PostgreSQL ya da depo çalışıyor; onu durdurun ya da `docker-compose.yml` içindeki soldaki port numarasını değiştirin |
