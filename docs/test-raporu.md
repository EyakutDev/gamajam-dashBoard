# Test raporu

> Bu dosya elle yazılmaz: `npm run test:rapor` bütün testleri çalıştırır ve sonuçları buraya yazar.
> Son çalıştırma: 27 Aralık 2026 02:31, commit `8176448`.

## Özet

**Bütün testler geçti.**

| Denetim | Sonuç |
|---|---|
| Kritik kabul testleri (şartname 26) | 24/24 |
| Birim testleri | 93/93 |
| Entegrasyon testleri (gerçek PostgreSQL) | 127/127 |
| Tarayıcı testleri (gerçek derleme, Chromium) | 37/37 |
| Yük testi: 14 sayfa, aynı anda 20 istek, sınır %95 için 1000 ms | Hepsi sınırın altında, hatalı istek yok |
| TypeScript ve ESLint | Hatasız |
| Bağımlılık taraması (npm audit) | Bilinen açık yok (699 paket) |

## Nasıl tekrarlanır?

```bash
docker compose up -d --wait        # PostgreSQL, S3 deposu ve test veritabanları
npm ci && npx playwright install chromium
npm run test:rapor
```

Testler yalnızca adı `_test` ya da `_e2e` ile biten veritabanlarında çalışır; başka bir veritabanına yanlışlıkla dokunamaz.
Yük testi dışındaki testler her gönderimde GitHub Actions üzerinde de koşar; tarayıcı testleri orada iki kez çalışır:
dosyalar diskteyken ve üretimdeki gibi S3 deposundayken (`.github/workflows/ci.yml`).

**Ortam:** Node v22.23.5, PostgreSQL 16.15, 4 çekirdek, 16 GB bellek, Linux.

## Kritik kabul testleri

