# Yedekleme ve geri yükleme

İki şey yedeklenir: **veritabanı** ve **dosyalar** (transkript, materyal, oyun, fotoğraf). Yedekler kişisel veri içerir;
şifreli bir yerde tutulmalı, depoya ya da paylaşılan klasöre konmamalıdır. `yedekler/` klasörü `.gitignore` içindedir.

Kendi sunucudaki kurulumda yedek her gece kendiliğinden alınır; komutları [sunucu.md](sunucu.md#yedek-ve-geri-yükleme) belgesindedir. Aşağısı öteki kurulumlar içindir.

## Ne sıklıkla?

| Zaman | Ne? | Saklama |
|---|---|---|
| Etkinlik sürerken | Her gün veritabanı | 14 gün |
| Jam günlerinde | Günde iki kez veritabanı, gün sonunda dosyalar | 30 gün |
| Etkinlik dışında | Haftada bir | 4 yedek |
| Migrasyon ya da toplu işlem öncesi | Elle bir yedek | İşlem doğrulanana kadar |

Neon ayrıca kendi geçmişini tutar (ücretsiz planda kısa süreli); yanlış silme gibi durumlarda ilk bakılacak yer orasıdır. Bu, dışarıdaki yedeğin yerini tutmaz.

## Yedek alma

`pg_dump` sürümü sunucununkinden eski olmamalıdır (PostgreSQL 16).

```bash
npm run db:backup                    # yedekler/<tarih>/ klasörüne
npm run db:backup -- /guvenli/yer    # başka klasöre
```

Komut `.env` dosyasını okur. Üretim için adresi elle verin: `DIRECT_URL="…" npm run db:backup`. Klasörde şunlar oluşur:

| Dosya | İçerik |
|---|---|
| `veritabani.dump` | Bütün tablolar, kısıtlar ve tetikleyiciler |
| `dosyalar.tar.gz` | Dosyalar diskteyse (S3 kullanılmıyorsa) |
| `SHA256SUMS` | Bozulma denetimi |

### R2 ya da S3 kullanılıyorsa dosyalar

Kovalar ayrıca kopyalanır. [rclone](https://rclone.org) yalnızca değişen dosyaları indirir:

```bash
export RCLONE_CONFIG_DEPO_TYPE=s3 RCLONE_CONFIG_DEPO_PROVIDER=Cloudflare \
  RCLONE_CONFIG_DEPO_ENDPOINT="$S3_ENDPOINT" RCLONE_CONFIG_DEPO_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" RCLONE_CONFIG_DEPO_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"
rclone sync depo:gamejam-private yedekler/dosyalar/private
rclone sync depo:gamejam-public  yedekler/dosyalar/public
```

Önce veritabanını, sonra dosyaları yedekleyin. Tersi yapılırsa arada yüklenen bir dosyanın kaydı olur ama kendisi olmaz.

## Geri yükleme

Komut yalnızca **boş** bir veritabanına yükler, var olan veriyi asla silmez. Dosya bütünlüğünü önce kendisi denetler ve
yükleme tek işlemde yapılır: yarıda kalırsa hiçbir şey yazılmamış olur.

```bash
createdb gamejam_geri
npm run db:restore -- yedekler/20261226-120000 postgresql://gamejam:gamejam@localhost:5432/gamejam_geri .storage-geri
```

Üçüncü değer (dosya klasörü) yalnızca `dosyalar.tar.gz` varsa gerekir. R2 dosyaları aynı `rclone sync` komutunun iki tarafı yer değiştirilerek geri yüklenir.

Ardından `DATABASE_URL` ve `DIRECT_URL` yeni veritabanına çevrilip uygulama yeniden başlatılır.

## Geri yüklemeyi denemek

Denenmemiş yedek yedek sayılmaz. Her etkinlikten önce bir kez:

1. Yedeği yukarıdaki gibi yeni bir veritabanına yükleyin.
2. Uygulamayı o veritabanıyla açıp yönetici olarak girin; bir başvurunun transkriptini, bir oyunu ve bir belgeyi açın.
3. `npx prisma migrate status` "up to date" demelidir.

## Kişisel veri ve yedekler

Bir kişinin verisi silindiğinde (*Yönetim → Kullanıcılar → Verilerini sil*) eski yedeklerde durmaya devam eder. Eski bir yedek geri
yüklenirse, o tarihten sonra yapılan silmeler denetim kaydındaki `user.erase` satırlarına bakılarak yeniden uygulanmalıdır.
