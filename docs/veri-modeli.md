# Veri modeli

> Diyagramlar ve tablo listesi `prisma/schema.prisma` dosyasından üretilir (`tests/unit/veri-modeli.test.ts`). Şema değişip
> belge yenilenmezse CI hata verir. Yenileme: `npm run docs:uret`.

## Nasıl okunur?

Modelin iki direği var: **`Event`** (etkinlik) ve **`User`** (kişi). Hemen her kayıt bir etkinliğe bağlıdır; bu yüzden aynı
sistem yıllarca kullanılabilir ve yeni etkinlik eskisine dokunmaz. Kişinin etkinlikteki görevi `User` üzerinde değil,
aradaki `EventRoleAssignment` tablosunda durur: aynı kişi 2026'da katılımcı, 2027'de jüri olabilir.

Bölüm diyagramlarında sadelik için `Event` ve `User` bağları çizilmez, altında yazıyla belirtilir.

## Normalizasyon

Tablolar üçüncü normal formdadır: bir bilgi tek yerde durur. Bilerek yapılan üç istisna var:

| Tekrar eden bilgi | Neden? |
|---|---|
| `Payout.hourlyRate`, `approvedMinutes`, `amount` | Onay anındaki tarife ve süre saklanır. Tarife sonra değişse de onaylı hakediş değişmez (KT-16). |
| `Certificate.title`, `body`, `holderName` | Belge, verildiği günkü metniyle kalır. Şablonun değişmesi eski belgeleri değiştirmez. |
| `TeamMember.eventId` | Takımdan da bulunabilirdi; "bir kişi bir etkinlikte tek takımda olur" kuralını veritabanı kısıtıyla korumak için tutulur. |

**JSON alanlar** yalnızca biçimi etkinlikten etkinliğe değişen ve üzerinde sorgu çalışmayan veriler içindir: `Event.settings`
(iş kuralları), `EventTheme.homeLayout`, `Application.extra` (etkinliğe özel form alanları), `TeamGeneration.config/result`
(takım ön izlemesi) ve `AuditLog.before/after`. Ayarlar okunurken ve yazılırken Zod şemasından geçer (`src/modules/events/settings.ts`).

## Kuralları veritabanı da korur

Uygulamadaki bir hata ya da aynı anda gelen iki istek kuralı bozamasın diye önemli kurallar tablo düzeyindedir.

| Kural | Nasıl korunuyor? |
|---|---|
| Aynı etkinliğe ikinci başvuru olmaz | `Application (eventId, studentNo)` ve `(eventId, email)` benzersiz |
| Bir eğitimde kişi başı tek yoklama | `Attendance (trainingId, userId)` benzersiz |
| Bir etkinlikte tek takım | `TeamMember (eventId, userId)` benzersiz |
| Hesap başına tek oy | `PublicVote (eventId, userId)` benzersiz |
| Jüri başına oyuna tek değerlendirme | `JuryEvaluation (gameId, juryId)` benzersiz |
| Aynı sürüm numarası iki kez verilmez | `GameSubmission (gameId, version)` benzersiz |
| Aynı belge iki kez düzenlenmez, iptalden sonra yenisi verilebilir | `Certificate.activeKey` benzersiz; iptalde boşalır |
| Aynı bildirim iki kez gitmez | `Notification (userId, dedupeKey)` benzersiz |
| Tutar, adet ve kapasite negatif olamaz | `CHECK` kısıtları (`BudgetItem`, `BudgetCategory`, `Equipment`, `Workspace`, `EquipmentAllocation`) |
| Ekipman ya takıma ya çalışma alanına verilir | `CHECK (num_nonnulls("teamId", "workspaceId") = 1)` |
| **Arşivlenen etkinlik değişmez** | `archive_guard` tetikleyicileri: etkinlik, tema, takım, oyun, ödül, eğitim, sponsor ve SSS kayıtlarında ekleme, güncelleme ve silme reddedilir |
| **Denetim kaydı değişmez ve silinmez** | `audit_log_guard` tetikleyicisi. Tek istisna saklama süresi dolan kişisel alanların boşaltılmasıdır |

## Aynı anda gelen istekler