| No | Beklenen davranış | Sonuç | Testler |
|---|---|---|---|
| KT-01 | Mükerrer başvuru engellenir | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-02 | Son kontenjan için eş zamanlı iki kabul kotayı aşmaz | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-03 | Önceki ret tanınır | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-04 | E-posta hatasında kabul korunur ve yeniden gönderilir | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-05 | Geçici kimlik bilgisi yeniden kullanılamaz | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-06 | Başkasının transkriptine erişilemez | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-07 | Yetkisiz etkinliğe erişilemez | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-08 | Süresi dolmuş QR reddedilir | Geçti | [camp-flow.test.ts](../tests/integration/camp-flow.test.ts) |
| KT-09 | Mükerrer yoklama reddedilir | Geçti | [camp-flow.test.ts](../tests/integration/camp-flow.test.ts) |
| KT-10 | Yetersiz tasarımcıda tutarsız takım üretilmez | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts) |
| KT-11 | Yarışma teması erken okunamaz | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-12 | Ayrılan üyenin yetkileri güncellenir | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts) |
| KT-13 | Süre sonrası teslim engellenir | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-14 | Başka jürinin puanı değiştirilemez | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-15 | Hatalı ağırlıklar reddedilir | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts) |
| KT-16 | Onaylı hakediş korunur | Geçti | [camp-flow.test.ts](../tests/integration/camp-flow.test.ts), [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-17 | Süre düzeltmesi denetlenir | Geçti | [camp-flow.test.ts](../tests/integration/camp-flow.test.ts), [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-18 | Başkasının ücreti okunamaz | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-19 | Zararlı ya da izinsiz dosya reddedilir | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-20 | Yeni görsel tema eskiyi etkilemez | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-21 | GitHub kesintisinde sistem çalışır | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts) |
| KT-22 | İptal edilen belge geçersizdir | Geçti | [certificate-flow.test.ts](../tests/integration/certificate-flow.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-23 | HTML5 oyun izoledir | Geçti | [kabul.test.ts](../tests/integration/kabul.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |
| KT-24 | Eş zamanlı oylar tutarlı kalır | Geçti | [jam-flow.test.ts](../tests/integration/jam-flow.test.ts), [kabul.spec.ts](../tests/e2e/kabul.spec.ts) |

Testlerin tam adları aşağıdaki dosya listesindedir. Bir KT hem servis düzeyinde hem tarayıcıda sınanıyorsa ikisi de geçmelidir.

## Eşzamanlılık

Aynı anda başlatılan istekler. Ölçülen süre bir kişinin bütün işinin süresidir (dosya yükleme, dosya denetimi, kayıt).

| Senaryo | Aynı anda | Kabul edilen | Ortanca | %95'i | Hepsinin bitişi |
|---|---|---|---|---|---|
| Başvuru (transkript yükleme + form) | 100 | 100 | 2 sn | 2 sn | 2 sn |
| Aynı kişiden 20 başvuru | 20 | 1 | 390 ms | 403 ms | 425 ms |
| Kabul (hesap açma + davet) | 40 | 15 | 846 ms | 877 ms | 890 ms |
| Oyun teslimi (ZIP yükleme + tarayıcıda oynatma hazırlığı) | 30 | 30 | 722 ms | 742 ms | 744 ms |
| Aynı takımdan 8 teslim | 8 | 8 | 180 ms | 211 ms | 211 ms |

"Aynı kişiden 20 başvuru" satırında 1, "Kabul" satırında kontenjan kadar (15) istek kabul edilmesi **beklenen** sonuçtur.
Diğer satırlarda hiçbir istek kaybolmamalıdır. Kaynak: [eszaman.test.ts](../tests/integration/eszaman.test.ts).

## Performans

Gerçek derleme (`next start`, tek süreç), örnek veri + 1.000 başvuru + 10.000 denetim kaydı.
Her sayfa 300 kez, aynı anda 20 istekle istendi. Yük üreten program, sunucu ve veritabanı aynı makinede çalıştı; ağ gecikmesi dahil değildir.

| Sayfa | Kim | Ortanca | %95'i | %99'u | Saniyede istek | Boyut | Hata |
|---|---|---|---|---|---|---|---|
| Ana sayfa | ziyaretçi | 320 ms | 351 ms | 712 ms | 61 | 116 KB | 0 |
| Etkinlik sayfası | ziyaretçi | 333 ms | 393 ms | 419 ms | 61 | 96 KB | 0 |
| Başvuru formu | ziyaretçi | 168 ms | 181 ms | 191 ms | 119 | 42 KB | 0 |
| Oyun galerisi | ziyaretçi | 239 ms | 285 ms | 298 ms | 83 | 80 KB | 0 |
| Oyun sayfası | ziyaretçi | 200 ms | 208 ms | 211 ms | 100 | 56 KB | 0 |
| Arşiv sayfası | ziyaretçi | 325 ms | 401 ms | 477 ms | 59 | 104 KB | 0 |
| Katılımcı özeti | katılımcı | 154 ms | 169 ms | 206 ms | 129 | 33 KB | 0 |
| Takım çalışma alanı | katılımcı | 336 ms | 389 ms | 404 ms | 58 | 93 KB | 0 |
| Jüri paneli | jüri | 154 ms | 207 ms | 220 ms | 128 | 32 KB | 0 |
| Organizatör özeti | organizatör | 187 ms | 206 ms | 236 ms | 105 | 48 KB | 0 |
| Başvuru listesi | organizatör | 329 ms | 384 ms | 400 ms | 59 | 136 KB | 0 |
| Başvuru araması | organizatör | 253 ms | 287 ms | 290 ms | 78 | 85 KB | 0 |
| Başvuru raporu | organizatör | 515 ms | 571 ms | 639 ms | 38 | 181 KB | 0 |
| Denetim kaydı | organizatör | 408 ms | 454 ms | 483 ms | 48 | 145 KB | 0 |

1.000+ başvurunun Excel dosyası 451 ms içinde hazırlandı. Boyutlar sıkıştırılmamış HTML'dir.

## Testlerin yakaladığı hatalar

Geliştirme sırasında testlerle bulunup düzeltilenlerden başlıcaları. Her birinin artık kendi testi var.

| Bulgu | Etkisi | Nasıl bulundu? | Çözüm |
|---|---|---|---|
| Başvuru ve kabul işlemi, sürerken ikinci bir veritabanı bağlantısı istiyordu | 100 kişi aynı anda başvurunca bütün bağlantılar birbirini bekledi, **hiçbir başvuru kaydedilmedi** | Eşzamanlılık testi | Okumalar işlemin dışına ya da aynı bağlantıya alındı. `islem-baglantisi.test.ts` aynı kalıbı bütün kodda arar |
| Organizatör, başka etkinliğe kayıtlı birinin hesap etkinleştirme bağlantısını Teams mesajı üretirken görebiliyordu | Şifresini henüz belirlememiş bir hesap ele geçirilebilirdi | Etkinlikler arası sınır testi | Bağlantı yalnızca o davetle açılmış hesaba verilir; diğerleri kendi e-postasından alır |
| Yönetici, atanmadığı oyuna jüri puanı verebiliyordu | Yarışma sonucu etkilenebilirdi | Yetki matrisi | Yönetici yalnızca organizatör yerine geçer |
| Süre onayı ile hakediş onayı aynı anda gelince onaylı tutar ezilebiliyordu | Yanlış ödeme | KT-16 eşzamanlılık testi | Satır kilidi ve "hâlâ beklemede ise" koşullu güncelleme |
| Bir takımın üyeleri aynı anda yüklerse bazı teslimler reddediliyordu | Son dakikada teslim kaybı | Eşzamanlılık testi | Sürüm numarası oyun satırı kilitliyken verilir |
| Bir etkinlikteki hata, diğer etkinliklerin hatırlatmalarını durduruyordu | Giden bildirimlerin kesilmesi | Tarayıcı testi günlükleri | Her etkinlik ayrı işlenir, hata kayda geçer |
| Başvuru raporu 1.000 başvuruda 1,2 saniye sürüyordu | Yavaş ekran | Yük testi | Sorgu sadeleşti, süre yarıya indi |
| Telefonda bazı sayfalar yana taşıyordu | Kötü mobil deneyim | Tarayıcı testi | Kart ve tablo genişlikleri düzeltildi |

## Bütün testler

<details><summary>announce-flow.test.ts (Entegrasyon): 7/7</summary>

| Test | Sonuç | Süre |
|---|---|---|
| yalnızca organizatör duyuru oluşturur | Geçti | 6 ms |
| planlanmış duyuru zamanından önce görünmez; eşzamanlı cron'da tek kez gönderilir | Geçti | 58 ms |
| rol hedefleme ve okunma durumu | Geçti | 24 ms |
| yayınlanmış duyuruda kitle değişmez, metin düzeltilir; anında duyuru herkese gider | Geçti | 26 ms |
| hatırlatmalar kişi başına bir kez gider | Geçti | 93 ms |
| bir etkinlikte hata çıkarsa diğerlerinin hatırlatması durmaz | Geçti | 52 ms |
| Teams webhook yalnızca Microsoft adreslerine izin verir | Geçti | 1 ms |

</details>
<details><summary>arama.test.ts (Entegrasyon): 7/7</summary>

| Test | Sonuç | Süre |
|---|---|---|
| ziyaretçi ve görevi olmayan üye yalnızca yayımlanmış oyunu görür | Geçti | 45 ms |
| katılımcı eğitimi görür, başvuruları görmez; jüri ikisini de görmez | Geçti | 24 ms |
| organizatör yalnızca kendi etkinliğinin kayıtlarını görür | Geçti | 34 ms |
| yönetici bütün etkinlikleri ve kullanıcıları görür | Geçti | 30 ms |
| rolü kaldırılan ya da geçici şifresini değiştirmeyen kişi panel kayıtlarını göremez | Geçti | 39 ms |
| menü sayfaları role göredir; boş aramada bulunulan etkinliğin menüsü gelir | Geçti | 74 ms |
| Türkçe büyük-küçük harf ve joker karakter | Geçti | 13 ms |

</details>
<details><summary>archive-privacy.test.ts (Entegrasyon): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| arşiv verisi kişisel ve gizli alan içermez, yayımlanmamış oyunu göstermez | Geçti | 38 ms |
| ödüller ve jam teması kendi açıklanma anından önce sızmaz; taslak ve süren etkinlik arşivde yoktur | Geçti | 129 ms |
| arşivlenince kayıtlar veritabanında kilitlenir ve sonraki yetki değişikliği kadroyu değiştirmez | Geçti | 81 ms |
| saklama işi yalnızca süresi dolanları siler | Geçti | 98 ms |
| silme talebi adı arşivden de kaldırır, belgeyi iptal eder, takım kaydını korur | Geçti | 77 ms |

</details>
<details><summary>audit-flow.test.ts (Entegrasyon): 7/7</summary>

| Test | Sonuç | Süre |
|---|---|---|
| kayıt silinemez, değiştirilemez; kişisel alan yalnızca boşaltılabilir | Geçti | 51 ms |
| yalnızca o etkinliğin organizatörü ve sistem yöneticisi görür | Geçti | 22 ms |
| organizatör başka etkinliği, hesap kayıtlarını ve IP adresini görmez; adlar okunur | Geçti | 61 ms |
| değerlendirme puanı ne ekranda ne dosyada görünür | Geçti | 27 ms |
| süzgeçler: kişi, önem, gün ve tek kaydın geçmişi; organizatör e-postayla arayamaz | Geçti | 46 ms |
| sistem yöneticisi hepsini görür; dosya indirmek de kayda geçer | Geçti | 29 ms |
| Teams bağlantısı kayda yazılmaz; kişi silinince gerekçe metni de boşalır | Geçti | 213 ms |

</details>
<details><summary>camp-flow.test.ts (Entegrasyon): 8/8</summary>

| Test | Sonuç | Süre |
|---|---|---|
| organizatör eğitim oluşturur, eğitmen atar; yetkisiz kişi oluşturamaz | Geçti | 60 ms |
| KT-09: QR geçerli kodu GEÇ olarak kaydeder, ikinci okutma yeni kayıt oluşturmaz | Geçti | 73 ms |
| KT-08: süresi dolmuş, sahte ve katılımcı olmayanın okutması reddedilir | Geçti | 27 ms |
| elle düzeltme gerekçe ister ve AttendanceChange'e yazılır; katılımcı düzeltemez | Geçti | 37 ms |
| tarife önceliği ve hakediş anlık görüntüsü; tarifesi olmayan raporlanır | Geçti | 42 ms |
| KT-16: onay akışı PENDING → APPROVED → PAID; geri ya da atlamalı geçiş yok, kendi hakedişini onaylayamaz | Geçti | 103 ms |
| KT-17: süre düzeltmesi PayoutAdjustment yazar ve hakedişi yeniden onaya döndürür | Geçti | 26 ms |
| devam özeti ve eğitmenin kendi hakediş toplamları | Geçti | 15 ms |

</details>
<details><summary>certificate-flow.test.ts (Entegrasyon): 11/11</summary>

| Test | Sonuç | Süre |
|---|---|---|
| sonuçlar açıklanmadan belge düzenlenmez, bekleyen listesi ödülü sızdırmaz | Geçti | 59 ms |
| yetkisiz kişi düzenleyemez, iptal edemez, şablon değiştiremez | Geçti | 8 ms |
| eksik şablon açık hata verir; bilinmeyen değişken reddedilir | Geçti | 43 ms |
| eşzamanlı otomatik ve elle düzenlemede herkes koşuluna göre tek belge alır | Geçti | 127 ms |
| şablon değişikliği düzenlenmiş belgeyi değiştirmez | Geçti | 12 ms |
| istisna gerekçeyle verilir ve denetim kaydına yazılır | Geçti | 109 ms |
| PDF'i yalnızca sahibi ve organizatör açar; belge geçerli PDF'tir | Geçti | 453 ms |
| KT-22: iptal edilen belge doğrulamada geçersizdir ve cron yeniden düzenlemez | Geçti | 49 ms |
| iptal edilenin yerine yeni numarayla belge verilebilir; eski numara geçersiz kalır | Geçti | 52 ms |
| sonuç geri çekilince ödül belgesi iptal olur, yeni kazanan belgesini alır | Geçti | 101 ms |
| bilinmeyen ve bozuk numara ayırt edilir; sorgu sayısı sınırlıdır | Geçti | 46 ms |

</details>
<details><summary>depo-s3.test.ts (Entegrasyon): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| imzalı adrese yüklenen dosya denetimden geçer | Geçti | 182 ms |
| denetimden geçen dosya aynı adresle değiştirilemez; boyut ve tür de değiştirilemez | Geçti | 45 ms |
| özel dosya imzasız açılmaz, imzalı bağlantının süresi dolar; genel dosya açılır | Geçti | 2,3 sn |
| tarayıcı yalnızca kendi sitemizden yükleyebilir (CORS) | Geçti | 9 ms |
| oyun ZIP'i depodan okunur ve içindekiler oyun adresinden doğru türle açılır | Geçti | 16 ms |

</details>
<details><summary>eszaman.test.ts (Entegrasyon): 4/4</summary>

| Test | Sonuç | Süre |
|---|---|---|
| 100 aday aynı anda, aynı ağdan başvurur; hepsi kaydedilir | Geçti | 2 sn |
| aynı öğrenci numarasıyla 20 istek aynı anda gelirse yalnızca biri kaydedilir | Geçti | 427 ms |
| 40 kabul aynı anda verilirse kontenjan (15) aşılmaz | Geçti | 910 ms |
| son dakikada 30 takım aynı anda oyun teslim eder; hepsinin sürümü kaydedilir ve oynanır | Geçti | 1,1 sn |

</details>
<details><summary>guvenlik.test.ts (Entegrasyon): 11/11</summary>

| Test | Sonuç | Süre |
|---|---|---|
| şifre ve oturum anahtarı düz yazılmaz; çerez betiklere kapalıdır | Geçti | 37 ms |
| şifre değişince diğer cihazlardaki oturumlar kapanır; pasif hesap ve süresi dolan oturum içeri giremez | Geçti | 76 ms |
| kayıtlı olmayan e-posta, yanlış şifreyle aynı yanıtı alır; sıfırlama isteği de hesabın varlığını belli etmez | Geçti | 95 ms |
| beş yanlış denemeden sonra doğru şifre bile 15 dakika kabul edilmez | Geçti | 90 ms |
| dosya kotası dolunca yeni yükleme başlamaz | Geçti | 16 ms |
| CSRF: başka siteden, kökensiz ya da bozuk kökenle gelen yazma isteği reddedilir | Geçti | 8 ms |
| zamanlanmış işler anahtarsız ya da yanlış anahtarla çalışmaz | Geçti | 15 ms |
| güvenlik başlıkları bütün sayfalara eklenir | Geçti | 1 ms |
| SSRF: Teams adresi yalnızca Microsoft alan adlarında olabilir | Geçti | 4 ms |
| üretimde varsayılan anahtarlarla uygulama açılmaz | Geçti | 2 sn |
| kod taraması: parametresiz SQL yok, ham HTML yalnızca QR kodunda, istemciye giden gizli değişken yok | Geçti | 28 ms |

</details>
<details><summary>jam-flow.test.ts (Entegrasyon): 8/8</summary>

| Test | Sonuç | Süre |
|---|---|---|
| KT-10: yetersiz tasarımcıda takım üretilmez; eksik giderilince dengeli takımlar kurulur | Geçti | 107 ms |
| KT-11: tema açıklama anından önce katılımcıya hiçbir biçimde gitmez | Geçti | 81 ms |
| KT-13: teslim yalnızca jam penceresinde; süre bitince üye yazamaz, organizatör yazabilir | Geçti | 194 ms |
| KT-15: jüri kriter ağırlıkları toplamı 1 değilse reddedilir | Geçti | 20 ms |
| KT-14: jüri yalnızca kendi değerlendirmesini yazar; onaylı değerlendirme kilitlidir | Geçti | 159 ms |
| KT-24: aynı kullanıcının eşzamanlı oyları tek oy olarak kalır; kural dışı oylar reddedilir | Geçti | 113 ms |
| sonuçlar planlanan zamana kadar gizlidir; yayından sonra değerlendirmeler değişmez | Geçti | 72 ms |
| KT-12: takımdan ayrılan üye çalışma alanına erişemez, görevleri boşa düşer | Geçti | 41 ms |

</details>
<details><summary>kabul.test.ts (Entegrasyon): 14/14</summary>

| Test | Sonuç | Süre |
|---|---|---|
| KT-01: mükerrer başvuru engellenir (art arda, farklı e-postayla ve aynı anda) | Geçti | 322 ms |
| KT-02: son kontenjan için aynı anda yapılan kabullerden yalnızca biri geçer | Geçti | 115 ms |
| KT-03: önceki etkinlikte reddedilen aday tanınır ve puanına eklenir; kabul edilmiş aday tanınmaz | Geçti | 263 ms |
| KT-04: posta sunucusu kapalıyken kabul geçerli kalır; sunucu dönünce aynı ileti yeniden gönderilir | Geçti | 246 ms |
| KT-05: geçici şifre ve aktivasyon bağlantısı ikinci kez kullanılamaz | Geçti | 368 ms |
| KT-06: transkripti yalnızca o etkinliğin organizatörü açar; bağlantı oynanamaz, erişim kayda geçer | Geçti | 189 ms |
| KT-07: görevi olmadığı etkinliğe erişim engellenir, varlığı da sızmaz; rol kalkınca erişim biter | Geçti | 73 ms |
| KT-16 ve KT-17: iki organizatör aynı anda işlem yaparsa onaylı ya da ödenmiş hakediş ezilmez | Geçti | 865 ms |
| KT-17: süre düzeltmesi gerekçesiz yapılamaz, eski ve yeni değeriyle denetim kaydına yazılır | Geçti | 22 ms |
| KT-18: eğitmen yalnızca kendi ücretini görür; liste, tarife ve dosya başkasına kapalıdır | Geçti | 229 ms |
| KT-19: zararlı, uzantısı değiştirilmiş ya da izinsiz dosya reddedilir | Geçti | 1,1 sn |
| KT-20: yeni yılın görsel teması geçmiş etkinliğin görünümünü değiştirmez | Geçti | 110 ms |
| KT-21: GitHub kapalıyken başvuru, inceleme ve puanlama çalışır; varsa son bilgi gösterilir | Geçti | 133 ms |
| KT-23: oyun dosyaları ayrı kökenden ve korumalı alanda sunulur | Geçti | 24 ms |

</details>
<details><summary>media-flow.test.ts (Entegrasyon): 11/11</summary>

| Test | Sonuç | Süre |
|---|---|---|
| fotoğraf küçültülür, yönü düzeltilir, konum ve cihaz bilgisi silinir, özgün dosya kalmaz | Geçti | 564 ms |
| görsel gibi görünen bozuk dosya reddedilir | Geçti | 18 ms |
| etkinliğe özel içerik dışarıya, gizlenen içerik diğer katılımcılara kapalıdır | Geçti | 1,1 sn |
| etkinlik dışından paylaşım, beğeni ve yorum yapılamaz; başkasının dosyası kullanılamaz | Geçti | 486 ms |
| düzenleme ve silme yalnızca yükleyene ve organizatöre açıktır; organizatör özel içeriği herkese açamaz | Geçti | 27 ms |
| yalnızca aynı etkinliğin kişisi ve takımı etiketlenir; kişi etiketini kaldırabilir | Geçti | 1,6 sn |
| beğeni kişi başına tektir | Geçti | 28 ms |
| şikâyet tekildir, üç şikâyet içeriği gizler, organizatör geri açabilir | Geçti | 177 ms |
| gizlenen yorumu yazan ve organizatör dışında kimse görmez | Geçti | 153 ms |
| albüm başka etkinlikten seçilemez; arşivde yeni paylaşım kapalı, gizleme açıktır | Geçti | 927 ms |
| silinen paylaşımın ve silinen kişinin dosyaları depodan da gider; bağlanmamış yükleme temizlenir | Geçti | 909 ms |

</details>
<details><summary>organization-flow.test.ts (Entegrasyon): 10/10</summary>

| Test | Sonuç | Süre |
|---|---|---|
| katılımcı, eğitmen ve başka etkinliğin organizatörü hiçbir kayda erişemez | Geçti | 101 ms |
| elle gelir ve gider: otomatik kategoriye yazılamaz, kaydı olan kategori silinemez | Geçti | 115 ms |
| sponsor: taahhüt ile tahsilat iki kez sayılmaz, taahhüt aşılamaz, eşzamanlı tahsilatın yalnızca biri geçer | Geçti | 92 ms |
| eğitmen maliyeti: tahmin → bekleyen hakediş → onaylı gider, hiçbir aşamada iki kez sayılmaz | Geçti | 87 ms |
| yemek maliyeti kesinleşince gerçekleşene geçer; katılımcı maliyeti göremez | Geçti | 38 ms |
| ekipman: aynı anda iki tahsis stoku aşamaz; kısmi iade ve geçmiş doğru tutulur | Geçti | 116 ms |
| çalışma alanı kapasitesi kişi sayısıyla denetlenir; takım yerini ve ekipmanını görür | Geçti | 94 ms |
| görev yalnızca organizatöre atanır, bildirilir, bir kez hatırlatılır; rolü kalkanın görevi boşa düşer | Geçti | 170 ms |
| dışa aktarma raporla aynı toplamı verir ve denetim kaydına yazılır | Geçti | 36 ms |
| arşivde sponsor bilgisi kilitli, tahsilat ve ödeme kayıtları açıktır; yeni etkinlik planı devralır ama kayıtları almaz | Geçti | 84 ms |

</details>
<details><summary>reports-flow.test.ts (Entegrasyon): 7/7</summary>

| Test | Sonuç | Süre |
|---|---|---|
| organizatör olmayan hiçbir raporu ekranda da dosyada da göremez | Geçti | 70 ms |
| başvuru raporu: doğrulanmamış sayılmaz, grupların toplamı genel toplamı verir | Geçti | 24 ms |
| eğitim raporu: iptal ve etkinlik dışı kişi hesaba katılmaz, süzgeç devam oranını da süzer | Geçti | 46 ms |
| jam, hakediş ve bütçe raporu kaynak kayıtlarla aynı sayıyı verir | Geçti | 58 ms |
| karşılaştırma yalnızca kişinin organizatörü olduğu etkinlikleri içerir | Geçti | 67 ms |
| PDF, Excel ve CSV açılır, ekranla aynı sayıyı taşır, formül çalıştırmaz ve denetime yazılır | Geçti | 842 ms |
| hiç verisi olmayan etkinlikte de bütün raporlar ve PDF üretilir | Geçti | 419 ms |

</details>
<details><summary>story-flow.test.ts (Entegrasyon): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| yeni etkinlik metinlerin tamamını kendi temasında saklar | Geçti | 4 ms |
| metin değişikliği yeni sürüm açar, eski sürüm aynı kalır; kopya etkinlik metinleri devralır | Geçti | 52 ms |
| durak denetimi yalnızca istenen alanları, gönderimdeki kurallarla bildirir ve kayıt oluşturmaz | Geçti | 42 ms |
| GitHub yalnızca profil bağlantısı olarak alınır; katılma nedeni en az 30 karakterdir | Geçti | 120 ms |
| not ortalamasında virgül ve nokta kabul edilir | Geçti | 39 ms |

</details>
<details><summary>yetki-matrisi.test.ts (Entegrasyon): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| her sunucu işleminin açıklaması vardır; silinen işlemin açıklaması da silinir | Geçti | 2 ms |
| girişsiz ziyaretçi yalnızca herkese açık listedeki işlemleri çağırabilir | Geçti | 1 ms |
| etkinlikte görevi olmayan hesap ve başka etkinliğin organizatörü yalnızca kişisel işlemleri çağırabilir | Geçti | 1 ms |
| yönetici, atanmadığı etkinlikte jüri ya da katılımcı yerine geçemez | Geçti | 1 ms |
| docs/yetki-matrisi.md ölçülen matrisle aynıdır | Geçti | 1,5 sn |

</details>
<details><summary>yetki-siniri.test.ts (Entegrasyon): 2/2</summary>

| Test | Sonuç | Süre |
|---|---|---|
| başka etkinliğin organizatörü 151 işlemin hiçbiriyle bu etkinliğin verisine dokunamaz | Geçti | 18,6 sn |
| organizatör, başka etkinlikte kaydı olan birinin hesap etkinleştirme bağlantısını ele geçiremez | Geçti | 81 ms |

</details>
<details><summary>arama-takvim.test.ts (Birim): 3/3</summary>

| Test | Sonuç | Süre |
|---|---|---|
| Türkçe harfler ve büyük-küçük harf fark etmez, sözcük sırası önemsizdir | Geçti | 3 ms |
| veritabanı aramasına i/İ ve ı/I biçimleri de gider | Geçti | 1 ms |
| pazartesiden başlar, boş haftayı atlar, günü Türkiye saatine göre bulur | Geçti | 16 ms |

</details>
<details><summary>audit-logic.test.ts (Birim): 6/6</summary>

| Test | Sonuç | Süre |
|---|---|---|
| kodda kaydedilen her işlemin Türkçe karşılığı vardır, kullanılmayan karşılık yoktur | Geçti | 12 ms |
| her dışa aktarma türünün adı vardır | Geçti | 1 ms |
| yalnızca gerçekten değişen alanlar, okunur adla | Geçti | 1 ms |
| silinen kaydın eski değeri, eklenenin yeni değeri görünür | Geçti | 1 ms |
| kimlikler ada çevrilir, tarih ve diziler okunur yazılır | Geçti | 1 ms |
| tanınmayan işlem ekranı bozmaz | Geçti | 1 ms |

</details>
<details><summary>belgeler.test.ts (Birim): 6/6</summary>

| Test | Sonuç | Süre |
|---|---|---|
| belgeler arası bağlantılar ve başlık çapaları var | Geçti | 10 ms |
| anılan dosyalar ve npm komutları var | Geçti | 2 ms |
| her API adresi api.md içinde, belgedeki her adres de kodda var | Geçti | 3 ms |
| ortam değişkenlerinin hepsi kurulum.md'de ve .env.example'da | Geçti | 2 ms |
| kullanım kılavuzu organizatör menüsündeki her sayfayı anlatır | Geçti | 52 ms |
| hız sınırı tablosu koddaki sayılarla aynı | Geçti | 14 ms |

</details>
<details><summary>camp-logic.test.ts (Birim): 19/19</summary>

| Test | Sonuç | Süre |
|---|---|---|
| yalnızca rol varsayılanı varsa onu kullanır | Geçti | 2 ms |
| eğitime özel tarife rol varsayılanını ezer | Geçti | 1 ms |
| kişiye özel tarife eğitime özeli ezer | Geçti | 1 ms |
| kişi+eğitim en yüksek önceliktir, sıra fark etmez | Geçti | 1 ms |
| başka kişi/eğitim/rol ve pasif tarifeler eşleşmez | Geçti | 1 ms |
| dakika × saatlik ücret / 60, kuruş hassasiyetinde | Geçti | 1 ms |
| kayan nokta hatası yapmaz | Geçti | 1 ms |
| geçersiz süre ve tutarı reddeder | Geçti | 1 ms |
| geçerli pencere içinde doğrulanır | Geçti | 2 ms |
| bir önceki pencere tolere edilir, daha eskisi reddedilir (süresi dolmuş) | Geçti | 1 ms |
| gelecekteki pencere kabul edilmez | Geçti | 1 ms |
| değiştirilmiş eğitim kimliği ya da imza reddedilir | Geçti | 1 ms |
| yoklama penceresi başlangıçtan 15 dk önce açılır, bitişte kapanır; iptalde kapalı | Geçti | 1 ms |
| geç kalma eşiği sonrası LATE | Geçti | 1 ms |
| kaydı olmayan geçmiş eğitim devamsızlık sayılır; geç kalma ağırlıklı | Geçti | 1 ms |
| iptal edilen ve henüz yapılmamış eğitimler hesaba girmez | Geçti | 1 ms |
| mazeret ayarı: katılım sayılır ya da paydadan düşülür | Geçti | 1 ms |
| eşik sınırında uygun sayılır, uyarı bandı WARN | Geçti | 1 ms |
| RFC 5545 biçiminde, kaçışlı ve iptal işaretli üretir | Geçti | 1 ms |

</details>
<details><summary>certificate-logic.test.ts (Birim): 6/6</summary>

| Test | Sonuç | Süre |
|---|---|---|
| biçime uyar ve karıştırılan karakter içermez | Geçti | 8 ms |
| elle yazım farklarını düzeltir, bozuk numarayı reddeder | Geçti | 1 ms |
| yalnızca ayarda açık olan koşullar engeller | Geçti | 1 ms |
| belge türüne ait olmayan değişkeni yakalar | Geçti | 1 ms |
| ödül derecesini yazar | Geçti | 1 ms |
| satırlar genişliği aşmaz, uzun sözcük bölünür | Geçti | 1 ms |

</details>
<details><summary>console-spatial.test.ts (Birim): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| dikey listede aşağı/yukarı bir sonrakine gider | Geçti | 2 ms |
| kart ızgarasında aynı sütunu tercih eder | Geçti | 1 ms |
| aynı satırdaki öğe aşağı tuşuyla seçilmez | Geçti | 1 ms |
| örtüşen uzak aday, örtüşmeyen yakın adaydan önce gelir | Geçti | 1 ms |
| örtüşen aday yoksa en yakın çapraz adaya gider | Geçti | 1 ms |

</details>
<details><summary>export-format.test.ts (Birim): 1/1</summary>

| Test | Sonuç | Süre |
|---|---|---|
| eksi sayı sayı kalır, formül gibi başlayan metin etkisizleştirilir | Geçti | 2 ms |

</details>
<details><summary>islem-baglantisi.test.ts (Birim): 1/1</summary>

| Test | Sonuç | Süre |
|---|---|---|
| işlem içinde ikinci veritabanı bağlantısı istenmez | Geçti | 21 ms |

</details>
<details><summary>jam-logic.test.ts (Birim): 12/12</summary>

| Test | Sonuç | Süre |
|---|---|---|
| 16 programcı + 8 tasarımcı → 8 takım, her biri 2P+1T | Geçti | 4 ms |
| yetersiz tasarımcıda takım üretmez (kabul testi 10) | Geçti | 1 ms |
| aynı tohum aynı sonucu, farklı tohum farklı sonucu verir | Geçti | 1 ms |
| puanlar dengeli dağıtılır (yılan sırası) | Geçti | 1 ms |
| fazla kişi takımlara dağıtılır ve uyarılır | Geçti | 1 ms |
| tema açıklama anından önce okunamaz | Geçti | 1 ms |
| teslim penceresi (kabul testi 13) | Geçti | 1 ms |
| oylama penceresi | Geçti | 1 ms |
| ağırlıklı ve normalize toplam | Geçti | 1 ms |
| eksik ya da aralık dışı puan reddedilir | Geçti | 1 ms |
| ortalama, eşitlik kuralı ve paylaşılan sıra | Geçti | 1 ms |
| index.html kökte ya da tek klasörde bulunur | Geçti | 1 ms |

</details>
<details><summary>kabul-listesi.test.ts (Birim): 1/1</summary>

| Test | Sonuç | Süre |
|---|---|---|
| şartnamedeki 24 kritik kabul testinin her birinin en az bir testi vardır | Geçti | 4 ms |

</details>
<details><summary>organization-logic.test.ts (Birim): 21/21</summary>

| Test | Sonuç | Süre |
|---|---|---|
| 1250 → 1250 | Geçti | 2 ms |
| 1250,5 → 1250.5 | Geçti | 1 ms |
| 1250.50 → 1250.50 | Geçti | 1 ms |
| 1.250 → 1250 | Geçti | 1 ms |
| 1.250,50 → 1250.50 | Geçti | 1 ms |
| 12.345.678,90 → 12345678.90 | Geçti | 1 ms |
|  1.250 ₺  → 1250 | Geçti | 1 ms |
| 0 → 0 | Geçti | 1 ms |
| -5 reddedilir | Geçti | 1 ms |
| 1,250.50 reddedilir | Geçti | 1 ms |
| 12,345 reddedilir | Geçti | 1 ms |
| 1.25.0 reddedilir | Geçti | 1 ms |
| abc reddedilir | Geçti | 1 ms |
|  reddedilir | Geçti | 1 ms |
| 1e5 reddedilir | Geçti | 1 ms |
| 1234567890 reddedilir | Geçti | 1 ms |
| form değeri yeniden okunduğunda aynı kalır | Geçti | 1 ms |
| gerçekleşen ile bekleyeni ayırır, plan aşımını beklenenle birlikte bulur | Geçti | 1 ms |
| gelir planı aşılınca kalan eksiye düşmez | Geçti | 1 ms |
| katılımcı yoksa kişi başı maliyet hesaplanmaz | Geçti | 1 ms |
| büyük takımı önce, sığdığı en dar alana koyar; sığmayanı bildirir | Geçti | 1 ms |

</details>
<details><summary>report-logic.test.ts (Birim): 6/6</summary>

| Test | Sonuç | Süre |
|---|---|---|
| daveti reddeden de kabul edilmiş sayılır, onaylayan ayrı gösterilir | Geçti | 2 ms |
| gruplar toplamı korur; sayıya ya da ada göre sıralanır | Geçti | 1 ms |
| gün İstanbul saatine göre ayrılır, boş günler sıfır yazılır | Geçti | 1 ms |
| uzun aralık haftalık toplanır ve hiçbir kayıt kaybolmaz | Geçti | 1 ms |
| boş veride bölme hatası olmaz | Geçti | 1 ms |
| hücre biçimi | Geçti | 1 ms |

</details>
<details><summary>story-content.test.ts (Birim): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| varsayılan metinler kendi kurallarına uyar | Geçti | 5 ms |
| her aşamanın sahnesi ve metni var | Geçti | 1 ms |
| bozuk ya da eksik kayıt sayfayı kırmaz, geçerli alanlar korunur | Geçti | 1 ms |
| uzun kutu, fazla kutu, boş metin ve bilinmeyen değişken reddedilir | Geçti | 1 ms |
| değişkenler gerçek değerlerle dolar | Geçti | 1 ms |

</details>
<details><summary>veri-modeli.test.ts (Birim): 1/1</summary>

| Test | Sonuç | Süre |
|---|---|---|
| docs/veri-modeli.md şemayla aynıdır | Geçti | 14 ms |

</details>
<details><summary>hazirlik.setup.ts (Tarayıcı): 8/8</summary>

| Test | Sonuç | Süre |
|---|---|---|
| giriş: yonetici | Geçti | 1,2 sn |
| giriş: organizator | Geçti | 1,2 sn |
| giriş: egitmen | Geçti | 1,2 sn |
| giriş: asistan | Geçti | 1 sn |
| giriş: juri | Geçti | 860 ms |
| giriş: katilimci | Geçti | 928 ms |
| giriş: katilimci2 | Geçti | 683 ms |
| giriş: ziyaretci | Geçti | 642 ms |

</details>
<details><summary>kabul.spec.ts (Tarayıcı): 11/11</summary>

| Test | Sonuç | Süre |
|---|---|---|
| KT-01 KT-19: başvuru doldurulur, sahte PDF reddedilir, e-posta doğrulanır, ikinci başvuru engellenir | Geçti | 3,2 sn |
| KT-22: iptal edilen belge doğrulama sayfasında geçersiz görünür | Geçti | 845 ms |
| KT-23: oyun tarayıcıda çalışır ama siteye, çereze ve depolamaya erişemez | Geçti | 890 ms |
| KT-06 KT-07 KT-18: organizatör sayfaları, başkasının başvurusu, ücretler ve yabancı etkinlik kapalıdır | Geçti | 2,2 sn |
| KT-11: açıklanmamış tema hiçbir sayfanın içinde geçmez | Geçti | 727 ms |
| oyun teslim edilir ve kesinleştirilir | Geçti | 1,6 sn |
| KT-13: süresi dolan etkinlikte teslim formu yoktur | Geçti | 683 ms |
| kendi belgesini PDF olarak indirir, başkasınınkini indiremez | Geçti | 382 ms |
| KT-24: halk oylamasında tek oy verilir | Geçti | 1,3 sn |
| KT-14: jüri puanını onaylar, sonra değiştiremez | Geçti | 1,1 sn |
| KT-17: hakediş süresi gerekçeyle düzeltilir ve geçmişte görünür | Geçti | 1,5 sn |

</details>
<details><summary>sayfalar.spec.ts (Tarayıcı): 13/13</summary>

| Test | Sonuç | Süre |
|---|---|---|
| genel sayfalar girişsiz açılır | Geçti | 4 sn |
| olmayan adres Türkçe sayfa gösterir | Geçti | 512 ms |
| organizator menüsü: APPLICATION | Geçti | 16 sn |
| organizator menüsü: TRAINING | Geçti | 15,9 sn |
| organizator menüsü: JAM | Geçti | 15,6 sn |
| organizator menüsü: JUDGING | Geçti | 16,5 sn |
| organizator menüsü: ARCHIVED | Geçti | 17,4 sn |
| egitmen menüsü: TRAINING | Geçti | 3,8 sn |
| asistan menüsü: TRAINING | Geçti | 3,6 sn |
| juri menüsü: JUDGING | Geçti | 2,7 sn |
| katilimci menüsü: TRAINING | Geçti | 4,1 sn |
| katilimci menüsü: JAM | Geçti | 4,2 sn |
| katilimci menüsü: ARCHIVED | Geçti | 4,1 sn |

</details>
<details><summary>uygulama.spec.ts (Tarayıcı): 5/5</summary>

| Test | Sonuç | Süre |
|---|---|---|
| ziyaretçi telefonda oyun arar; etkinlik sayfasında ekip görünür | Geçti | 1,6 sn |
| uygulama bildirimi ve simgeleri geçerli | Geçti | 204 ms |
| Ctrl+K ile aday bulunur; klavyeyle gezilip açılır | Geçti | 1,8 sn |
| eğitim programı takvim olarak görünür | Geçti | 854 ms |
| bağlantı kesilince Türkçe sayfa çıkar; kişisel sayfalar tarayıcıda saklanmaz | Geçti | 1,4 sn |

</details>
