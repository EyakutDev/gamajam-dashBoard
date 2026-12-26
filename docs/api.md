# API

Uygulamanın iki giriş kapısı vardır:

1. **HTTP adresleri** (`src/app/api`): dosya indirme, canlı akış, takvim, zamanlanmış işler. Aşağıda tek tek yazılıdır.
2. **Sunucu işlemleri** (`src/modules/*/actions.ts`): bütün formlar. Next.js bunları tip güvenli çağrılara çevirir;
   sabit bir adresleri yoktur ve dışarıdan kullanılmak için değildir. Hangi işlemi kim yapabilir: [yetki matrisi](yetki-matrisi.md).

İki kapı da aynı servis işlevlerini çağırır, yetki orada denetlenir.

## Ortak kurallar

- **Kimlik:** oturum çerezi (`__Host-gj_session`). Zamanlanmış işler, takvim ve yerel dosya adresleri kendi anahtar ya da imzalarını kullanır.
- **Yazma istekleri** aynı kökenden gelmelidir; `Origin` başlığı uymayan ya da olmayan istek 403 alır (`src/middleware.ts`). `/api/cron` bunun dışındadır.
- **Hata gövdesi:** `{ "error": "Türkçe, kullanıcıya gösterilebilir ileti" }`

| Kod | Anlamı |
|---|---|
| 401 | Giriş gerekli |
| 403 | Yetki yok, imza geçersiz ya da süresi dolmuş |
| 404 | Kayıt yok. Varlığının bile gizlenmesi gereken kayıtlarda yetkisizlik de 404 döner |
| 409 | Aynı kayıt zaten var |
| 422 | Alanlar hatalı ya da iş kuralı izin vermiyor |
| 429 | Hız sınırı aşıldı ([sınırlar](tehdit-analizi.md#hız-sınırları)) |
| 500 | Beklenmeyen hata; ayrıntı yalnızca sunucu günlüğünde |
| 503 | Dış hizmet yanıt vermiyor |

## Belgeler (sertifika)

### `GET /api/belge/[id]`

Belgenin PDF'i. Belgenin sahibi ya da etkinliğin organizatörü açabilir. `?indir=1` verilirse dosya olarak iner.

### `GET /api/belge/onizleme`

Şablonun örnek verilerle görünümü. Organizatör. `?etkinlik=<kimlik>&tur=<belge türü>`

## Raporlar

### `GET /api/report/[kind]`

Ekrandaki raporun aynısı. Organizatör.

| `kind` | Rapor |
|---|---|
| `basvuru` | Başvuru ve kabul |
| `egitim` | Eğitim ve devam |
| `hakedis` | Hakediş |
| `jam` | Takım, teslim ve sonuç |
| `butce` | Bütçe |
| `karsilastirma` | Yıllar arası karşılaştırma |

Parametreler: `eventId` (zorunlu), `format` = `pdf`, `xlsx` (varsayılan) ya da `csv`. CSV tek bölüm içerir, bölüm `bolumId` ile seçilir. Ekrandaki süzgeçler aynı adlarla verilebilir.

### `GET /api/export/[kind]`

Ham listeler. Organizatör. `kind`: `applications`, `attendance`, `payouts`, `budget-report`, `budget`, `sponsors`, `equipment`, `meals`, `tasks`.
Parametreler: `eventId` (zorunlu), `format` = `xlsx` (varsayılan) ya da `csv`.

### `GET /api/denetim`

Denetim kaydı. `eventId` verilirse o etkinliğin organizatörü, verilmezse yalnızca sistem yöneticisi. `format` = `xlsx` ya da `csv`; ekrandaki süzgeçler geçerlidir.

Rapor, liste ve denetim indirmelerinin her biri denetim kaydına yazılır.

## Hızlı arama

### `GET /api/ara`

Ctrl+K penceresinin sonuçları. `?q=<metin>` ve isteğe bağlı `&e=<bulunulan etkinlik>`. Yanıt: `{ "items": [{ "group", "label", "hint", "href" }] }`

Yalnızca kişinin zaten açabildiği sayfalar döner: ziyaretçiye yayımlanmış oyun ve etkinlikler, organizatöre kendi etkinliğinin başvuru ve takımları, yöneticiye kullanıcılar.

## Medya

### `GET /api/medya/[id]`

Fotoğraf ya da video. Yetki denetlenir, kısa süreli imzalı adrese **302** ile yönlendirilir. `?b=k` küçük sürüm. Görme yetkisi yoksa 404.

### `GET /api/medya/akis`

Büyük ekran duvarının canlı akışı (Server-Sent Events). Etkinlikte görevi olan herkes. `?e=<etkinlik>`

Değişiklik olunca `data:` satırında güncel liste gelir. Bağlantı yaklaşık 50 saniyede kapanır, tarayıcı kendisi yeniden bağlanır; yetki her bağlantıda yeniden denetlenir.

## Takvim

### `GET /api/takvim/[file]`

Google Takvim, Outlook ya da Apple Takvim'in abone olduğu eğitim programı (`text/calendar`).
Dosya adı `<etkinlik>.<kullanıcı>.<imza>.ics` biçimindedir. Takvim uygulamaları çerez göndermediği için kimlik imzadan anlaşılır.
Kişinin rolü kalkarsa takvim boşalır.

## Zamanlanmış işler

### `POST /api/cron`

`Authorization: Bearer <CRON_SECRET>` ile. `GET` de kabul edilir. İşlerin sonuçlarını döndürür; hata veren iş `"error"` yazar ve diğerlerini durdurmaz.
Ne yaptığı: [mimari](mimari.md#zamanlanmış-işler).

## Dosyalar

Yükleme üç adımdır: adres iste → depoya doğrudan yükle → yüklendiğini bildir ([akış](mimari.md#dosya-yükleme)). İlk ve son adım sunucu işlemidir, ortadaki istek depoya gider:

```http
PUT <imzalı adres>
Content-Type: <istekte bildirilen tür>
If-None-Match: *
```

Aynı adrese ikinci yükleme **412** alır.

### `PUT /api/files/local`, `GET /api/files/local`

S3 deposu tanımlı değilken onun yerini tutar. Adresteki imza, süre ve boyut denetlenir. S3 tanımlıysa 404 döner.

### `GET /api/files/public/[...key]`

S3 deposu yokken genel dosyalar ve HTML5 oyunlar. S3 tanımlıysa 404 döner; dosyalar o zaman `PUBLIC_FILES_URL` ve `GAMES_ORIGIN` adreslerinden gelir.

## Bildirimler

### `GET /panel/bildirimler/ac/[id]`

Bildirimi okundu yapıp ilgili sayfaya yönlendirir. Yalnızca bildirimin sahibi.

## Kullanılan dış hizmetler

| Hizmet | Ne için? | Kapanırsa |
|---|---|---|
| GitHub REST API | Adayın herkese açık profili ve depoları | Son bilgi gösterilir, başvuru sürer |
| Resend ya da SMTP | E-posta | Kuyrukta bekler, yeniden denenir |
| Teams *Workflows* webhook | Kanala duyuru | Diğer kanallardan yine gider |
| S3 uyumlu depo | Dosyalar | Yükleme ve indirme durur |