| Durum | Yöntem | Kod |
|---|---|---|
| Son kontenjana iki kabul | Etkinlik satırı `SELECT … FOR UPDATE` ile kilitlenir, sayım kilit altında yapılır | `applications/selection.ts` |
| Süre onayı ile hakediş onayı | Eğitim satırı kilitlenir; ayrıca güncelleme "durum hâlâ beklemede ise" koşuluyla yapılır | `camp/payouts.ts` |
| Tek kullanımlık bağlantı | "Kullanılmamışsa kullanıldı yap" tek SQL cümlesidir; ikinci istek 0 satır günceller ve reddedilir | `auth/tokens.ts` |
| Takım ön izlemesini iki kişinin uygulaması | Ön izleme durumunu ilk değiştiren kazanır, takımlar aynı işlem içinde kurulur | `jam/teams.ts` |
| Aynı e-postayı iki işlemin göndermesi | Mesaj "gönderiliyor" durumuna koşullu geçirilir | `notify/email.ts` |
| Çift oy, çift yoklama, çift başvuru | Benzersizlik kısıtına güvenilir; hata yakalanıp anlaşılır mesaja çevrilir | `votes.ts`, `attendance.ts`, `public.ts` |
| Ekipman, çalışma alanı kapasitesi, sponsor tahsilatı | İlgili satır kilitlenir, kalan miktar kilit altında hesaplanır | `organization/` |
| Hız sınırı sayacı | Tek `INSERT … ON CONFLICT DO UPDATE` | `lib/rate-limit.ts` |

## Silme davranışı

- **Etkinlik silinirse** ona ait kayıtlar da silinir (`Cascade`). Arşivlenen etkinlik ekrandan silinemez.
- **Kişi silinmez, anonimleştirilir.** Silme talebinde ad ve iletişim bilgileri kalkar, satır kalır; takım, puan ve ödeme kayıtları bozulmaz (`src/modules/privacy/retention.ts`).
- **Yan bilgi silinirse kayıt kalır** (`SetNull`): görevin sorumlusu, medyanın albümü, belgenin şablonu.

## Değişiklik nasıl yapılır?

1. `prisma/schema.prisma` düzenlenir.
2. `npm run db:migrate -- --name kisa_aciklama` SQL dosyasını üretir. Dosya okunur; veri taşıma gerekiyorsa elle eklenir.
3. `npm run docs:uret` bu belgeyi yeniler.

Üretimde migrasyonlar dağıtım sırasında `prisma migrate deploy` ile uygulanır. Uygulanmış migrasyon dosyası değiştirilmez.

## Genel görünüm

Ana tablolar ve aralarındaki bağlar. `||` zorunlu tek, `|o` isteğe bağlı tek, `o{` sıfır ya da çok demektir; çizginin üzerinde yabancı anahtar yazar.

```mermaid
erDiagram
  Event ||--o{ EventRoleAssignment : eventId
  User ||--o{ EventRoleAssignment : userId
  Event ||--o{ Application : eventId
  User |o--o{ Application : userId
  Event ||--o{ ParticipationInvite : eventId
  Application ||--o| ParticipationInvite : applicationId
  User ||--o{ ParticipationInvite : userId
  Event ||--o{ Training : eventId
  Event ||--o{ Payout : eventId
  Training ||--o{ Payout : trainingId
  User ||--o{ Payout : userId
  Training ||--o{ Attendance : trainingId
  User ||--o{ Attendance : userId
  Event ||--o{ Team : eventId
  Event ||--o{ TeamMember : eventId
  Team ||--o{ TeamMember : teamId
  User ||--o{ TeamMember : userId
  Event ||--o{ Game : eventId
  Team ||--o| Game : teamId
  GameSubmission |o--o| Game : finalSubmissionId
  Game ||--o{ GameSubmission : gameId
  User ||--o{ GameSubmission : submittedById
  Game ||--o{ JuryEvaluation : gameId
  User ||--o{ JuryEvaluation : juryId
  Game ||--o{ Award : gameId
  Event ||--o{ PublicVote : eventId
  Game ||--o{ PublicVote : gameId
  User ||--o{ PublicVote : userId
  Event ||--o{ Certificate : eventId
  User ||--o{ Certificate : userId
```

## Bölüm bölüm tablolar

Toplam 67 tablo, 36 sabit değer listesi (enum), 124 yabancı anahtar. `createdAt` ve `updatedAt` alanları çizilmedi.

### Kullanıcı ve kimlik

