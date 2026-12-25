import { REPORTS } from "@/modules/reports/model";

/** Denetim kaydındaki işlem, alan ve değerlerin Türkçe karşılıkları. Yeni bir işlem eklendiğinde buraya da yazılır (test denetler). */
export const GROUPS = {
  etkinlik: "Etkinlik ve ayarlar", yetki: "Ekip ve yetkiler", basvuru: "Başvuru ve seçim", egitim: "Eğitim ve yoklama", para: "Hakediş ve bütçe",
  jam: "Takım ve jam", sonuc: "Jüri, oy ve sonuçlar", mesaj: "Duyuru ve mesajlar", medya: "Medya", belge: "Belgeler", organizasyon: "Ekipman, ikram ve görevler",
  veri: "Veri görüntüleme ve indirme", hesap: "Hesap ve güvenlik",
} as const;
export type Group = keyof typeof GROUPS;
/** Yalnızca sistem yöneticisinin ekranında bulunan konu (etkinliğe bağlı olmayan kayıtlar) */
export const ADMIN_GROUPS: Group[] = ["hesap"];

type Def = [group: Group, label: string, important?: true];
export const ACTIONS: Record<string, Def> = {
  "event.create": ["etkinlik", "Etkinlik oluşturuldu", true], "event.update": ["etkinlik", "Etkinlik bilgileri değiştirildi"], "event.settings": ["etkinlik", "Etkinlik kuralları değiştirildi", true],
  "event.status": ["etkinlik", "Yayın durumu değiştirildi", true], "event.phase": ["etkinlik", "Aşama değiştirildi", true], "event.faq_add": ["etkinlik", "Sık sorulan soru eklendi"], "event.faq_delete": ["etkinlik", "Sık sorulan soru silindi"],
  "theme.version": ["etkinlik", "Yeni görsel tema sürümü kaydedildi"], "theme.activate": ["etkinlik", "Görsel tema yayına alındı"],
  "role.assign": ["yetki", "Rol verildi", true], "role.revoke": ["yetki", "Rol kaldırıldı", true],
  "application.create": ["basvuru", "Başvuru yapıldı"], "application.verified": ["basvuru", "Başvuru e-postası doğrulandı"], "application.update_by_applicant": ["basvuru", "Başvuran bilgilerini değiştirdi"], "application.withdraw": ["basvuru", "Başvuru geri çekildi"],
  "application.accept": ["basvuru", "Başvuru kabul edildi", true], "application.student_verified": ["basvuru", "Öğrencilik doğrulaması değiştirildi"], "review.draft": ["basvuru", "Değerlendirme taslağı kaydedildi"], "review.submit": ["basvuru", "Değerlendirme gönderildi"],
  "review.recompute": ["basvuru", "Başvuru puanları yeniden hesaplandı"], "criteria.save": ["basvuru", "Değerlendirme kriterleri değiştirildi", true], "selection.build_lists": ["basvuru", "Asil ve yedek listeler oluşturuldu", true], "selection.manual_move": ["basvuru", "Başvurunun listesi elle değiştirildi", true],
  "selection.finalize": ["basvuru", "Seçim sonuçlandırıldı", true], "invite.confirm": ["basvuru", "Katılım onaylandı"], "invite.decline": ["basvuru", "Katılımdan vazgeçildi"], "invite.expired": ["basvuru", "Katılım onayının süresi doldu"],
  "form.field_add": ["basvuru", "Başvuru formuna alan eklendi"], "form.field_toggle": ["basvuru", "Başvuru formu alanı açıldı ya da kapatıldı"], "form.core_config": ["basvuru", "Başvuru formunun temel alanları değiştirildi"],
  "training.create": ["egitim", "Eğitim eklendi"], "training.update": ["egitim", "Eğitim değiştirildi"], "training.cancel": ["egitim", "Eğitim iptal edildi", true], "training.staff_assign": ["egitim", "Eğitime görevli atandı"], "training.staff_remove": ["egitim", "Görevli eğitimden çıkarıldı"],
  "training.duration_approve": ["egitim", "Eğitim süresi onaylandı", true], "attendance.qr": ["egitim", "QR ile yoklama verildi"], "attendance.qr_rejected": ["egitim", "QR yoklaması reddedildi"], "attendance.manual": ["egitim", "Yoklama elle değiştirildi", true],
  "material.add": ["egitim", "Materyal eklendi"], "material.delete": ["egitim", "Materyal silindi"], "question.answer": ["egitim", "Soru yanıtlandı"],
  "rate.save": ["para", "Ücret tarifesi kaydedildi", true], "rate.deactivate": ["para", "Ücret tarifesi kapatıldı", true], "payout.approved": ["para", "Hakediş onaylandı", true], "payout.paid": ["para", "Hakediş ödendi", true], "payout.adjust": ["para", "Hakediş düzeltildi", true],
  "budget.plan": ["para", "Bütçe planı değiştirildi"], "budget.categories_default": ["para", "Hazır bütçe kategorileri eklendi"], "budget.category_create": ["para", "Bütçe kategorisi eklendi"], "budget.category_delete": ["para", "Bütçe kategorisi silindi"],
  "budget.item_create": ["para", "Gelir ya da gider eklendi"], "budget.item_update": ["para", "Gelir ya da gider değiştirildi", true], "budget.item_delete": ["para", "Gelir ya da gider silindi", true],
  "sponsor.create": ["para", "Sponsor eklendi"], "sponsor.update": ["para", "Sponsor değiştirildi"], "sponsor.delete": ["para", "Sponsor silindi", true], "sponsor.collect": ["para", "Sponsor ödemesi kaydedildi", true],
  "creative.save": ["jam", "Yaratıcı girdiler kaydedildi"], "teams.preview": ["jam", "Takım taslağı oluşturuldu"], "teams.discard": ["jam", "Takım taslağı silindi"], "teams.apply": ["jam", "Takımlar oluşturuldu", true], "teams.move": ["jam", "Kişinin takımı değiştirildi", true], "teams.left": ["jam", "Kişi takımdan ayrıldı", true],
  "team.profile": ["jam", "Takım profili değiştirildi"], "jam.theme": ["jam", "Jam teması kaydedildi", true], "jam.window": ["jam", "Jam saatleri değiştirildi", true], "jam.extend": ["jam", "Teslim süresi uzatıldı", true], "jam.rules": ["jam", "Jam kuralları değiştirildi"],
  "devlog.create": ["jam", "Devlog yazısı eklendi"], "devlog.delete": ["jam", "Devlog yazısı silindi"], "game.repo": ["jam", "Oyunun depo bağlantısı değiştirildi"], "support.resolve": ["jam", "Destek talebi çözüldü"],
  "game.save": ["jam", "Oyun bilgileri kaydedildi"], "game.submit": ["jam", "Oyun sürümü yüklendi"], "game.html5_rejected": ["jam", "Tarayıcı sürümü açılamadı"], "game.finalize": ["jam", "Teslim kesinleştirildi", true], "game.auto_finalize": ["jam", "Teslim süre sonunda kendiliğinden kesinleşti", true],
  "game.publish": ["jam", "Oyun yayımlandı"], "game.unpublish": ["jam", "Oyun yayından kaldırıldı", true],
  "vote.cast": ["sonuc", "Oy kullanıldı"], "jury.draft": ["sonuc", "Jüri taslağı kaydedildi"], "jury.submit": ["sonuc", "Jüri değerlendirmesi gönderildi"], "jury.reopen": ["sonuc", "Jüri değerlendirmesi yeniden açıldı", true], "jury.remind": ["sonuc", "Jüriye hatırlatma gönderildi"],
  "award.category.create": ["sonuc", "Ödül kategorisi eklendi"], "award.category.update": ["sonuc", "Ödül kategorisi değiştirildi"], "award.category.delete": ["sonuc", "Ödül kategorisi silindi"], "results.publish": ["sonuc", "Sonuçlar yayımlandı", true], "results.withdraw": ["sonuc", "Sonuçlar geri çekildi", true],
  "announcement.create": ["mesaj", "Duyuru oluşturuldu"], "announcement.update": ["mesaj", "Duyuru düzeltildi"], "announcement.delete": ["mesaj", "Duyuru silindi"], "announcement.publish_now": ["mesaj", "Duyuru hemen yayımlandı"], "announcement.dispatch": ["mesaj", "Duyuru alıcılara gönderildi"],
  "template.save": ["mesaj", "Mesaj şablonu değiştirildi"], "template.reset": ["mesaj", "Mesaj şablonu varsayılana döndü"], "teams.instructor_message": ["mesaj", "Eğitmen için Teams mesajı hazırlandı"], "teams.participant_message": ["mesaj", "Katılımcı için Teams mesajı hazırlandı"],
  "email.resend": ["mesaj", "Kabul e-postası yeniden gönderildi"], "email.retry": ["mesaj", "E-posta yeniden denendi"], "email.retry_all": ["mesaj", "Başarısız e-postalar yeniden denendi"],
  "media.edit": ["medya", "Başkasının paylaşımı değiştirildi"], "media.delete": ["medya", "Paylaşım silindi"], "media.comment_delete": ["medya", "Başkasının yorumu silindi"], "media.auto_hide": ["medya", "Şikâyet sayısı nedeniyle gizlendi", true], "media.hide": ["medya", "Paylaşım gizlendi", true],
  "media.keep": ["medya", "Şikâyet reddedildi, paylaşım kaldı"], "media.restore": ["medya", "Paylaşım yeniden gösterildi"], "media.album_save": ["medya", "Albüm kaydedildi"], "media.album_delete": ["medya", "Albüm silindi"], "file.rejected": ["medya", "Yüklenen dosya reddedildi"],
  "certificate.template": ["belge", "Belge şablonu değiştirildi"], "certificate.issue": ["belge", "Belgeler düzenlendi"], "certificate.issue_one": ["belge", "Tek kişiye belge düzenlendi", true], "certificate.auto_issue": ["belge", "Belgeler kendiliğinden düzenlendi"],
  "certificate.revoke": ["belge", "Belge iptal edildi", true], "certificate.revoke_stale": ["belge", "Sonuç değişince ödül belgeleri iptal edildi", true],
  "workspace.create": ["organizasyon", "Çalışma alanı eklendi"], "workspace.update": ["organizasyon", "Çalışma alanı değiştirildi"], "workspace.delete": ["organizasyon", "Çalışma alanı silindi"], "workspace.assign": ["organizasyon", "Takımın çalışma alanı değiştirildi"],
  "equipment.create": ["organizasyon", "Ekipman eklendi"], "equipment.update": ["organizasyon", "Ekipman değiştirildi"], "equipment.delete": ["organizasyon", "Ekipman silindi"], "equipment.allocate": ["organizasyon", "Ekipman verildi"], "equipment.return": ["organizasyon", "Ekipman geri alındı"],
  "meal.create": ["organizasyon", "Öğün eklendi"], "meal.update": ["organizasyon", "Öğün değiştirildi"], "meal.delete": ["organizasyon", "Öğün silindi"],
  "orgtask.create": ["organizasyon", "Görev eklendi"], "orgtask.update": ["organizasyon", "Görev değiştirildi"], "orgtask.status": ["organizasyon", "Görevin durumu değiştirildi"], "orgtask.delete": ["organizasyon", "Görev silindi"],
  export: ["veri", "Veri dışa aktarıldı", true], "file.transcript_view": ["veri", "Transkript görüntülendi", true], "material.download": ["veri", "Materyal indirildi"],
  "auth.login": ["hesap", "Giriş yapıldı"], "auth.login_failed": ["hesap", "Hatalı giriş denemesi", true], "auth.password_changed": ["hesap", "Şifre değiştirildi"], "auth.password_reset": ["hesap", "Şifre sıfırlandı", true], "auth.activated": ["hesap", "Hesap etkinleştirildi"],
  "user.activate": ["hesap", "Hesap açıldı", true], "user.deactivate": ["hesap", "Hesap kapatıldı", true], "user.system_role": ["hesap", "Sistem yöneticiliği değiştirildi", true], "user.erase": ["hesap", "Kişisel veriler silindi", true], "privacy.retention": ["hesap", "Saklama süresi dolan veriler temizlendi"],
  "faculty.create": ["hesap", "Fakülte eklendi"], "faculty.toggle": ["hesap", "Fakülte açıldı ya da kapatıldı"], "department.create": ["hesap", "Bölüm eklendi"], "department.toggle": ["hesap", "Bölüm açıldı ya da kapatıldı"],
};

