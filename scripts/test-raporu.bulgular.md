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