```mermaid
erDiagram
  User ||--o{ Session : userId
  User |o--o{ AuthToken : userId
  Application |o--o{ AuthToken : applicationId
  User |o--o{ AuditLog : actorId
  User {
    text id PK
    text email UK
    text passwordHash
    text firstName
    text lastName
    text phone
    text studentNo UK
    text githubUsername
    text bio
    text avatarFileId
    SystemRole systemRole
    bool isActive
    bool mustChangePassword
    tarih emailVerifiedAt
    tarih lastLoginAt
  }
  Session {
    text id PK
    text userId FK
    tarih expiresAt
    tarih lastSeenAt
    tarih revokedAt
    text ip
    text userAgent
  }
  AuthToken {
    text id PK
    text tokenHash UK
    TokenPurpose purpose
    text userId FK
    text applicationId FK
    tarih expiresAt
    tarih usedAt
  }
  RateLimitBucket {
    text key PK
    int count
    tarih resetAt
  }
  AuditLog {
    text id PK
    text actorId FK
    text eventId
    text action
    text entityType
    text entityId
    json before
    json after
    text reason
    text ip
  }
```

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `User` | Kişi hesabı. Etkinlikteki görevi burada değil EventRoleAssignment tablosunda durur. | `email`<br>`studentNo` | `lastName, firstName` |
| `Session` | Açık oturumlar. Çerezdeki değerin yalnızca özeti saklanır; iptal edilen oturum hemen düşer. | – | `userId` |
| `AuthToken` | Tek kullanımlık, süreli tokenlar. Yalnızca özet (hash) saklanır. | `tokenHash` | `userId, purpose`<br>`applicationId, purpose` |
| `RateLimitBucket` | Sabit pencereli hız sınırlama sayaçları (serverless ortamda paylaşılan durum). | – | – |
| `AuditLog` | Silinemez ve değiştirilemez (audit_log_guard tetikleyicisi); kişisel alanlar yalnızca boşaltılabilir. | – | `createdAt`<br>`eventId, createdAt`<br>`entityType, entityId`<br>`actorId, createdAt` |

### Etkinlik ve tema

```mermaid
erDiagram
  EventTheme |o--o| Event : activeThemeId
  Event ||--o{ EventRoleAssignment : eventId
  Event ||--o{ EventTheme : eventId
  Event ||--o{ Faq : eventId
  Event ||--o{ Sponsor : eventId
  Event {
    text id PK
    text slug UK
    text name
    int year
    text description
    text location
    text contactEmail
    text contactPhone
    text rules
    EventStatus status
    EventPhase phase
    tarih applicationStart
    tarih applicationEnd
    tarih trainingStart
    tarih trainingEnd
    tarih jamStart
    tarih jamEnd
    tarih resultsAt
    int quotaProgrammer
    int quotaDesigner
    json settings
    text activeThemeId FK,UK
    text copiedFromId
    tarih archivedAt
  }
  EventRoleAssignment {
    text id PK
    text eventId FK
    text userId FK
    EventRole role
    tarih revokedAt
  }
  EventTheme {
    text id PK
    text eventId FK
    int version
    text logoUrl
    text coverUrl
    text backgroundUrl
    text primaryColor
    text accentColor
    text backgroundColor
    text textColor
    text headingFont
    text bodyFont
    json homeLayout
    json story
    text createdById
  }
  Faq {
    text id PK
    text eventId FK
    text question
    text answer
    int order
  }
  Sponsor {
    text id PK
    text eventId FK
    text name
    text logoUrl
    text url
    SponsorCategory category
    para cashAmount
    text inKindDescription
    para inKindValue
    int order
  }
```

**Kişiye bağlı:** `EventRoleAssignment`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `Event` | Etkinlik: tarihler, aşama, kontenjan ve iş kuralı ayarları. | `slug`<br>`activeThemeId` | `year`<br>`status` |
| `EventRoleAssignment` | Kişinin bir etkinlikteki rolü. Geri alınan rol silinmez, revokedAt dolar. | `eventId, userId, role` | `userId` |
| `EventTheme` | Görsel tema sürümleri değiştirilemez; düzenleme yeni sürüm üretir. Arşiv kendi sürümünü korur. | `eventId, version` | – |
| `Faq` | Etkinlik sayfasındaki sık sorulan sorular. | – | – |
| `Sponsor` | Sponsorlar; nakdi ve ayni destek. | – | `eventId` |

### Başvuru ve seçim

