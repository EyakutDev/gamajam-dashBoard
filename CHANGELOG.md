# Sürüm notları

Sürüm numaraları [Semantic Versioning](https://semver.org/lang/tr/) düzenindedir. 1.0.0, canlı yayınla birlikte verilecektir.

## 0.9.0 — 27 Aralık 2026 (teslim adayı)

### Eklendi
- Belgeler: kurulum, kullanım, mimari, veri modeli, yetki matrisi, API, tehdit analizi, test raporu, yedekleme, sınırlılıklar.
- Örnek veri: her aşamadan bir etkinlik ve sekiz demo hesabı.
- 24 kabul testi, her işlemi on farklı kimlikle deneyen yetki testi, eş zamanlılık ve yük testi, S3 deposuyla test.
- İlk yöneticiyi oluşturan `npm run yonetici` ve kovaları hazırlayan `npm run depo:kur`.
- Kendi sunucuda tek komutla yayın (`sunucu/kur.sh`): HTTPS, dosya deposu, zamanlanmış işler ve gece yedeği dahil.
- Panel menüsü tren hattı oldu: bölümler durak, tren bulunulan sayfada bekler; menü kaydırırken yerinde kalır.
- Ctrl+K hızlı arama; telefona yüklenebilir uygulama ve çevrimdışı sayfası.
- Eğitim programında takvim görünümü; etkinlik sayfasında ekip bölümü; sayfa geçişlerinde ilerleme göstergesi.

### Düzeltildi
- Bir katılımcı, kalan başvurular sonuçlandırılmadan vazgeçtiğinde sıradaki yedeğin çağrılmaması.
- Tema açıklanmış olsa da kayıt iletisinin "gizli" demesi.
- Aynı anda çok sayıda başvuru ya da kabul geldiğinde bütün veritabanı bağlantılarının birbirini beklemesi.
- Aynı takımın iki üyesi aynı anda sürüm teslim ettiğinde birinin kaybolması.
- Raporların ve büyük listelerin yavaş açılması.

### Güvenlik
- Bir etkinliğin organizatörü, davet mesajı üzerinden etkinliğiyle ilgisi olmayan bir hesabın etkinleştirme bağlantısını alabiliyordu. Bağlantı artık yalnızca o davetle açılmış yeni hesaplar için verilir.
- Dosya yükleme adresleri tek kullanımlık oldu.
- Üretimde varsayılan `CRON_SECRET` ile uygulama açılmaz.

### Değişti
- Yerel dosya deposu MinIO yerine RustFS (MinIO'nun Docker imajı artık herkese açık değil).

## 25 Aralık 2026
- Pikselköy görünümü ve hikâyeli başvuru.
- Sertifikalar ve belge doğrulama.
- Medya galerisi, moderasyon ve canlı duvar.
- Bütçe, sponsor, ekipman, ikram ve görev dağılımı.
- Raporlar, yıllar arası karşılaştırma ve denetim kaydı ekranı.
- Etkinlik listesi, arşiv ve gizlilik sayfaları; saklama sürelerini uygulayan temizlik işi.
- Başvuruda GitHub adresi bağlantı olarak istenir; katılma nedeni en az 30 karakter.

## 12 Aralık 2026
- Kamp: eğitim programı, materyal, QR yoklama, hakediş.
- Jam: takımlar, tema, oyun teslimi, jüri, halk oylaması.
- Duyurular, hatırlatmalar ve Teams kanalı.
- Konsol modu.

## 8 Aralık 2026
- Temel yapı: veritabanı, oturum, roller, panel.
- Başvuru, değerlendirme, seçim, kabul ve yedek akışı.
