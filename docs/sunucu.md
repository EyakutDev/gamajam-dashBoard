# Kendi sunucunda yayınlama

Uygulama, veritabanı, dosya deposu, HTTPS, zamanlanmış işler ve gece yedeği tek sunucuda Docker ile çalışır. Alan adı
gerekmez: [sslip.io](https://sslip.io), içinde IP adresi geçen her adı o IP'ye çözer (`gamejam.1-2-3-4.sslip.io` → `1.2.3.4`).

## Gerekenler

- Genel IPv4 adresi olan 64 bit Linux sunucu (Ubuntu ya da Debian önerilir) ve `sudo` yetkisi
- En az 2 GB bellek (3 GB altında betik takas dosyası önerir) ve 6 GB boş disk; 10 GB rahat eder
- Sağlayıcının güvenlik duvarında açık **80** ve **443** portları

## Kurulum

```bash
git clone https://github.com/EyakutDev/gamajam-dashBoard.git
cd gamajam-dashBoard
sudo bash sunucu/kur.sh
```

Betik sırasıyla Docker'ı denetler (yoksa sorarak kurar), IP adresini bulur, şifreleri rastgele üretip `sunucu/.env` dosyasına yazar,
e-posta bilgisini sorar, uygulamayı derleyip başlatır ve örnek veriyi yüklemeyi önerir. Demo hesaplarının şifresi ekrana yazılır
(`sunucu/.env` içinde `SEED_PASSWORD`); depoya konmaz, yalnızca dersin hocasına verilir.

Üç adres oluşur:

| Adres | İçerik |
|---|---|
| `gamejam.<ip>.sslip.io` | Site |
| `dosya.<ip>.sslip.io` | Dosyalar. Özel olanlar yalnızca süreli, imzalı adresle açılır |
| `oyun.<ip>.sslip.io` | HTML5 oyunlar. Ayrı adres olduğu için oyun, oturum çerezine erişemez |

## 80/443 portu doluysa

Betik bunu fark eder ve çalışan siteye dokunmadan arkasında kurulmayı önerir. Sonunda hazır bir nginx dosyası ve çalıştırılacak
komutları yazar. **Sertifika adımı bitmeden dosya yükleme çalışmaz.** Başka bir web sunucusu kullanıyorsanız üç adresi de
ekranda yazan yerel porta yönlendirin; `Host` korunmalı, `X-Forwarded-For` ziyaretçinin gerçek adresiyle *ezilmeli*,
gövde sınırı en az 300 MB olmalıdır. Uygulama, dosya deposuna genel adresten ulaşır; sunucu kendi genel IP'sine bağlanabilmelidir.

## E-posta (Gmail)

Google hesabında iki adımlı doğrulamayı açın, <https://myaccount.google.com/apppasswords> adresinden uygulama şifresi üretin ve betik sorunca girin.
Sonradan eklemek için `sudo nano sunucu/.env` ile `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` satırlarını doldurup betiği yeniden çalıştırın.
Değerler tek tırnak içinde kalmalı, içlerinde tek tırnak olmamalıdır.

## Günlük kullanım

Aşağıdaki `dc` kısaltması proje klasöründe tanımlanır (arkada çalışan kurulumda `-f sunucu/compose.vekil.yml` de eklenir):

```bash
dc() { sudo docker compose --env-file sunucu/.env -f sunucu/compose.yml "$@"; }

git pull && sudo bash sunucu/kur.sh          # güncelle (veriler kalır)
dc ps                                        # durum
dc logs -f --tail 100 app                    # günlük
dc exec yedek bash /yedekle.sh               # hemen yedek al
dc exec app npm run -s yonetici -- ad@ornek.edu.tr Ad Soyad   # yönetici ekle
dc down                                      # durdur; veriler kalır. "-v" EKLEMEYİN, her şeyi siler
```

## Yedek ve geri yükleme

Her gece 00.30'da (UTC) `sunucu/yedekler/<tarih>/` altına veritabanı ve dosyalar yazılır, 14 gün saklanır. Yedek aynı
sunucudadır; sunucu giderse o da gider. Etkinlik sürerken klasörü düzenli olarak başka bir yere kopyalayın.

Geri yükleme, adı verilen yedeği **var olan verinin yerine** koyar. Önce o anki hâlin yedeğini alın:

```bash
Y=sunucu/yedekler/20261229-003000
(cd $Y && sudo sha256sum -c SHA256SUMS)
dc stop app zamanlayici s3
dc exec -T db dropdb -U gamejam --force gamejam && dc exec -T db createdb -U gamejam gamejam
sudo cat $Y/veritabani.dump | dc exec -T db pg_restore -U gamejam --no-owner --exit-on-error --single-transaction -d gamejam
sudo cat $Y/depo.tar.gz | sudo docker run --rm -i -v gamejam_dosyalar:/d postgres:16 bash -c 'find /d -mindepth 1 -delete && tar -xzf - -C /d'
dc up -d
```

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| Site açılmıyor, `docker logs gamejam-caddy-1` sertifika hatası yazıyor | 80/443 dışarıya kapalı. Sağlayıcının panelinden açın |
| `too many certificates` | sslip.io adresleri Let's Encrypt sınırını ortak kullanır. Caddy başka bir sağlayıcıyla kendisi yeniden dener; biraz bekleyin |
| Derleme `Killed` ile bitiyor | Bellek yetmedi. Betiğin önerdiği takas dosyasını kabul edin |
| E-posta gitmiyor | *E-posta durumu* ekranında neden yazar. Bazı sağlayıcılar 587 portunu kapatır; destekten açtırın |
| Sunucunun IP'si değişti | `sunucu/.env` içindeki üç adresi değiştirip betiği yeniden çalıştırın |