```mermaid
erDiagram
  Faculty ||--o{ Department : facultyId
  Faculty ||--o{ Application : facultyId
  Department ||--o{ Application : departmentId
  FileObject |o--o| Application : transcriptFileId
  Application ||--o{ ApplicationReview : applicationId
  ApplicationReview ||--o{ ApplicationReviewScore : reviewId
  Criterion ||--o{ ApplicationReviewScore : criterionId
  Application ||--o| ParticipationInvite : applicationId
  Faculty {
    text id PK
    text name UK
    bool isActive
  }
  Department {
    text id PK
    text facultyId FK
    text name
    bool isActive
  }
  ApplicationFormField {
    text id PK
    text eventId FK
    text key
    text label
    FieldType type
    bool required
    json options
    text helpText
    int order
    bool isActive
    bool isCore
  }
  Application {
    text id PK
    text eventId FK
    text email
    tarih emailVerifiedAt
    text firstName
    text lastName
    text studentNo
    text phone
    text facultyId FK
    text departmentId FK
    int classYear
    sayi gpa
    Category category
    text transcriptFileId FK,UK
    text githubUsername
    text portfolioUrl
    text experience
    text technologies
    text motivation
    json extra
    ApplicationStatus status
    SelectionList selectionList
    int rank
    sayi finalScore
    bool previouslyRejected
    tarih studentVerifiedAt
    text studentVerifiedBy
    text manualReason
    text decidedById
    tarih decidedAt
    text userId FK
    tarih submittedAt
    tarih anonymizedAt
  }
  Criterion {
    text id PK
    text eventId FK
    CriterionScope scope
    text name
    text description
    sayi weight
    int minScore
    int maxScore
    int order
    bool isActive
  }
  ApplicationReview {
    text id PK
    text applicationId FK
    text reviewerId FK
    text privateNote
    ReviewStatus status
    sayi total
    tarih submittedAt
  }
  ApplicationReviewScore {
    text id PK
    text reviewId FK
    text criterionId FK
    int score
  }
  GithubProfileCache {
    text username PK
    json data
    text etag
    tarih fetchedAt
    text status
  }
  ParticipationInvite {
    text id PK
    text eventId FK
    text applicationId FK,UK
    text userId FK
    InviteStatus status
    tarih deadline
    bool fromReserve
    tarih respondedAt
  }
```

**Etkinliğe bağlı:** `ApplicationFormField`, `Application`, `Criterion`, `ParticipationInvite`  
**Kişiye bağlı:** `Application`, `ApplicationReview`, `ParticipationInvite`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `Faculty` | Başvuru formundaki fakülte listesi. | `name` | – |
| `Department` | Fakültelerin bölümleri. | `facultyId, name` | – |
| `ApplicationFormField` | Etkinliğe özel ek başvuru alanları ve isteğe bağlı çekirdek alanların zorunluluk ayarı. | `eventId, key` | – |
| `Application` | Başvuru. Hesap gerektirmez; kabulde kişi hesabına bağlanır. | `transcriptFileId`<br>`eventId, studentNo`<br>`eventId, email` | `eventId, status`<br>`eventId, category, finalScore`<br>`studentNo` |
| `Criterion` | Dinamik değerlendirme kriterleri (başvuru ve jüri). | – | `eventId, scope` |
| `ApplicationReview` | Bir organizatörün bir başvuruya verdiği bağımsız değerlendirme ve özel notu. | `applicationId, reviewerId` | – |
| `ApplicationReviewScore` | Değerlendirmenin kriter kriter puanı. | `reviewId, criterionId` | – |
| `GithubProfileCache` | GitHub API yanıt önbelleği – servis kesintisinde son veri gösterilir. | – | – |
| `ParticipationInvite` | Kabul edilen adayın katılım onayı ve son tarihi. | `applicationId` | `eventId, status` |

### Mesajlaşma

```mermaid
erDiagram
  MessageTemplate {
    text id PK
    text eventId FK
    MessageChannel channel
    text key
    text subject
    text body
  }
  EmailMessage {
    text id PK
    text eventId FK
    text to
    text subject
    text html
    text text
    text templateKey
    EmailStatus status
    int attempts
    text lastError
    tarih nextAttemptAt
    tarih sentAt
    text relatedType
    text relatedId
  }
```

**Etkinliğe bağlı:** `MessageTemplate`, `EmailMessage`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `MessageTemplate` | Panelden düzenlenebilen şablonlar. eventId null ise varsayılan şablondur. | `eventId, channel, key` | – |
| `EmailMessage` | Giden e-posta kuyruğu: başarısız gönderimler üstel geri çekilmeyle yeniden denenir. | – | `status, nextAttemptAt`<br>`relatedType, relatedId` |

### Eğitim, ücret, yoklama

