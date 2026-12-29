# Tehdit analizi ve güvenlik raporu

Yöntem: korunacak varlıklar ve saldırgan tipleri çıkarıldı, sistem sınırlarındaki tehditler STRIDE başlıklarıyla tarandı,
önlemler [OWASP ASVS 5.0](https://asvs.owasp.org) bölümleriyle eşleştirildi. Her önlemin yanında onu sınayan test yazar.
Bu bir öz değerlendirmedir; bağımsız bir sızma testi yapılmamıştır.

## Neyi koruyoruz?

| Varlık | Neden önemli? |
|---|---|
| Transkript, öğrenci numarası, telefon, e-posta | Kişisel veri; sızması kişilere zarar verir |
| Eğitmen ücretleri ve hakedişler | Gizli mali bilgi; değişmesi yanlış ödeme demektir |
| Yarışma teması | Açıklanmadan sızarsa yarışma adil olmaz |
| Jüri puanları, oylar, sonuçlar | Sonucun güvenilirliği |
| Hesaplar ve oturumlar | Diğer her şeyin anahtarı |
| Denetim kaydı | Bir sorun olduğunda tek kanıt |

## Kimden koruyoruz?

- **Girişsiz ziyaretçi:** toplu başvuru, hesap tarama, belge numarası deneme.
- **Meraklı katılımcı:** adres çubuğundaki kimliği değiştirip başkasının kaydına bakma, temayı erken bulma, süre dolduktan sonra teslim.
- **Başka etkinliğin organizatörü:** yetkisini kendi etkinliğinin dışına taşıma.
- **Kötü niyetli dosya yükleyen:** zararlı PDF, sıkıştırma bombası, oturum çalmaya çalışan HTML5 oyun.
- **Yetkisi kalkmış kişi:** ayrılan takım üyesi, görevi biten organizatör.

## Sistemin sınırları

```mermaid
flowchart LR
  T[Tarayıcı] -->|HTTPS, oturum çerezi| U[Next.js uygulaması]
  T -->|tek kullanımlık imzalı adres| P[(Özel kova)]
  O[Oyun iframe'i<br>ayrı köken, sandbox] -->|okuma| G[(Genel kova)]
  T --- O
  U --> V[(PostgreSQL)]
  U --> P
  U --> G
  C[GitHub Actions] -->|gizli anahtar| U
  U -->|salt okunur| H[GitHub API]
  U --> E[E-posta hizmeti]
  U -->|yalnızca izinli adresler| W[Teams webhook]
```

Her ok bir güven sınırıdır: karşıdan gelen hiçbir veri denetlenmeden kullanılmaz.

## Tehditler ve önlemler

### Kimlik ve oturum (ASVS V6, V7)

| Tehdit | Önlem | Sınayan |
|---|---|---|
| Şifre deneme | Hesap başına 15 dakikada 5, IP başına 30 deneme. Sayaç veritabanındadır, sunucular arasında paylaşılır | `guvenlik.test.ts` |
| Kayıtlı e-postaları bulma | Girişte ve şifre sıfırlamada hesap olsa da olmasa da aynı yanıt; hesap yoksa da aynı süre harcanır | `guvenlik.test.ts` |
| Veritabanı sızarsa şifrelerin okunması | Argon2id (19 MiB, 2 tur). Oturum ve bağlantı anahtarlarının yalnızca SHA-256 özeti saklanır | `guvenlik.test.ts` |
| Oturum çalma | `__Host-` önekli, `HttpOnly`, `Secure`, `SameSite=Lax` çerez; 7 gün hareketsizlikte düşer | `guvenlik.test.ts`, tarayıcı testi |
| Çalınan bağlantının tekrar kullanımı | Geçici şifre, etkinleştirme ve sıfırlama tek kullanımlıktır; tüketim tek SQL cümlesidir | KT-05 |
| Şifre değişince eski oturumun yaşaması | Diğer bütün oturumlar kapatılır | `guvenlik.test.ts` |
| Davet mesajı üzerinden hesap ele geçirme | Etkinleştirme bağlantısı organizatöre yalnızca o davetle açılmış yeni hesap için gösterilir | `yetki-siniri.test.ts` |

### Yetki: IDOR / BOLA (ASVS V8)

| Tehdit | Önlem | Sınayan |
|---|---|---|
| Kimlik değiştirerek başkasının kaydına erişme | Her servis işlevi rolü ve kayıt sahipliğini kendisi denetler; kayıt her zaman etkinlik kimliğiyle birlikte aranır | [Yetki matrisi](yetki-matrisi.md): 151 işlem × 10 kimlik |
| Bir etkinliğin yetkisini diğerine taşıma | Aynı | `yetki-siniri.test.ts`: her işlemden sonra diğer etkinliğin bütün satırları karşılaştırılır |
| Rolü istemciden gönderme | İstemciden rol okunmaz, her istekte veritabanından alınır | Yetki matrisi |
| Yeni eklenen işlemde denetimi unutma | Etiketi olmayan işlem testi düşürür; girişsiz açık işlemler gerekçeli bir listededir | `yetki-matrisi.test.ts` |
| Aramanın yetkisiz kayıt göstermesi | Sonuçlar kişinin rollerine göre sorgulanır; yetkisi olmayan kaydın varlığı da belli olmaz | `arama.test.ts` |
| Temanın erken sızması | Açıklanma anından önce hiçbir yanıta konmaz, organizatör dışında kimseye | KT-11, sayfa kaynağı da taranır |

### Girdi ve çıktı (ASVS V1, V2, V3)

| Tehdit | Önlem | Sınayan |
|---|---|---|
| SQL enjeksiyonu | Prisma parametreli sorgular; ham sorgular yalnızca etiketli şablonla (parametreli) yazılır, `…Unsafe` işlevleri uygulamada yoktur | `guvenlik.test.ts` (kod taraması) |
| XSS | React kaçışı. Ham HTML yalnızca sunucuda üretilen QR SVG'si için kullanılır. E-postalarda kaçış uygulanır. CSP dışarıdan betik yüklemeyi engeller | `guvenlik.test.ts` (kod taraması) |
| CSRF | Sunucu işlemlerinde Next.js köken denetimi, API'de `middleware.ts`, ayrıca `SameSite=Lax` | `guvenlik.test.ts` |
| Clickjacking | `frame-ancestors 'none'` ve `X-Frame-Options: DENY` | `guvenlik.test.ts` |
| Excel'de formül çalıştırma | `=`, `+`, `-`, `@` ile başlayan metinler etkisizleştirilir | `export-format.test.ts` |
| Sunucuya istek attırma (SSRF) | Teams adresi yalnızca Microsoft alan adlarında olabilir. GitHub'a yalnızca doğrulanmış kullanıcı adıyla gidilir | `guvenlik.test.ts` |
| Kuralı aynı anda gelen isteklerle aşma | Satır kilidi, koşullu güncelleme, benzersizlik kısıtı ([veri modeli](veri-modeli.md#aynı-anda-gelen-istekler)) | KT-01, 02, 16, 24 ve `eszaman.test.ts` |

### Dosyalar (ASVS V5)

| Tehdit | Önlem | Sınayan |
|---|---|---|
| Uzantısı değiştirilmiş dosya | Tür, adına değil **içeriğine** bakılarak belirlenir; amaç başına izin listesi ve boyut sınırı vardır | KT-19 |
| Betikli PDF, yol aşan ya da bomba ZIP | İçerik taranır; ZIP açılmadan üst verisinden denetlenir | KT-19 |
| Denetimden geçen dosyayı sonradan değiştirme | Yükleme adresi tek kullanımlıktır; boyutu ve türü imzaya dahildir | KT-19, `depo-s3.test.ts` |
| Transkripte bağlantıyla ulaşma | Özel kova; yetki denetiminden sonra 2 dakikalık imzalı adres verilir, her açılış denetim kaydına yazılır | KT-06 |
| Yüklenen dosyanın sunucuda çalışması | Dosya hiç çalıştırılmaz, uygulamanın diskine de yazılmaz (depo ayrıdır) | mimari |
| Oyunun oturum çalması | Ayrı köken + `sandbox` (aynı köken izni yok): çerez, depolama, üst pencere ve API kapalıdır | KT-23, gerçek tarayıcıda |
| Fotoğraftaki konum bilgisi | Fotoğraf yeniden kodlanır, üst veri ve özgün dosya atılır | `media-flow.test.ts` |
| Depoyu doldurma | Kişi başına kota, saatlik yükleme sınırı, bağlanmayan dosyaların 2 günde silinmesi | `guvenlik.test.ts`, `archive-privacy.test.ts` |

### Kişisel veri (ASVS V14)

- **Azaltma:** GitHub'dan yalnızca herkese açık bilgi alınır. Arşivde kişisel veri gösterilmez (`archive-privacy.test.ts`).
- **Süre:** saklama süreleri `src/modules/privacy/policy.ts` içindedir. Gizlilik sayfası aynı değerleri gösterir, zamanlanmış iş aynı değerleri uygular; ikisi ayrışamaz. Örnek: transkript etkinlikten 6 ay, başvuru 2 yıl sonra silinir ya da anonimleşir.
- **Ortak bilgisayar:** çevrimdışı destek yalnızca herkese aynı olan dosyaları saklar; panel, API ve kişisel sayfalar tarayıcıda saklanmaz (`uygulama.spec.ts`).
- **Silme hakkı:** yönetici kişinin verisini siler; takım, puan ve ödeme satırları adsız kalır.
- **Geliştirme:** depoda ve testlerde yalnızca uydurma kişiler vardır. `example.com` adreslerine posta gönderilmez.

### Kayıt, hata ve yapılandırma (ASVS V13, V16)

- **Denetim kaydı değiştirilemez.** Ekleme dışındaki işlemleri veritabanı tetikleyicisi reddeder (`audit-flow.test.ts`). Şifre, token ve puan içeriği kayda yazılmaz.
- **Hata mesajı ayrıntı sızdırmaz.** Beklenmeyen hatada kullanıcı genel bir ileti görür, ayrıntı yalnızca sunucu günlüğündedir.
- **Gizli değerler** ortam değişkenlerindedir. Üretimde varsayılan anahtarlarla uygulama açılmaz.
- **Bağımlılıklar:** CI her gönderimde `npm audit` çalıştırır, yüksek açıkta düşer.
- **Başlıklar:** CSP, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` (`next.config.ts`).

## Hız sınırları

| İşlem | Kişi ya da hesap başına | IP başına |
|---|---|---|
| Giriş | 5 / 15 dk | 30 / 15 dk |
| Şifre sıfırlama, başvuru takip bağlantısı | 3 / saat | 10 / saat |
| Başvuru gönderme | 3 / saat (e-posta) | 300 / saat |
| Dosya yükleme | 120 / saat | 600 / saat (girişsiz) |
| QR yoklama | 20 / 10 dk | 120 / 10 dk |
| Halk oyu | 5 / dk | 40 / saat |
| Oyun teslimi | 30 / saat (takım) | – |
| Belge doğrulama | – | 40 / 10 dk |
| Hızlı arama | 240 / dk | 600 / dk (girişsiz) |
| Yorum, beğeni, paylaşım, bildirim | 20 / 10 dk, 120 / dk, 60 / saat, 20 / saat | – |

IP sınırları yüksektir çünkü kampüs ağındaki bütün öğrenciler tek IP'den görünebilir; asıl sınır kişi başınadır.

## Bilinen ve kabul edilen riskler

| Risk | Neden kabul edildi? | Azaltan |
|---|---|---|
| CSP `script-src` içinde `'unsafe-inline'` var | Next.js satır içi betik üretir. Nonce kullanmak bütün sayfaları önbelleksiz yapar | React kaçışı, dış betik yasağı, `base-uri` ve `form-action` kısıtları |
| Birinin e-postasını bilen kişi, yanlış şifre deneyerek o hesabı 15 dakika kilitleyebilir | Şifre denemeye karşı korumanın bedeli | Kilit kısa sürer, açık oturumu etkilemez |
| IP adresi `x-forwarded-for` başlığından okunur | Kendi sunucudaki kurulumda Caddy (Vercel'de Vercel) bu başlığı kendisi yazar, dışarıdan taklit edilemez. Önüne başka bir web sunucusu konursa o da başlığı ezmelidir; `sunucu/nginx.ornek.conf` bunu yapar | Asıl sınırlar kişi başınadır |
| İki adımlı doğrulama yok | Kapsam dışı bırakıldı | Güçlü şifre özeti, kısa ömürlü bağlantılar, denetim kaydı |
| R2'deki oyunlar internete istek atabilir | R2 oyun dosyalarına CSP başlığı eklemez (yerel depoda eklenir) | Oyunun erişebileceği kişisel veri ya da oturum yoktur. İstenirse Cloudflare *Transform Rule* ile başlık eklenebilir |
| Yüklenen dosyalar virüs taramasından geçmez | Ücretsiz ve güvenilir bir tarama hizmeti yok | Tür ve içerik denetimi; dosya sunucuda çalıştırılmaz |
| Ortak anahtar (`CRON_SECRET`) sızarsa zamanlanmış işler tetiklenebilir | İşler tekrar çalıştırılınca aynı sonucu verir, veri döndürmez | Anahtar değiştirilebilir |

## Güvenlik açığı bulursanız

Ayrıntıyı herkese açık bir issue'ya yazmayın. "Güvenlik bildirimi" başlıklı, ayrıntısız bir issue açın; depo sahibi özel bir iletişim yolu verecektir.