/** İçeriği denetim ekranında da gösterilmeyen işlemler: oy gizlidir; değerlendirme puanını, kendi puanını vermemiş organizatör göremez. */
export const SECRET_ACTIONS = new Set(["vote.cast", "review.submit", "review.draft"]);

const FIELDS: Record<string, string> = {
  name: "Ad", title: "Başlık", description: "Açıklama", body: "Metin", location: "Yer", startsAt: "Başlangıç", endsAt: "Bitiş", status: "Durum", phase: "Aşama", role: "Rol", type: "Tür", kind: "Tür", amount: "Tutar", planned: "Plan", categoryId: "Kategori", category: "Kategori", documentNo: "Belge no",
  sponsorId: "Sponsor", userId: "Kişi", assigneeId: "Sorumlu", teamId: "Takım", trainingId: "Eğitim", gameId: "Oyun", dueAt: "Son tarih", date: "Tarih", quantity: "Adet", to: "Verilen yer", workspace: "Çalışma alanı", capacity: "Kişi sayısı", headcount: "Kişi sayısı", cost: "Maliyet", mealType: "Öğün",
  isConfirmed: "Kesinleşti", isActive: "Açık", hourlyRate: "Saatlik ücret", actualMinutes: "Gerçekleşen süre (dk)", minutes: "Süre (dk)", created: "Yeni hakediş", updated: "Güncellenen hakediş", locked: "Dokunulmayan hakediş", missing: "Tarifesi eksik", note: "Not", number: "Belge numarası", numbers: "Belge numaraları", count: "Adet",
  list: "Liste", fromReserve: "Yedekten", waitlisted: "Yedek", rejected: "Ret", total: "Puan", reason: "Neden", audience: "Alıcılar", publishAt: "Yayın zamanı", sendEmail: "E-posta gönder", isPublic: "Herkese açık", dispatchedAt: "Gönderim", recipients: "Alıcı", emails: "E-posta", revealAt: "Açıklanma", changedText: "Tema metni değişti",
  jamStart: "Jam başlangıcı", jamEnd: "Jam bitişi", resultsAt: "Sonuç açıklama", awards: "Ödül sayısı", removed: "Kaldırılan", version: "Sürüm", html5: "Tarayıcıda oynanır", repoUrl: "Depo", visibility: "Görünürlük", reports: "Şikâyet", exported: "İçerik", rows: "Satır", format: "Biçim", filters: "Süzgeç", admin: "Sistem yöneticisi", verified: "Doğrulandı", ok: "Başarılı",
  year: "Yıl", contactEmail: "İletişim e-postası", contactPhone: "İletişim telefonu", rules: "Kurallar", applicationStart: "Başvuru başlangıcı", applicationEnd: "Başvuru bitişi", trainingStart: "Eğitim başlangıcı", trainingEnd: "Eğitim bitişi", quotaProgrammer: "Programcı kontenjanı", quotaDesigner: "Tasarımcı kontenjanı", copiedFrom: "Kopyalanan etkinlik",
  cashAmount: "Nakit destek", inKindDescription: "Ayni destek", inKindValue: "Ayni destek değeri", url: "Bağlantı", logoUrl: "Logo", serialNo: "Seri no", notes: "Notlar", scope: "Kapsam", places: "Derece sayısı", source: "Kaynak", signatory: "İmza", accent: "Renk", key: "Alan", label: "Etiket", required: "Zorunlu", options: "Seçenekler", helpText: "Yardım metni",
  question: "Soru", facultyId: "Fakülte", weight: "Ağırlık", waived: "Aranmayan koşullar", teams: "Takım", replaced: "Yerine geçilen takım", filled: "Doldurulan alan", points: "Puan", seed: "Karışım anahtarı",
  selection: "Seçim", attendance: "Devam", creative: "Yaratıcı girdiler", jam: "Jam", jury: "Jüri", voting: "Halk oylaması", certificates: "Belgeler", reminders: "Hatırlatmalar", storage: "Depolama", integrations: "Bağlantılar", fields: "Alanlar", deadline: "Son tarih", config: "Kural",
  priorityClassYears: "Öncelikli sınıflar", classYearBonus: "Sınıf önceliği puanı", previouslyRejectedBonus: "Önceki ret puanı", reserveCount: "Yedek sayısı", confirmationDays: "Onay süresi (gün)", acceptanceMethod: "Kabul yöntemi", allowedEmailDomains: "İzinli e-posta alanları", studentNoPattern: "Öğrenci no kuralı", minGpa: "En düşük ortalama", emailMustMatchStudentNo: "E-posta öğrenci no ile aynı olmalı",
  threshold: "Geçme eşiği (%)", warnBelow: "Uyarı eşiği (%)", lateAfterMinutes: "Geç sayılma (dk)", lateWeight: "Geç kalmanın değeri", excusedCountsAsPresent: "Mazeretli katılmış sayılır", qrValiditySeconds: "QR geçerliliği (sn)", teamCount: "Takım sayısı", programmersPerTeam: "Takım başına programcı", designersPerTeam: "Takım başına tasarımcı",
  maxBuildSizeMb: "En büyük oyun dosyası (MB)", tieBreak: "Eşitlik kuralı", enabled: "Açık", autoIssue: "Kendiliğinden düzenle", participantRequiresAttendance: "Devam şartı aranır", participantRequiresSubmission: "Teslim şartı aranır", applicationHoursBefore: "Başvuru hatırlatması (saat)", trainingHoursBefore: "Eğitim hatırlatması (saat)", submissionHoursBefore: "Teslim hatırlatması (saat)", taskHoursBefore: "Görev hatırlatması (saat)", juryDaily: "Jüriye günlük hatırlatma", email: "E-posta", userQuotaMb: "Kişi başı kota (MB)", teamsWebhookUrl: "Teams bağlantısı",
  unverified: "Doğrulanmamış başvuru", transcripts: "Transkript", orphans: "Sahipsiz dosya", applications: "Başvuru", votes: "Oy", github: "GitHub önbelleği", ips: "IP adresi",
};
const VALUES: Record<string, string> = {
  ORGANIZER: "Organizatör", INSTRUCTOR: "Eğitmen", ASSISTANT: "Yardımcı eğitmen", JURY: "Jüri", PARTICIPANT: "Katılımcı", PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı", DRAFT: "Taslak", PUBLISHED: "Yayında", ARCHIVED: "Arşiv",
  APPLICATION: "Başvuru", SELECTION: "Seçim", TRAINING: "Eğitim", JAM: "Jam", JUDGING: "Değerlendirme", COMPLETED: "Tamamlandı", PRESENT: "Katıldı", LATE: "Geç kaldı", EXCUSED: "Mazeretli", ABSENT: "Gelmedi", PENDING: "Bekliyor", APPROVED: "Onaylandı", PAID: "Ödendi", SUBMITTED: "Gönderildi",
  PRINCIPAL: "Asil", RESERVE: "Yedek", NONE: "Liste dışı", INCOME: "Gelir", EXPENSE: "Gider", TODO: "Yapılacak", DOING: "Yapılıyor", DONE: "Bitti", PUBLIC: "Herkese açık", EVENT: "Etkinliğe özel", BREAKFAST: "Kahvaltı", LUNCH: "Öğle yemeği", DINNER: "Akşam yemeği", SNACK: "İkram", NIGHT: "Gece atıştırması",
  MAIN: "Ana sponsor", GOLD: "Altın", SILVER: "Gümüş", SUPPORTER: "Destekçi", MEDIA: "Medya", COMPUTER: "Bilgisayar", PERIPHERAL: "Çevre birimi", AV: "Ses ve görüntü", NETWORK: "Ağ ve elektrik", OTHER: "Diğer", PUBLIC_VOTE: "Halk oyu", MANUAL: "Elle", FIRST_CRITERION: "İlk kriter", PUBLIC_VOTES: "Halk oyu", EARLIEST_FINAL: "Erken teslim", ACTIVATION_LINK: "Etkinleştirme bağlantısı", TEMP_PASSWORD: "Geçici şifre",
};