```mermaid
erDiagram
  Training ||--o{ TrainingStaff : trainingId
  Training ||--o{ TrainingMaterial : trainingId
  FileObject |o--o| TrainingMaterial : fileId
  Training ||--o{ TrainingQuestion : trainingId
  Training ||--o{ TrainingFeedback : trainingId
  Training |o--o{ RateCard : trainingId
  Training ||--o{ Payout : trainingId
  Payout ||--o{ PayoutAdjustment : payoutId
  Training ||--o{ Attendance : trainingId
  Attendance ||--o{ AttendanceChange : attendanceId
  Training {
    text id PK
    text eventId FK
    text title
    text description
    text location
    tarih startsAt
    tarih endsAt
    int plannedMinutes
    int actualMinutes
    tarih durationApprovedAt
    text durationApprovedBy
    TrainingStatus status
  }
  TrainingStaff {
    text id PK
    text trainingId FK
    text userId FK
    StaffRole role
  }
  TrainingMaterial {
    text id PK
    text trainingId FK
    text uploaderId FK
    MaterialType type
    text title
    text body
    text url
    text fileId FK,UK
  }
  TrainingQuestion {
    text id PK
    text trainingId FK
    text authorId FK
    text body
    text answer
    text answeredById FK
    tarih answeredAt
  }
  TrainingFeedback {
    text id PK
    text trainingId FK
    text userId FK
    int rating
    text comment
  }
  RateCard {
    text id PK
    text eventId FK
    StaffRole role
    text userId FK
    text trainingId FK
    para hourlyRate
    bool isActive
  }
  Payout {
    text id PK
    text eventId FK
    text trainingId FK
    text userId FK
    StaffRole role
    int approvedMinutes
    para hourlyRate
    para amount
    PayoutStatus status
    tarih approvedAt
    text approvedById
    tarih paidAt
    text paymentNote
  }
  PayoutAdjustment {
    text id PK
    text payoutId FK
    int oldMinutes
    int newMinutes
    para oldAmount
    para newAmount
    text reason
    text actorId
  }
  Attendance {
    text id PK
    text trainingId FK
    text userId FK
    AttendanceStatus status
    AttendanceMethod method
    tarih checkedInAt
    text note
  }
  AttendanceChange {
    text id PK
    text attendanceId FK
    AttendanceStatus oldStatus
    AttendanceStatus newStatus
    text actorId FK
    text reason
  }
```

**Etkinliğe bağlı:** `Training`, `RateCard`, `Payout`  
**Kişiye bağlı:** `TrainingStaff`, `TrainingMaterial`, `TrainingQuestion`, `TrainingFeedback`, `RateCard`, `Payout`, `Attendance`, `AttendanceChange`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `Training` | Eğitim oturumu; planlanan ve onaylanan süre. | – | `eventId, startsAt` |
| `TrainingStaff` | Eğitime atanan eğitmen ve yardımcı eğitmenler. | `trainingId, userId` | `userId` |
| `TrainingMaterial` | Eğitim notu, sunum, kod, video ya da bağlantı. | `fileId` | – |
| `TrainingQuestion` | Katılımcı soruları ve yanıtları. | – | – |
| `TrainingFeedback` | Katılımcının eğitime verdiği puan ve yorum. | `trainingId, userId` | – |
| `RateCard` | Ücret tarifesi. Öncelik: kişi+eğitim > kişi > eğitim > rol varsayılanı. | – | `eventId, role` |
| `Payout` | Hakediş: onay anındaki süre ve ücret anlık görüntü olarak saklanır; tarife değişse de korunur. | `trainingId, userId` | `eventId, status` |
| `PayoutAdjustment` | Hakediş düzeltmeleri: eski ve yeni süre, tutar, gerekçe. | – | – |
| `Attendance` | Kişinin bir eğitimdeki yoklama durumu. | `trainingId, userId` | `userId` |
| `AttendanceChange` | Yoklama değişiklik geçmişi. | – | – |

### Yaratıcı girdi ve takımlar

```mermaid
erDiagram
  Workspace |o--o{ Team : workspaceId
  Team ||--o{ TeamMember : teamId
  Team ||--o{ TeamChange : teamId
  CreativeInput {
    text id PK
    text eventId FK
    text userId FK
    CreativeKind kind
    int slot
    text value
  }
  Workspace {
    text id PK
    text eventId FK
    text name
    int capacity
  }
  Team {
    text id PK
    text eventId FK
    text name
    text slug
    text logoUrl
    text description
    json palette
    text workspaceId FK
  }
  TeamMember {
    text id PK
    text eventId FK
    text teamId FK
    text userId FK
    Category category
    tarih joinedAt
  }
  TeamGeneration {
    text id PK
    text eventId FK
    text seed
    json config
    json result
    TeamGenerationStatus status
    text createdById
    tarih appliedAt
  }
  TeamChange {
    text id PK
    text teamId FK
    text userId FK
    text action
    text reason
    text actorId
  }
```

