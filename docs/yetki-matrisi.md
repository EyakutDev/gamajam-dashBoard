# Yetki matrisi

> Bu tablo elle yazılmaz. `tests/integration/yetki-matrisi.test.ts`, sitedeki her sunucu işlemini ve veri indirme adresini
> on farklı kimlikle gerçekten çağırıp sonucu buraya yazar. Kod ile belge ayrışırsa CI hata verir.
> Yetki bilerek değiştirildiyse belge `npm run docs:uret` ile yenilenir.

## Kararı kim, nerede veriyor?

Her işlem sunucuda üç soruyla sınanır. Menüde gizlemek güvenlik sayılmaz; tarayıcıdan gelen rol bilgisi hiç okunmaz.

1. **Kim?** Oturum geçerli mi, hesap etkin mi, geçici şifre değiştirilmiş mi? (`src/modules/auth/session.ts`)
2. **Bu etkinlikte görevi ne?** Rol etkinlik başına verilir (`EventRoleAssignment`). 2026'nın organizatörü 2027'de yetkisizdir. (`src/modules/authz/policy.ts`)
3. **Bu kayıt onun mu?** Takım üyeliği, eğitime atanma, belgenin ya da paylaşımın sahibi olma. (`requireTeamMember`, `requireTraining`)

## Bilinmesi gereken kurallar

- **Bir kişi birden fazla rol alabilir;** yetkileri toplanır. Rol kaldırılınca yetki bir sonraki istekte düşer, yeniden giriş gerekmez.
- **Yönetici her etkinlikte organizatör sayılır** ama jüri, eğitmen ya da katılımcı yerine geçemez. Atanmamış birinin puanı yarışma sonucunu etkileyemez.
- **Başkasının kaydı 403 ya da 404 döner.** Kişinin görmemesi gereken kaynaklarda 404 tercih edilir, böylece kaydın varlığı da belli olmaz.
- **Yetki yetmez, kural da gerekir.** ✓ işareti "yetki katmanından geçer" demektir. Süresi dolmuş teslim, dolu kontenjan ya da kendi takımına oy gibi durumlar ayrıca iş kuralıyla reddedilir.

## Sütunlar

| Sütun | Kim? |
|---|---|
| Girişsiz | Hesabı olmayan ya da giriş yapmamış ziyaretçi, başvuru sahibi |
| Rolsüz | Giriş yapmış ama bu etkinlikte görevi olmayan kişi |
| Dış org. | Başka bir etkinliğin organizatörü |
| Katılımcı | Bu etkinliğin katılımcısı; işlem yapılan kayıt başka takıma ait |
| Takım üyesi | İşlem yapılan kaydın ait olduğu takımın üyesi |
| Yrd. eğt., Eğitmen | İşlem yapılan eğitime atanmış kişi |

## Sunucu işlemleri (151)

### Hesap ve oturum

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Giriş yapma | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Çıkış yapma | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Kendi şifresini değiştirme | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Şifre sıfırlama bağlantısı isteme | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Bağlantıyla şifre belirleme (tek kullanımlık) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Hesap etkinleştirme (tek kullanımlık bağlantı) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Kendi profilini düzenleme | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

### Sistem yönetimi

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Hesap etkinleştirme, pasifleştirme | – | – | – | – | – | – | – | – | – | ✓ |
| Kişisel verileri silme | – | – | – | – | – | – | – | – | – | ✓ |
| Yöneticilik verme, alma | – | – | – | – | – | – | – | – | – | ✓ |
| Fakülte ekleme | – | – | – | – | – | – | – | – | – | ✓ |
| Bölüm ekleme | – | – | – | – | – | – | – | – | – | ✓ |
| Fakülteyi açma, kapama | – | – | – | – | – | – | – | – | – | ✓ |
| Bölümü açma, kapama | – | – | – | – | – | – | – | – | – | ✓ |