/** Dışa aktarılan listeler; "report:" ile başlayanlar rapor ekranındaki raporlardır. */
const EXPORTS: Record<string, string> = {
  applications: "Başvuru listesi", attendance: "Yoklama", payouts: "Hakedişler", "budget-report": "Maliyet raporu", budget: "Gelir ve gider hareketleri", sponsors: "Sponsorlar", equipment: "Ekipman", meals: "Yemek planı", tasks: "Görevler", audit: "Denetim kaydı",
  ...Object.fromEntries(Object.entries(REPORTS).map(([k, v]) => [`report:${k}`, `Rapor: ${v}`])),
};
export const exportLabel = (k: unknown) => (typeof k === "string" && Object.hasOwn(EXPORTS, k) ? EXPORTS[k] : k);
export const EXPORT_KINDS = Object.keys(EXPORTS);

/** "attendance.threshold" → "Devam › Geçme eşiği (%)". Kimlik olan parçalar names ile ada çevrilir. */
export const fieldLabel = (path: string, names: Map<string, string>) => path.split(".").map((p) => names.get(p) ?? FIELDS[p] ?? p).join(" › ");
export const valueLabel = (v: string) => (Object.hasOwn(VALUES, v) ? VALUES[v] : undefined);
export const actionDef = (a: string) => (Object.hasOwn(ACTIONS, a) ? { group: ACTIONS[a][0], label: ACTIONS[a][1], important: !!ACTIONS[a][2] } : { group: "etkinlik" as Group, label: a, important: false });
