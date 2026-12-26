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