### Etkinlik, tema ve ekip

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Etkinlik oluşturma, kopyalama | – | – | – | – | – | – | – | – | – | ✓ |
| Temel bilgiler, tarihler, kontenjan | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Kural ve eşik ayarları | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Taslak, yayın, arşiv durumu | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Aşama değiştirme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Görsel tema sürümü oluşturma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Tema sürümünü yayına alma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| SSS ekleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| SSS silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ekibe kişi davet etme, rol verme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Rol kaldırma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Eğitmen için Teams mesajı | – | – | – | – | – | – | – | – | – | – |
| Başvuru formu alan ayarları | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Başvuru formuna alan ekleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ek alanı açma, kapama | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Başvuru, seçim ve kabul

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Başvuru yapma | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Başvuru formu ön denetimi | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Başvuru takip bağlantısı isteme | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Başvurusunu güncelleme (gizli bağlantı) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Başvurusunu geri çekme (gizli bağlantı) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Aday puanlama ve özel not | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Transkript görüntüleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Öğrenci durumunu doğrulama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Puanları yeniden hesaplama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Başvuru ve jüri kriterleri | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Asil ve yedek liste oluşturma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Gerekçeli elle seçim | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Tek aday kabulü | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Asilleri topluca kabul | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Kalanları sonuçlandırma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Aday için Teams kabul mesajı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Kabul e-postasını yeniden gönderme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Katılım davetini yanıtlama (yalnızca kendi daveti) | – | – | – | ✓ | – | – | – | – | – | – |
| E-posta doğrulama (tek kullanımlık bağlantı) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GitHub bilgisini yenileme | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Eğitim, yoklama ve hakediş

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Eğitim oluşturma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Eğitimi düzenleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Eğitimi iptal etme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Eğitmen atama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Eğitmeni çıkarma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Materyal ekleme (atandığı eğitim) | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Materyal silme (eğitmen: yalnızca kendi eklediği) | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Materyal indirme | – | – | – | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| Soru sorma | – | – | – | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| Soru yanıtlama (atandığı eğitim) | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Eğitimi değerlendirme | – | – | – | ✓ | ✓ | – | – | – | – | – |
| QR yoklama kodu gösterme (atandığı eğitim) | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| QR ile yoklama verme | – | – | – | ✓ | ✓ | – | – | – | – | – |
| Elle yoklama (atandığı eğitim) | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Ücret tarifesi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Tarifeyi kapatma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Gerçekleşen süreyi onaylama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Hakediş düzeltme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Hakediş onayı ve ödeme (kendi hakedişi hariç) | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Hakedişleri topluca onaylama | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Takım, Game Jam, jüri ve oylama

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Kendi yaratıcı girdisi | – | – | – | ✓ | ✓ | – | – | – | – | – |
| Takım ön izlemesi oluşturma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ön izlemeyi silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Takımları kesinleştirme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Üye taşıma, çıkarma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Takım profili | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Yarışma teması ve açıklama anı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Jam süresi ve uzatma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Yarışma kuralları | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Takım görevi ekleme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Takım görevini güncelleme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Takım görevini silme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Devlog yazma | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Devlog silme (yalnızca kendi yazısı) | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| GitHub deposu bağlama | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Destek isteme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Destek talebini üstlenme | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Destek talebini yanıtlama | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| Oyun bilgileri | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Ekran görüntüsü ekleme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Ekran görüntüsü silme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Üye görevleri | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Oyun sürümü teslimi | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Jüriye gidecek sürümü seçme | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Oyunu yayımlama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Yayımlanmamış oyunun dosyasını indirme | – | – | – | – | ✓ | ✓ | – | – | ✓ | ✓ |
| Jüri puanı (yalnızca kendi değerlendirmesi) | – | – | – | – | – | ✓ | – | – | – | – |
| Onaylı değerlendirmeyi yeniden açma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Jüriye hatırlatma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ödül kategorisi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ödül kategorisini silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Sonuçları yayımlama | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Sonuçları geri çekme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Halk oylaması (kişi başı bir oy) | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

