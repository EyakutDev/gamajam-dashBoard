# Bilinen sınırlılıklar

Güvenlikle ilgili kabul edilen riskler ayrı: [tehdit analizi](tehdit-analizi.md#bilinen-ve-kabul-edilen-riskler).

## İşlev

| Sınır | Etkisi | Ne yapılabilir? |
|---|---|---|
| Teams kabul mesajı hazırlanır ve sohbet penceresi metinle açılır, ama *Gönder* düğmesine organizatör basar | Kişiye doğrudan mesaj için üniversitenin Microsoft 365 yöneticisinin uygulama izni vermesi gerekir | İzin alınırsa Graph API bağlanır. Kanala duyuru webhook ile kendiliğinden gider |
| Aynı eğitmene ya da salona çakışan iki eğitim verilirse uyarı çıkmaz | Program elle kontrol edilmelidir | *Eğitim programı* sayfası saate göre sıralıdır |
| Davetli katılımını reddederse raporlarda "kabul edilen" sayısında kalır, yanında onay durumu gösterilir | Kabul oranı katılım oranından yüksek görünebilir | Onaylayan sayısına bakın |
| Verisi silinen ya da anonimleşen eski başvuru, aynı kişinin yeni başvurusuyla eşleştirilemez | O kişi "önceki yıl reddedildi" önceliğini almaz | Bilerek böyle; saklama süresi 2 yıldır |
| Çevrimdışıyken panel ve formlar açılmaz | Bağlantı gerekir | Kişisel veri cihazda kalmasın diye bilerek böyle |
| Arayüz yalnızca Türkçe | Yabancı katılımcılar | Metinler modüllerde, çeviri altyapısı yok |
| Belge doğrulama yalnızca bu sitede çalışır | Site kapanırsa numara doğrulanamaz | PDF'e elektronik imza eklenebilir |

## Medya ve dosyalar

| Sınır | Etkisi |
|---|---|
| Videolar olduğu gibi saklanır, yeniden kodlanmaz | Videodaki konum gibi üst veriler silinmez (yükleme ekranında ve gizlilik sayfasında yazar). Fotoğraflarda silinir |
| HEIC fotoğraf kabul edilmez; JPEG, PNG ve WebP alınır | iPhone çoğunlukla yüklerken kendisi JPEG'e çevirir; çevrilmemiş dosya reddedilir |
| Yüklenen dosyalar virüs taramasından geçmez | İndiren kişinin bilgisayarındaki koruma geçerlidir |

## Performans ve altyapı

| Sınır | Etkisi |
|---|---|
| Yük testi tek makinede, ağ gecikmesi olmadan yapıldı ([test raporu](test-raporu.md)) | Canlıdaki süreler daha uzun olur |
| Canlı duvar 3 saniyede bir sorgular | Çok sayıda ekran açılırsa veritabanı yükü artar; birkaç ekran için uygundur |
| Zamanlanmış işler GitHub Actions'a bağlı | Yoğun saatte 5–15 dakika gecikebilir. Süre kuralları etkilenmez, yalnızca ileti ve hatırlatmalar gecikir |
| Ücretsiz planlar: Neon boşta uyur, Resend günde 100 ileti gönderir | İlk açılış yavaş olabilir; toplu iletilerin kalanı ertesi güne kalır |
| Dosya deposu yerelde S3 uyumlu RustFS ile sınandı | Cloudflare R2'nin kendisiyle deneme canlıya alırken yapılır ([denetim listesi](kurulum.md#6-yayın-sonrası-denetim)) |
| Çok uzun sayfalarda nadiren (yaklaşık yüzde 1) tarayıcı konsolunda React #418 uyarısı görülür | Sayfa kendini düzeltir, veri kaybı olmaz |

## Hukuki

Gizlilik metni taslaktır. Gerçek öğrenciyle kullanılmadan önce üniversitenin KVKK birimi onaylamalıdır.