**Etkinliğe bağlı:** `CreativeInput`, `Workspace`, `Team`, `TeamMember`, `TeamGeneration`  
**Kişiye bağlı:** `CreativeInput`, `TeamMember`, `TeamChange`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `CreativeInput` | Katılımcının kavram, renk ve cümle girdileri. | `eventId, userId, kind, slot` | – |
| `Workspace` | Takımların yerleştirildiği salon ya da laboratuvar. | `eventId, name` | – |
| `Team` | Takım; adı, logosu ve çalışma alanı. | `eventId, slug` | – |
| `TeamMember` | Yalnızca aktif üyelik satırları tutulur; geçmiş TeamChange tablosundadır. | `eventId, userId` | `teamId` |
| `TeamGeneration` | Otomatik takım dağıtımının ön izlemeleri ve geçmişi. Aynı tohum aynı sonucu verir. | – | – |
| `TeamChange` | Takım değişiklik geçmişi ve gerekçeleri. | – | – |

### Game Jam

```mermaid
erDiagram
  Team ||--o{ TeamTask : teamId
  Team ||--o{ DevlogPost : teamId
  Team ||--o{ SupportRequest : teamId
  Team ||--o| Game : teamId
  FileObject |o--o| Game : coverFileId
  GameSubmission |o--o| Game : finalSubmissionId
  Game ||--o{ GameSubmission : gameId
  FileObject |o--o| GameSubmission : buildFileId
  Game ||--o{ GameScreenshot : gameId
  FileObject ||--o| GameScreenshot : fileId
  Game ||--o{ GameCredit : gameId
  Game ||--o{ JuryEvaluation : gameId
  JuryEvaluation ||--o{ JuryScore : evaluationId
  Criterion ||--o{ JuryScore : criterionId
  Criterion |o--o{ AwardCategory : criterionId
  AwardCategory ||--o{ Award : categoryId
  Game ||--o{ Award : gameId
  Game ||--o{ PublicVote : gameId
  JamTheme {
    text id PK
    text eventId FK,UK
    text title
    text description
    tarih revealAt
  }
  TeamTask {
    text id PK
    text teamId FK
    text title
    text description
    text assigneeId FK
    TaskStatus status
    int order
  }
  DevlogPost {
    text id PK
    text teamId FK
    text authorId FK
    text title
    text body
  }
  SupportRequest {
    text id PK
    text eventId FK
    text teamId FK
    text requesterId FK
    text assigneeId FK
    text title
    text body
    text response
    SupportStatus status
    tarih resolvedAt
  }
  Game {
    text id PK
    text eventId FK
    text teamId FK,UK
    text slug UK
    text title
    text description
    text genre
    text engine
    text technologies
    text coverFileId FK,UK
    text trailerUrl
    text repoUrl
    text downloadUrl
    text instructions
    text finalSubmissionId FK,UK
    tarih finalizedAt
    bool isPublished
    tarih publishedAt
    text publishedById
  }
  GameSubmission {
    text id PK
    text gameId FK
    int version
    text notes
    text buildFileId FK,UK
    bool isHtml5
    text html5Prefix
    text submittedById FK
  }
  GameScreenshot {
    text id PK
    text gameId FK
    text fileId FK,UK
    int order
  }
  GameCredit {
    text id PK
    text gameId FK
    text userId FK
    text roleText
  }
  JuryEvaluation {
    text id PK
    text gameId FK
    text juryId FK
    ReviewStatus status
    text feedback
    sayi total
    tarih submittedAt
  }
  JuryScore {
    text id PK
    text evaluationId FK
    text criterionId FK
    int score
  }
  AwardCategory {
    text id PK
    text eventId FK
    text name
    text description
    AwardSource source
    text criterionId FK
    int places
    int order
  }
  Award {
    text id PK
    text categoryId FK
    text gameId FK
    int place
    sayi score
  }
  PublicVote {
    text id PK
    text eventId FK
    text gameId FK
    text userId FK
    text ipHash
  }
```