### Duyuru

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Duyuru oluşturma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Duyuru düzenleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Duyuru silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Hemen yayımlama | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Mesaj şablonu ve e-posta

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Şablon düzenleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Varsayılan şablona dönme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Başarısız e-postayı yeniden deneme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Tüm başarısızları yeniden deneme | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Medya

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Fotoğraf, video paylaşma | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Paylaşımı düzenleme (kendi paylaşımı) | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Paylaşımı silme (kendi paylaşımı) | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Beğenme | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Yorum yapma | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Yorum silme (kendi yorumu) | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| Kendi etiketini kaldırma | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Uygunsuz içerik bildirme | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Bildirimi sonuçlandırma | – | – | – | – | – | – | – | – | ✓ | ✓ |
| İçeriği gizleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Albüm oluşturma, düzenleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Albüm silme | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Belgeler

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Koşulu sağlayanlara belge | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Tek kişiye belge | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Belge iptali | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Belge şablonu | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Bütçe, kaynak ve görevler

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Hazır bütçe kategorileri | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Bütçe kategorisi ekleme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Bütçe planı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Bütçe kategorisi silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Gelir, gider kaydı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Gelir, gider silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Sponsor kaydı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Sponsor silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Sponsor tahsilatı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Çalışma alanı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Çalışma alanı silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Takımı alana yerleştirme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Otomatik yerleştirme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ekipman kaydı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ekipman silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ekipman tahsisi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Ekipman iadesi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Yemek, ikram planı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Yemek planı silme | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Organizatör görevi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Görev durumu | – | – | – | – | – | – | – | – | ✓ | ✓ |
| Görev silme | – | – | – | – | – | – | – | – | ✓ | ✓ |

### Dosya yükleme

| İşlem | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Yükleme başlatma (girişsiz: yalnızca başvuru transkripti) | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Yüklenen dosyayı doğrulama (yalnızca yükleyen) | – | – | – | – | ✓ | – | – | – | – | – |

## Veri indirme adresleri

| Adres | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/api/export/{tür}` Excel, CSV | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/api/report/{tür}` PDF, Excel, CSV | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/api/denetim?eventId=` etkinliğin denetim kaydı | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/api/denetim` tüm sistemin denetim kaydı | – | – | – | – | – | – | – | – | – | ✓ |
| `/api/belge/{id}` belge PDF'i (sahibi: takım üyesi) | – | – | – | – | ✓ | – | – | – | ✓ | ✓ |
| `/api/belge/onizleme` şablon ön izlemesi | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/api/medya/{id}` etkinliğe özel fotoğraf | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/api/medya/akis` canlı paylaşım duvarı | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Panel sayfaları

Yollar `/panel/e/{eventId}` altındadır. Yetkisi olmayan kişiye 404 döner; sayfanın varlığı da belli olmaz.

| Sayfa | Girişsiz | Rolsüz | Dış org. | Katılımcı | Takım üyesi | Jüri | Yrd. eğt. | Eğitmen | Organizatör | Yönetici |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/ayarlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/basvurular/{appId}` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/basvurular` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/butce` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/butce/sponsorlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/denetim` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/destek` | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| `/duyuru-panosu` | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/duyurular` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/e-postalar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/egitim/{trainingId}` | – | – | – | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| `/egitim/{trainingId}/yoklama` | – | – | – | – | – | – | ✓ | ✓ | ✓ | ✓ |
| `/egitimler` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/egitmen/hakedis` | – | – | – | – | – | – | ✓ | ✓ | – | – |
| `/egitmen` | – | – | – | – | – | – | ✓ | ✓ | – | – |
| `/galeri/{mediaId}` | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/galeri` | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/galeri/paylas` | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/gorevler` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/hakedis` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/jam` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/juri-paneli/{gameId}` | – | – | – | – | – | ✓ | – | – | – | – |
| `/juri-paneli` | – | – | – | – | – | ✓ | – | – | – | – |
| `/juri` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/kabul` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/katilimci/girdiler` | – | – | – | ✓ | ✓ | – | – | – | – | – |
| `/katilimci` | – | – | – | ✓ | ✓ | – | – | – | – | – |
| `/katilimci/pasaport` | – | – | – | ✓ | ✓ | – | – | – | – | – |
| `/katilimci/program` | – | – | – | ✓ | ✓ | – | – | – | – | – |
| `/kaynaklar/ikram` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/kaynaklar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/kriterler` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/medya` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/oyunlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/` | – | – | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/personel` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/raporlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/sablonlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/sertifikalar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/takim/oyun` | – | – | – | ✓ | ✓ | – | – | – | ✓ | ✓ |
| `/takim` | – | – | – | ✓ | ✓ | – | – | – | ✓ | ✓ |
| `/takimlar` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/tema` | – | – | – | – | – | – | – | – | ✓ | ✓ |
| `/yoklama` | – | – | – | – | – | – | – | – | ✓ | ✓ |
