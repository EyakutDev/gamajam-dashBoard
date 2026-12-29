# Mimari

- [Genel görünüm](#genel-görünüm)
- [Teknoloji gerekçeleri](#teknoloji-gerekçeleri)
- [Kod düzeni](#kod-düzeni)
- [Bir isteğin yolculuğu](#bir-isteğin-yolculuğu)
- [Dosya yükleme](#dosya-yükleme)
- [HTML5 oyunların yalıtılması](#html5-oyunların-yalıtılması)
- [Zamanlanmış işler](#zamanlanmış-işler)
- [Önbellek](#önbellek)
- [Dış hizmet kapanırsa](#dış-hizmet-kapanırsa)
- [Nereyi değiştirmeliyim?](#nereyi-değiştirmeliyim)

## Genel görünüm

Tek uygulama, tek veritabanı: modüler tek parça (monolit). Ekran, iş kuralları ve API aynı Next.js projesindedir;
modüller klasörlerle ayrılır ve birbirini yalnızca servis işlevleri üzerinden çağırır.

```mermaid
flowchart TB
  subgraph Tarayici[Tarayıcı]
    S[Sayfalar ve formlar]
    O[Oyun iframe'i]
  end
  subgraph Uygulama[Next.js uygulaması]
    P[Sayfalar<br>src/app]
    A[Sunucu işlemleri<br>modules/*/actions.ts]
    R[API adresleri<br>src/app/api]
    M[Servisler: yetki + iş kuralı<br>modules/*/service.ts]
  end
  D[(PostgreSQL)]
  F[(Dosyalar<br>S3 uyumlu depo)]
  C[Zamanlayıcı<br>5 dakikada bir]
  X[Resend / SMTP]
  G[GitHub API]
  S --> P --> M
  S --> A --> M
  S --> R --> M
  C --> R
  M --> D
  M --> F
  M --> X
  M --> G
  S -->|imzalı adresle doğrudan yükleme| F
  O --> F
```

**Neden ayrı bir backend ya da mikroservis yok?** Tek ekip, tek veritabanı ve birkaç yüz kullanıcı var. Kabul gibi işlemler
başvuru, hesap, rol, davet ve e-postayı aynı anda yazar; bunlar ayrı servislerde olsaydı tek veritabanı işlemiyle
korunamazdı. Modül sınırları korunduğu için ileride ayırmak mümkündür.

## Teknoloji gerekçeleri

| Seçim | Neden? | Elenen |
|---|---|---|
| **Next.js 15 (App Router), React 19** | Sayfa sunucuda hazırlanır: hızlı açılır, veriler ve gizli anahtarlar tarayıcıya inmez. Form işlemleri ayrı API yazmadan tip güvenli çalışır | Ayrı React + Express: iki proje, iki dağıtım, çift doğrulama |
| **TypeScript** | Şemadan ekrana kadar aynı tipler; alan adı değişince derleme hata verir | JavaScript |
| **PostgreSQL 16** | İşlem (transaction), satır kilidi, `CHECK`, tetikleyici ve benzersizlik kısıtı bu projede iş kuralını korur | MongoDB: kontenjan, hakediş ve oy tutarlılığı uygulamaya kalırdı |
| **Prisma 6** | Okunur şema, sürümlü migrasyon, parametreli sorgu. Kilit gereken yerde ham SQL yazılabilir | Elle SQL: tip güvenliği yok |
| **Zod** | Aynı şema hem doğrular hem tip üretir; etkinlik ayarları da bununla okunur | Elle `if` denetimi |
| **Kendi oturum katmanımız** | Veritabanında tutulan oturum anında iptal edilebilir; geçici şifre ve etkinleştirme akışı özeldir. Parolada Argon2id kütüphanesi kullanılır | JWT: iptal edilemez. Hazır kütüphane: etkinlik bazlı rolü bilmez |
| **S3 uyumlu depo (RustFS, istenirse R2)** | 200 MB'lık oyun uygulamayı meşgul etmeden, imzalı adresle doğrudan depoya yüklenir; depo değişse de kod değişmez | Dosyayı veritabanında tutmak |
| **Tailwind CSS 4** | Tasarım değişkenleri tek dosyada; etkinliğin tema renkleri çalışma anında değişkenlere yazılır | Hazır bileşen kiti: istenen özgün görünüm çıkmazdı |
| **Docker Compose + Caddy** | Bütün sistem tek komutla kurulur; Caddy HTTPS sertifikasını kendisi alıp yeniler. Zamanlayıcı küçük bir kapsayıcıdır | Vercel + Neon + R2 ([kurulum](kurulum.md)): sunucu bakımı yok ama dört ayrı hesap ve ücretsiz plan sınırları var |
| **Vitest + Playwright** | Kurallar gerçek PostgreSQL'e karşı, akışlar gerçek tarayıcıda sınanır | Veritabanını taklit etmek: kilit ve kısıt hataları görünmezdi |

## Kod düzeni

```
prisma/            şema, migrasyonlar, örnek veri
src/
  app/             sayfalar ve API adresleri (yalnızca görünüm; iş kuralı yazılmaz)
    (site)/        herkese açık sayfalar
    panel/         yönetim paneli; panel/e/[eventId] altı etkinliğe özeldir
    api/           indirme, canlı akış, takvim, zamanlanmış işler
  modules/         iş kuralları, konu başına bir klasör
  components/      ekran parçaları
  lib/             ortak araçlar: veritabanı, hata modeli, hız sınırı, biçimleme
tests/             unit · integration · e2e · performans
docs/              belgeler
```

Her modülde aynı ayrım vardır:

| Dosya | Görevi | Kural |
|---|---|---|
| `service.ts` ve benzerleri | Yetkiyi denetler, kuralı uygular, veritabanına yazar | **Yetki burada denetlenir.** Çağıran kim olursa olsun atlanamaz |
| `actions.ts` | Formdan geleni servise iletir, hatayı iletiye çevirir | İş kuralı içermez |
| `logic.ts` | Saf hesap: puan, hakediş, takım dağıtımı, devam | Veritabanı ve saat okumaz; birim testiyle sınanır |

| Modül | Konu | Modül | Konu |
|---|---|---|---|
| `auth` | Giriş, oturum, token | `media` | Galeri, moderasyon, canlı duvar |
| `authz` | Yetki kararları | `certificates` | Belgeler ve doğrulama |
| `events` | Etkinlik, tema, ayarlar | `organization` | Bütçe, sponsor, kaynak, görev |
| `applications` | Başvuru, seçim, kabul | `reports`, `export` | Raporlar, dışa aktarma |
| `camp` | Eğitim, yoklama, hakediş | `archive`, `privacy` | Arşiv, saklama süreleri |
| `jam` | Takım, tema, teslim, jüri, oy | `audit` | Denetim kaydı |
| `search` | Hızlı arama | | |
| `announce`, `notify` | Duyuru, e-posta, bildirim | `story` | Hikâyeli başvuru metinleri |

## Bir isteğin yolculuğu

Örnek: organizatör bir adayı kabul ediyor.

```mermaid
sequenceDiagram
  participant T as Tarayıcı
  participant A as actions.ts
  participant S as selection.ts
  participant D as PostgreSQL
  participant E as E-posta
  T->>A: Kabul et
  A->>S: acceptApplication(etkinlik, başvuru)
  S->>D: Oturum ve organizatör rolü geçerli mi?
  rect rgb(240, 240, 240)
    note over S,D: Tek veritabanı işlemi
    S->>D: Etkinlik satırını kilitle
    S->>D: Kontenjan dolu mu?
    S->>D: Hesap, rol, davet, denetim kaydı, e-posta kuyruğu
  end
  S->>E: Göndermeyi dene
  alt Gönderilemedi
    S->>D: "Başarısız" yaz, zamanlanmış iş yeniden dener
  end
  A->>T: Sonuç iletisi
```

E-posta, işlem bittikten **sonra** gönderilir: posta sunucusunun yavaşlığı kilidi uzatmaz, hatası kabulü geri almaz (KT-04).

**İşlem içinde kural:** veritabanı işlemi sürerken yalnızca `tx` kullanılır. `db` ile ikinci bir bağlantı istemek yoğun anda
bütün bağlantıların birbirini beklemesine yol açar; `tests/unit/islem-baglantisi.test.ts` bunu bütün kodda denetler.

## Dosya yükleme

```mermaid
sequenceDiagram
  participant T as Tarayıcı
  participant U as Uygulama
  participant P as Depo
  T->>U: Ad, tür, boyut
  U->>U: Yetki, izinli tür, boyut, kota
  U-->>T: 10 dakikalık, tek kullanımlık imzalı adres
  T->>P: Dosyanın kendisi (ilerleme çubuğuyla)
  T->>U: Yükledim
  U->>P: İçeriğin gerçek türünü oku
  U->>U: PDF'te betik, ZIP'te yol aşımı ve bomba denetimi
  U-->>T: Hazır ya da reddedildi
```

Dosya ancak "hazır" olduktan sonra bir başvuruya, oyuna ya da eğitime bağlanabilir ve yalnızca yükleyen kişi bağlayabilir.

## HTML5 oyunların yalıtılması

Teslim edilen ZIP'teki izinli türler genel kovaya çıkarılır; sunucuda hiçbir dosya çalıştırılmaz. Oyun iki katmanla ayrılır:

1. **Ayrı köken** (`GAMES_ORIGIN`): tarayıcı oyuna sitenin çerezini göndermez.
2. **`sandbox="allow-scripts allow-pointer-lock"`**: oyun kendi kökenini bile kullanamaz; çerez, depolama, üst pencere, yeni sekme kapalıdır.

KT-23 bunu gerçek tarayıcıda, oyunun içinden denemeler yaparak sınar.

## Zamanlanmış işler

`/api/cron` beş dakikada bir çağrılır ve sırayla şunları yapar: süresi dolan davetleri kapatıp yedeği çağırır, planlı duyuruları
yayımlar, hatırlatmaları gönderir, açıklanan temayı duyurur, süresi dolan teslimleri kesinleştirir, sonuçları açıklar, saklama
süresi dolan verileri temizler, belgeleri düzenler, e-posta kuyruğunu işler.

- Her iş **tekrar çalıştırılınca aynı sonucu verir**; iki çağrı üst üste gelse bile ileti iki kez gitmez.
- Bir işin hatası diğerlerini durdurmaz.
- **Süreye bağlı kurallar zamanlanmış işi beklemez.** Temanın açıklanması ve teslimin kapanması her istekte sunucu saatiyle hesaplanır; iş gecikse de kural gecikmez.

## Önbellek

| Ne? | Ne kadar? | Neden? |
|---|---|---|
| GitHub bilgisi | 24 saat, veritabanında; değişmediyse yeniden indirilmez | GitHub'ın saatlik istek sınırı |
| Aynı istekteki yinelenen sorgular (oturum, rol, etkinlik) | İstek boyunca | Aynı sorgu iki kez çalışmaz |
| Derleme dosyaları, yazı tipleri | Kalıcı; adları içeriğe göre değişir | Tarayıcı ve service worker (`public/sw.js`) |
| Fotoğraf adresleri | 60 saniye, yalnızca kişinin tarayıcısında | İmzalı adres kısa ömürlüdür |

Sayfaların kendisi önbelleğe alınmaz: başlık kişiye özeldir ve kontenjan, süre, oylama gibi bilgilerin eski görünmesi yanlış karar verdirir.
Yük testinde buna gerek de görülmedi ([test raporu](test-raporu.md)).

**Yükleniyor göstergesi:** `loading.tsx` bilerek kullanılmaz. Kullanılsaydı yanıt hemen 200 ile başlar, yetkisiz sayfalar 404 döndüremezdi. Yerine
bağlantıya tıklanınca üstte ilerleme çizgisi çıkar (`src/components/nav-progress.tsx`).

## Dış hizmet kapanırsa

| Kapanan | Ne olur? |
|---|---|
| E-posta | İşlem geçerli kalır, ileti kuyrukta bekler. 6 kez, artan aralıklarla denenir; *E-posta durumu* ekranından elle de gönderilir |
| GitHub | Başvuru ve puanlama sürer. Varsa son bilgi "eski" işaretiyle gösterilir; 5 dakika boyunca yeniden denenmez |
| Dosya deposu | Yükleme ve indirme durur, hata iletisi gösterilir; diğer ekranlar çalışır |
| GitHub Actions | Duyuru, hatırlatma ve e-posta tekrarları gecikir; süre kuralları etkilenmez |
| Teams | Duyuru uygulama içi ve e-posta ile yine gider |

## Nereyi değiştirmeliyim?

| İstek | Dosya |
|---|---|
| Kontenjan, eşik, öncelik puanı, takım büyüklüğü | Kod değişmez: panelde *Etkinlik ayarları* |
| Yeni bir etkinlik ayarı | `src/modules/events/settings.ts` (varsayılanıyla), `panel/e/[eventId]/ayarlar` |
| Puan formülü | `src/modules/applications/review.ts` → `recomputeScore`, jüri için `src/modules/jam/logic.ts` |
| Takım dağıtımı | `src/modules/jam/logic.ts` → `planTeams` |
| Hakediş hesabı | `src/modules/camp/logic.ts` → `payoutAmountCents`, `resolveRate` |
| Bir role yeni yetki | İlgili servis işlevindeki `require…` çağrısı, ardından `npm run docs:uret` |
| Yeni tablo ya da alan | `prisma/schema.prisma` → `npm run db:migrate` → `npm run docs:uret` |
| Menüye yeni sayfa | `src/modules/panel/context.ts` ve `src/app/panel/e/[eventId]/…/page.tsx` (`requirePanelRole` ile başlar) |
| E-posta metni | Panelde *Mesaj şablonları*; varsayılanı `src/modules/notify/templates.ts` |
| Yeni zamanlanmış iş | `src/modules/cron/jobs.ts` |
| İzinli dosya türü ya da boyutu | `src/modules/files/policy.ts` |
| Saklama süresi | `src/modules/privacy/policy.ts` (gizlilik sayfası kendiliğinden güncellenir) |
| Renk ve yazı tipi | Etkinlik için panelde *Görsel tema*; site geneli `src/app/globals.css` |