**Etkinliğe bağlı:** `JamTheme`, `SupportRequest`, `Game`, `AwardCategory`, `PublicVote`  
**Kişiye bağlı:** `TeamTask`, `DevlogPost`, `SupportRequest`, `GameSubmission`, `GameCredit`, `JuryEvaluation`, `PublicVote`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `JamTheme` | Yarışma teması. revealAt'ten önce hiçbir API yanıtına girmez. | `eventId` | – |
| `TeamTask` | Takımın kendi görev listesi. | – | – |
| `DevlogPost` | Takımın geliştirme günlüğü. | – | – |
| `SupportRequest` | Takımın eğitmenlerden destek talebi. | – | `eventId, status` |
| `Game` | Takımın oyunu ve kalıcı sayfası. | `teamId`<br>`slug`<br>`coverFileId`<br>`finalSubmissionId` | `eventId, isPublished` |
| `GameSubmission` | Sürümlü teslimler – her yükleme yeni sürüm, eskiler silinmez. | `buildFileId`<br>`gameId, version` | – |
| `GameScreenshot` | Oyunun ekran görüntüleri. | `fileId` | – |
| `GameCredit` | Oyunda kimin ne yaptığı. | `gameId, userId` | – |
| `JuryEvaluation` | Bir jüri üyesinin bir oyuna verdiği değerlendirme. Onaylanınca kilitlenir. | `gameId, juryId` | – |
| `JuryScore` | Jüri değerlendirmesinin kriter kriter puanı. | `evaluationId, criterionId` | – |
| `AwardCategory` | Ödül kategorisi; kaynağı jüri, halk oyu ya da elle seçim. | – | `eventId` |
| `Award` | Kategoride derece alan oyunlar. | `categoryId, place`<br>`categoryId, gameId` | – |
| `PublicVote` | Halkın favorisi: giriş yapmış kullanıcı başına etkinlikte tek oy (DB kısıtı). | `eventId, userId` | `gameId` |

### Duyuru ve bildirim

```mermaid
erDiagram
  Announcement {
    text id PK
    text eventId FK
    text title
    text body
    EventRole[] audience
    bool isPublic
    tarih publishAt
    bool sendEmail
    bool postToTeams
    bool pinned
    tarih dispatchedAt
    json dispatchInfo
    text createdById
  }
  Notification {
    text id PK
    text userId FK
    text type
    text title
    text body
    text link
    text dedupeKey
    tarih readAt
  }
```

**Etkinliğe bağlı:** `Announcement`  
**Kişiye bağlı:** `Notification`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `Announcement` | Rol bazlı, planlanabilen duyurular. | – | `eventId, publishAt`<br>`dispatchedAt, publishAt` |
| `Notification` | Uygulama içi bildirimler. | `userId, dedupeKey` | `userId, readAt` |

### Medya

```mermaid
erDiagram
  MediaAlbum |o--o{ MediaItem : albumId
  FileObject |o--o| MediaItem : fileId
  MediaItem ||--o{ MediaLike : mediaId
  MediaItem ||--o{ MediaComment : mediaId
  MediaItem ||--o{ MediaTag : mediaId
  Team |o--o{ MediaTag : teamId
  MediaItem ||--o{ MediaReport : mediaId
  MediaComment |o--o{ MediaReport : commentId
  MediaAlbum {
    text id PK
    text eventId FK
    text title
  }
  MediaItem {
    text id PK
    text eventId FK
    text albumId FK
    text uploaderId FK
    text fileId FK,UK
    text videoUrl
    text caption
    Visibility visibility
    ModerationStatus status
  }
  MediaLike {
    text id PK
    text mediaId FK
    text userId FK
  }
  MediaComment {
    text id PK
    text mediaId FK
    text userId FK
    text body
    ModerationStatus status
  }
  MediaTag {
    text id PK
    text mediaId FK
    text userId FK
    text teamId FK
  }
  MediaReport {
    text id PK
    text mediaId FK
    text commentId FK
    text targetKey
    text reporterId FK
    text reason
    ReportStatus status
  }
```

**Etkinliğe bağlı:** `MediaAlbum`, `MediaItem`  
**Kişiye bağlı:** `MediaItem`, `MediaLike`, `MediaComment`, `MediaTag`, `MediaReport`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `MediaAlbum` | Fotoğraf albümleri. | – | – |
| `MediaItem` | Paylaşılan fotoğraf ve videolar. | `fileId` | `eventId, status, createdAt`<br>`albumId` |
| `MediaLike` | Beğeniler. | `mediaId, userId` | – |
| `MediaComment` | Yorumlar. | – | `mediaId, createdAt` |
| `MediaTag` | Paylaşımda etiketlenen kişi ya da takım. | `mediaId, userId`<br>`mediaId, teamId` | – |
| `MediaReport` | Uygunsuz içerik bildirimleri. | `targetKey, reporterId` | `status, createdAt` |

### Sertifika

```mermaid
erDiagram
  CertificateTemplate |o--o{ Certificate : templateId
  CertificateTemplate {
    text id PK
    text eventId FK
    CertificateKind kind
    text title
    text body
    text signatory
    text accent
  }
  Certificate {
    text id PK
    text number UK
    text eventId FK
    text userId FK
    CertificateKind kind
    text templateId FK
    text title
    text body
    text holderName
    text signatory
    text accent
    text awardKey
    text activeKey UK
    tarih issuedAt
    tarih revokedAt
    text revokedById
    text revokeReason
  }
```

**Etkinliğe bağlı:** `CertificateTemplate`, `Certificate`  
**Kişiye bağlı:** `Certificate`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `CertificateTemplate` | Etkinliğin belge şablonları. | `eventId, kind` | – |
| `Certificate` | Düzenlenmiş belge; numarasıyla herkes doğrulayabilir. | `number`<br>`activeKey` | `eventId, kind`<br>`userId` |

### Bütçe, kaynak, organizasyon

```mermaid
erDiagram
  BudgetCategory ||--o{ BudgetItem : categoryId
  Sponsor |o--o{ BudgetItem : sponsorId
  Equipment ||--o{ EquipmentAllocation : equipmentId
  Team |o--o{ EquipmentAllocation : teamId
  Workspace |o--o{ EquipmentAllocation : workspaceId
  BudgetCategory {
    text id PK
    text eventId FK
    BudgetType type
    text name
    para planned
    BudgetSource source
    int order
  }
  BudgetItem {
    text id PK
    text eventId FK
    BudgetType type
    text categoryId FK
    text description
    text documentNo
    para amount
    tarih date
    text sponsorId FK
  }
  Equipment {
    text id PK
    text eventId FK
    text name
    EquipmentKind kind
    text serialNo
    int quantity
    text notes
  }
  EquipmentAllocation {
    text id PK
    text equipmentId FK
    text teamId FK
    text workspaceId FK
    int quantity
    tarih allocatedAt
    tarih returnedAt
  }
  MealPlan {
    text id PK
    text eventId FK
    tarih date
    text mealType
    text description
    text location
    int headcount
    para cost
    bool isConfirmed
  }
  OrganizerTask {
    text id PK
    text eventId FK
    text title
    text description
    text assigneeId FK
    TaskStatus status
    tarih dueAt
    tarih completedAt
  }
```

**Etkinliğe bağlı:** `BudgetCategory`, `BudgetItem`, `Equipment`, `MealPlan`, `OrganizerTask`  
**Kişiye bağlı:** `OrganizerTask`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `BudgetCategory` | Bütçe kategorisi ve planlanan tutarı. | `eventId, type, name`<br>`eventId, source` | – |
| `BudgetItem` | Gelir ve gider kayıtları. | – | `eventId, date`<br>`categoryId`<br>`sponsorId` |
| `Equipment` | Ekipman envanteri. | `eventId, serialNo` | – |
| `EquipmentAllocation` | Ekipmanın takıma ya da çalışma alanına tahsisi. | – | `equipmentId, returnedAt`<br>`teamId`<br>`workspaceId` |
| `MealPlan` | Yemek ve ikram planı. | – | `eventId, date` |
| `OrganizerTask` | Organizatörler arasındaki görev dağılımı. | – | `eventId, status` |

### Dosyalar

```mermaid
erDiagram
  FileObject {
    text id PK
    text key UK
    FileVisibility visibility
    FilePurpose purpose
    FileStatus status
    text originalName
    text mimeType
    int size
    text sha256
    int width
    int height
    text ownerId FK
    text eventId
    text uploadNonce
    text rejectReason
  }
```

**Kişiye bağlı:** `FileObject`

| Tablo | Açıklama | Benzersiz | Dizin |
|---|---|---|---|
| `FileObject` | Yüklenen her dosyanın kaydı. Dosyanın kendisi depodadır; tür, içerik denetiminden sonra READY olur. | `key` | `ownerId, status` |
