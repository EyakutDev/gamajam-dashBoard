import { randomUUID } from "node:crypto";
import { Prisma, type Category, type EventPhase, type EventRole } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { eventSettingsSchema } from "@/modules/events/settings";
import { seedDefaults } from "@/modules/events/defaults";
import { readStory } from "@/modules/story/content";
import { optimizePhoto } from "@/modules/files/images";
import { GAME_ASSET_TYPES } from "@/modules/files/policy";
import * as storage from "@/modules/files/storage";
import { fromCents, payoutAmountCents, resolveRate } from "@/modules/camp/logic";
import { planTeams, rankGames, rng, slugify, TEAM_NAMES, weightedTotal } from "@/modules/jam/logic";
import { autoIssue } from "@/modules/certificates/service";
import { renderMessage } from "@/modules/notify/templates";
import { formatDate } from "@/lib/utils";
import * as I from "./icerik";
import { kapak, kare, transkript, type Sahne } from "./gorseller";
import { oyunDerle } from "./oyunlar";

const GUN = 864e5, simdi = new Date(), r = rng("ornek-veri-1");
const sec = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
const arasi = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const dec = (v: number | string) => new Prisma.Decimal(v);
/** Bugünden `gun` gün sonrası, İstanbul saatiyle. */
const an = (gun: number, saat = "12:00") => new Date(`${new Date(simdi.getTime() + 180 * 60e3 + gun * GUN).toISOString().slice(0, 10)}T${saat}:00+03:00`);
const zaman = (a: Date, b: Date) => new Date(a.getTime() + r() * (b.getTime() - a.getTime()));
const kucuk = (a: Date, b: Date) => (a < b ? a : b);

/* ── Kişiler ── */
type Kisi = { email: string; studentNo: string; firstName: string; lastName: string; phone: string; facultyId: string; departmentId: string; bolum: string; classYear: number; gpa: string; category: Category; github?: string; userId?: string };
export const ROLLER = {
  yonetici: ["Sistem", "Yöneticisi", true], organizator: ["Filiz", "Arıkan", true], organizator2: ["Haluk", "Semiz", false],
  egitmen: ["Rüya", "Tekin", true], egitmen2: ["Volkan", "Sarp", false], asistan: ["Ceyda", "Orman", true],
  juri: ["Nejat", "Özün", true], juri2: ["Leyla", "Durak", false], juri3: ["Sinan", "Peker", false],
  katilimci: ["Deniz", "Aydın", true], katilimci2: ["Ada", "Korkmaz", true], ziyaretci: ["Umay", "Doğan", true],
} as const;
export type Rol = keyof typeof ROLLER;
const u = {} as Record<Rol, string>;

let bolumler: { id: string; facultyId: string; name: string }[] = [];
const isimler = (() => { const hepsi = I.ADLAR.flatMap((a) => I.SOYADLAR.map((s) => [a, s] as const)); for (let i = hepsi.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [hepsi[i], hepsi[j]] = [hepsi[j], hepsi[i]]; } return hepsi; })();
let sayac = 100;
function yeniKisi(category: Category, ozel: Partial<Kisi> = {}): Kisi {
  const no = `999${String(++sayac).padStart(6, "0")}`, [firstName, lastName] = isimler[sayac];
  const uygun = bolumler.filter((b) => (category === "DESIGNER" ? /Grafik|Resim|Mimarlık|Yönetim/ : /Bilgisayar|Elektrik|Endüstri|Matematik|Yönetim/).test(b.name));
  // Yarısı en kalabalık bölümden gelsin, gerçek dağılıma benzesin
  const b = r() < 0.45 ? uygun.find((x) => /^(Bilgisayar Mühendisliği|Grafik Tasarım)$/.test(x.name))! : sec(uygun);
  return { email: `${no}@ogr.example.com`, studentNo: no, firstName, lastName, phone: `0500 000 ${String(sayac % 100).padStart(2, "0")} ${String(sayac % 97).padStart(2, "0")}`, facultyId: b.facultyId, departmentId: b.id, bolum: b.name, classYear: sec([1, 2, 2, 2, 3, 3, 3, 4]), gpa: (2 + r() * 1.9).toFixed(2), category, ...(r() < 0.08 ? { github: "octocat" } : {}), ...ozel };
}

async function dosya(purpose: "TRANSCRIPT" | "GAME_BUILD" | "GAME_COVER" | "MEDIA", ad: string, icerik: Uint8Array, mimeType: string, ek: { eventId: string; ownerId?: string; createdAt?: Date }) {
  const visibility = purpose === "GAME_COVER" ? ("PUBLIC" as const) : ("PRIVATE" as const), id = randomUUID();
  const key = `${purpose.toLowerCase()}/ornek/${id}/${ad}`;
  await storage.putObject(visibility, key, icerik, mimeType);
  await db.fileObject.create({ data: { id, key, visibility, purpose, status: "READY", originalName: ad, mimeType, size: icerik.byteLength, ...ek } });
  return id;
}

/* ── Etkinlik tanımları ── */
type Asama = "APPLICATION" | "TRAINING" | "JAM" | "JUDGING" | "ARCHIVED";
type Tanim = {
  asama: Asama; ad: string; aciklama: string; konum: string; kasaba: string; renk: { primaryColor: string; accentColor: string; backgroundColor: string; textColor: string };
  kota: [programci: number, tasarimci: number]; takim: number; basvuru: number;
  /** başvuru başı/sonu, eğitim başı/sonu, jam başı/sonu, sonuç: bugüne göre gün */
  gun: [number, number, number, number, number, number, number]; egitimGun: number[];
  tema: [string, string] | null; oyunlar: I.OyunTanim[]; kare: number; demo: boolean;
};
const TANIMLAR: Tanim[] = [
  {
    asama: "ARCHIVED", ad: "BAÜN Oyun Kampı ve Game Jam", kasaba: "Pikselköy", konum: "Mühendislik Fakültesi, Bilgisayar Laboratuvarları", kota: [16, 8], takim: 8, basvuru: 52, demo: true, kare: 9,
    aciklama: "Beş haftalık oyun geliştirme kampı ve ardından 48 saatlik yarışma. Sekiz takım, sekiz oyun; hepsi burada oynanabilir.",
    renk: { primaryColor: "#C4452B", accentColor: "#F2B134", backgroundColor: "#F4EFDC", textColor: "#1B2C25" }, gun: [-228, -207, -200, -164, -158, -156, -150], egitimGun: [-200, -196, -192, -187, -182, -177, -170, -165],
    tema: ["Son Işık", "Bir ışık kaldı. Sönerse ne olur, kim korur, kime yeter?"], oyunlar: I.OYUNLAR.arsiv,
  },
  {
    asama: "TRAINING", ad: "Oyun Geliştirme Kampı", kasaba: "Vokselburnu", konum: "Güzel Sanatlar Fakültesi, Dijital Atölye", kota: [16, 8], takim: 8, basvuru: 47, demo: true, kare: 6,
    aciklama: "Altı haftalık uygulamalı eğitim. Kamp sonunda takımlar kurulacak ve 48 saatlik Game Jam başlayacak.",
    renk: { primaryColor: "#2F5D8A", accentColor: "#F0A35E", backgroundColor: "#EEF2F4", textColor: "#16242F" }, gun: [-58, -34, -22, 19, 25, 27, 33], egitimGun: [-22, -17, -12, -5, 3, 8, 13, 19],
    tema: ["Küçük Dev", "En küçük karakter, en büyük etkiyi yapsın."], oyunlar: [],
  },
  {
    asama: "JAM", ad: "Çevrimiçi Mini Jam", kasaba: "Bitliova", konum: "Çevrimiçi", kota: [10, 5], takim: 5, basvuru: 26, demo: true, kare: 3,
    aciklama: "İki haftaya yayılan, akşamları yapılan küçük jam. Dersleri aksatmadan bir oyun bitirmek isteyenler için.",
    renk: { primaryColor: "#2F6D5B", accentColor: "#E8B04A", backgroundColor: "#F1F4EA", textColor: "#1B2C25" }, gun: [-46, -30, -20, -9, -4, 11, 18], egitimGun: [-20, -14, -9],
    tema: ["Tersine", "Bildiğin bir kuralı tersine çevir ve oyunu onun üstüne kur."], oyunlar: I.OYUNLAR.jam,
  },
  {
    asama: "JUDGING", ad: "Kampüs Game Jam", kasaba: "Renkli Tepe", konum: "Merkez Kütüphane, Zemin Kat", kota: [12, 6], takim: 6, basvuru: 34, demo: false, kare: 6,
    aciklama: "Kütüphanede geçen 48 saat. Oyunlar teslim edildi; jüri değerlendiriyor, halk oylaması açık.",
    renk: { primaryColor: "#8A3F6B", accentColor: "#F2B134", backgroundColor: "#F8F1EC", textColor: "#2C1A26" }, gun: [-62, -46, -38, -12, -6, -4, 20], egitimGun: [-38, -31, -24, -17],
    tema: ["Kayıp Renk", "Bir renk dünyadan silindi. Yokluğu neyi değiştirdi?"], oyunlar: I.OYUNLAR.juri,
  },
  {
    asama: "APPLICATION", ad: "BAÜN Oyun Kampı ve Game Jam", kasaba: "Pikselköy", konum: "Mühendislik Fakültesi, Bilgisayar Laboratuvarları", kota: [16, 8], takim: 8, basvuru: 23, demo: false, kare: 0,
    aciklama: "Yeni dönem başvuruları açık. Altı haftalık kampın ardından 48 saatte bir oyun yapıyoruz; daha önce hiç oyun yapmamış olman sorun değil.",
    renk: { primaryColor: "#B5482A", accentColor: "#5B8C5A", backgroundColor: "#F6F0E2", textColor: "#22281F" }, gun: [-12, 45, 55, 92, 99, 101, 108], egitimGun: [55, 62, 69, 76, 83, 90],
    tema: null, oyunlar: [],
  },
];

/* Önceki etkinlikte reddedilenler yeni başvurularda yeniden görünür (önceki ret önceliği) */
const reddedilen: Kisi[] = [];
const oyVerebilir: string[] = [];
type Denetim = { eventId: string; actorId: string | null; action: string; entityType: string; entityId?: string; before?: object; after?: object; reason?: string; createdAt: Date };

async function etkinlikKur(t: Tanim) {
  const g = t.gun, bitti = t.asama === "ARCHIVED";
  const [bBas, bBit, eBas, eBit, jBas, jBit, sonuc] = [an(g[0], "09:00"), an(g[1], "23:59"), an(g[2], "10:00"), an(g[3], "20:00"), an(g[4], "18:00"), an(g[5], "18:00"), an(g[6], "14:00")];
  const yil = new Date(jBas.getTime() + 180 * 60e3).getUTCFullYear(), ay = new Date(jBas.getTime()).getUTCMonth();
  const mevsim = ["Kış", "Kış", "Bahar", "Bahar", "Bahar", "Yaz", "Yaz", "Yaz", "Güz", "Güz", "Güz", "Kış"][ay];
  const ad = `${t.ad} ${yil} ${mevsim}`, slug = slugify(ad);
  const sira = ["APPLICATION", "TRAINING", "JAM", "JUDGING", "ARCHIVED"].indexOf(t.asama);
  const settings = eventSettingsSchema.parse({
    teams: { teamCount: t.takim, programmersPerTeam: 2, designersPerTeam: 1 }, selection: { reserveCount: 5 },
    creative: { deadline: (sira >= 2 ? an(g[4] - 1, "23:59") : an(g[3], "23:59")).toISOString() },
    voting: { enabled: true, startsAt: jBit.toISOString(), endsAt: an(g[6] - 1, "23:59").toISOString() },
  });
  const phase: EventPhase = bitti ? "COMPLETED" : (t.asama as EventPhase);
  const ev = await db.event.create({
    data: { slug, name: ad, year: yil, description: t.aciklama, location: t.konum, contactEmail: "iletisim@example.com", rules: I.KURALLAR, status: "PUBLISHED", phase, applicationStart: bBas, applicationEnd: bBit, trainingStart: eBas, trainingEnd: eBit, jamStart: jBas, jamEnd: jBit, resultsAt: sonuc, quotaProgrammer: t.kota[0], quotaDesigner: t.kota[1], settings, createdAt: an(g[0] - 20) },
  });
  const eventId = ev.id, denetim: Denetim[] = [];
  const kayit = (d: Omit<Denetim, "eventId">) => denetim.push({ eventId, ...d });
  const tema = await db.eventTheme.create({ data: { eventId, version: 1, ...t.renk, story: { ...readStory({}), town: t.kasaba }, createdById: u.yonetici, createdAt: ev.createdAt } });
  await db.event.update({ where: { id: eventId }, data: { activeThemeId: tema.id } });
  await seedDefaults(db, eventId);
  const kriterler = await db.criterion.findMany({ where: { eventId }, orderBy: { order: "asc" } });
  const basvuruK = kriterler.filter((k) => k.scope === "APPLICATION"), juriK = kriterler.filter((k) => k.scope === "JURY");
  await db.awardCategory.createMany({ data: [{ eventId, name: "En iyi görsel dil", source: "JURY", criterionId: juriK[2].id, places: 1, order: 3 }, { eventId, name: "Jüri özel ödülü", source: "MANUAL", places: 1, order: 4 }] });
  await db.faq.createMany({ data: I.SSS.map(([question, answer], order) => ({ eventId, question, answer, order })) });
  const gorevli: [Rol, EventRole][] = [["organizator", "ORGANIZER"], ["organizator2", "ORGANIZER"], ["egitmen", "INSTRUCTOR"], ["egitmen2", "INSTRUCTOR"], ["asistan", "ASSISTANT"], ["juri", "JURY"], ["juri2", "JURY"], ["juri3", "JURY"]];
  await db.eventRoleAssignment.createMany({ data: gorevli.map(([k, role]) => ({ eventId, userId: u[k], role, createdAt: an(g[0] - 18) })) });
  kayit({ actorId: u.yonetici, action: "event.create", entityType: "Event", entityId: eventId, after: { name: ad }, createdAt: ev.createdAt });
  kayit({ actorId: u.organizator, action: "event.status", entityType: "Event", entityId: eventId, before: { status: "DRAFT" }, after: { status: "PUBLISHED" }, createdAt: an(g[0] - 1, "16:20") });

  /* ── Başvurular ── */
  const tekrar = t.asama === "TRAINING" ? 3 : t.asama === "APPLICATION" ? 4 : 0;
  const kisiler: (Kisi & { onceki?: boolean })[] = reddedilen.splice(0, tekrar).map((k) => ({ ...k, onceki: true }));
  if (t.demo) kisiler.push(...(["katilimci", "katilimci2"] as const).map((k, i) => { const cat = i ? "DESIGNER" as const : "PROGRAMMER" as const, b = bolumler.find((x) => x.name === (i ? "Grafik Tasarım" : "Bilgisayar Mühendisliği"))!; return { email: `${k}@example.com`, studentNo: `99900000${i + 1}`, firstName: ROLLER[k][0], lastName: ROLLER[k][1], phone: "0500 000 00 0" + (i + 1), facultyId: b.facultyId, departmentId: b.id, bolum: b.name, classYear: 3, gpa: "3.40", category: cat, github: i ? undefined : "octocat", userId: u[k] }; }));
  while (kisiler.length < t.basvuru) kisiler.push(yeniKisi(r() < 0.63 ? "PROGRAMMER" : "DESIGNER"));
  // Her kontenjan için yeterli aday olsun
  for (const [cat, n] of [["PROGRAMMER", t.kota[0]], ["DESIGNER", t.kota[1]]] as const) while (kisiler.filter((k) => k.category === cat).length < n + 3 && t.asama !== "APPLICATION") kisiler.push(yeniKisi(cat));

  const aday = kisiler.map((k, i) => {
    const kalite = k.userId ? 9 : 4 + r() * 5;
    const puanla = () => Object.fromEntries(basvuruK.map((c) => [c.id, Math.max(1, Math.min(10, Math.round(kalite + r() * 2.4 - 1.2)))]));
    // Başvuru aşamasında değerlendirme yeni başlamış durumda
    const kacPuan = t.asama !== "APPLICATION" ? 2 : i < 6 ? 2 : i < 11 ? 1 : 0;
    const puanlar = Array.from({ length: kacPuan }, puanla).map((s) => ({ s, total: weightedTotal(basvuruK.map((c) => ({ ...c, weight: Number(c.weight) })), s) }));
    const bonus = ([2, 3].includes(k.classYear) ? 5 : 0) + (k.onceki ? 5 : 0);
    const dogrulanmadi = t.asama === "APPLICATION" && i >= kisiler.length - 3;
    const submittedAt = zaman(dogrulanmadi ? an(-2) : bBas, kucuk(bBit, simdi));
    return { k, id: randomUUID(), puanlar, final: puanlar.length ? Math.round((puanlar.reduce((a, p) => a + p.total, 0) / puanlar.length + bonus) * 1000) / 1000 : null, dogrulanmadi, submittedAt };
  });
  type Aday = (typeof aday)[number] & { status?: string; list?: string; rank?: number; yedekten?: boolean };
  const kararAn = an(g[1] + 3, "15:00"), kabul: Aday[] = [];
  let vazgecen: Aday | null = null;
  if (t.asama !== "APPLICATION")
    for (const [cat, n] of [["PROGRAMMER", t.kota[0]], ["DESIGNER", t.kota[1]]] as const)
      (aday.filter((a) => a.k.category === cat).sort((a, b) => b.final! - a.final!) as Aday[]).forEach((a, i) => {
        a.rank = i + 1;
        const birVazgecti = t.asama === "TRAINING" && cat === "PROGRAMMER";
        if (birVazgecti && i === n - 1) { a.status = "WITHDRAWN"; a.list = "PRINCIPAL"; vazgecen = a; }
        else if (i < n || (birVazgecti && i === n)) { a.status = "ACCEPTED"; a.list = "PRINCIPAL"; a.yedekten = i >= n; kabul.push(a); }
        else { a.status = i < n + 5 ? "WAITLISTED" : "REJECTED"; a.list = i < n + 5 ? "RESERVE" : "NONE"; if (bitti) reddedilen.push(a.k); }
      });

  const davetli: Aday[] = vazgecen ? [...kabul, vazgecen] : kabul;
  for (const a of davetli) a.k.userId ??= randomUUID();
  await db.user.createMany({ skipDuplicates: true, data: davetli.map(({ k }) => ({ id: k.userId!, email: k.email, firstName: k.firstName, lastName: k.lastName, phone: k.phone, studentNo: k.studentNo, githubUsername: k.github, emailVerifiedAt: kararAn, createdAt: kararAn })) });
  const pdf = new Map<string, string>();
  for (let i = 0; i < aday.length; i += 12)
    await Promise.all(aday.slice(i, i + 12).map(async (a) => pdf.set(a.id, await dosya("TRANSCRIPT", "transkript.pdf", await transkript({ ad: `${a.k.firstName} ${a.k.lastName}`, no: a.k.studentNo, bolum: a.k.bolum, not: a.k.gpa }), "application/pdf", { eventId, createdAt: a.submittedAt }))));
  await db.application.createMany({
    data: (aday as Aday[]).map((a, i) => ({
      id: a.id, eventId, email: a.k.email, studentNo: a.k.studentNo, firstName: a.k.firstName, lastName: a.k.lastName, phone: a.k.phone, facultyId: a.k.facultyId, departmentId: a.k.departmentId, classYear: a.k.classYear, gpa: dec(a.k.gpa), category: a.k.category,
      transcriptFileId: pdf.get(a.id), githubUsername: a.k.github, experience: I.DENEYIM[a.k.category][i % 4], technologies: I.TEKNOLOJI[a.k.category][i % 4], motivation: I.NEDEN[i % I.NEDEN.length], portfolioUrl: i % 4 ? null : `https://example.com/portfolyo/${a.k.studentNo}`,
      status: a.dogrulanmadi ? "PENDING_VERIFICATION" as const : ((a.status ?? "SUBMITTED") as "SUBMITTED"), selectionList: (a.list ?? "NONE") as "NONE", rank: a.rank ?? null, finalScore: a.final, previouslyRejected: !!a.k.onceki,
      emailVerifiedAt: a.dogrulanmadi ? null : a.submittedAt, submittedAt: a.dogrulanmadi ? null : a.submittedAt, createdAt: a.submittedAt, userId: davetli.includes(a) ? a.k.userId : null,
      ...(a.status ? { decidedAt: kararAn, decidedById: u.organizator, studentVerifiedAt: a.status === "ACCEPTED" ? kararAn : null, studentVerifiedBy: a.status === "ACCEPTED" ? u.organizator : null } : {}),
    })),
  });
  const deger = aday.flatMap((a) => a.puanlar.map((p, i) => ({ id: randomUUID(), a, p, reviewerId: i ? u.organizator2 : u.organizator })));
  await db.applicationReview.createMany({ data: deger.map((d) => ({ id: d.id, applicationId: d.a.id, reviewerId: d.reviewerId, status: "SUBMITTED" as const, total: d.p.total, submittedAt: kucuk(kararAn, simdi) })) });
  await db.applicationReviewScore.createMany({ data: deger.flatMap((d) => Object.entries(d.p.s).map(([criterionId, score]) => ({ reviewId: d.id, criterionId, score }))) });
  await db.participationInvite.createMany({ data: davetli.map((a) => ({ eventId, applicationId: a.id, userId: a.k.userId!, status: a === vazgecen ? "DECLINED" as const : "CONFIRMED" as const, deadline: new Date(kararAn.getTime() + 3 * GUN), fromReserve: !!a.yedekten, respondedAt: new Date(kararAn.getTime() + (3 + r() * 40) * 36e5), createdAt: kararAn })) });
  await db.eventRoleAssignment.createMany({ data: davetli.map((a) => ({ eventId, userId: a.k.userId!, role: "PARTICIPANT" as const, createdAt: kararAn, revokedAt: a === vazgecen ? new Date(kararAn.getTime() + 30 * 36e5) : null })) });
  for (const [i, a] of davetli.entries()) {
    const m = await renderMessage(eventId, "EMAIL", "application.accepted", { firstName: a.k.firstName, eventName: ad, category: a.k.category === "PROGRAMMER" ? "programcı" : "tasarımcı", deadline: formatDate(new Date(kararAn.getTime() + 3 * GUN), true), link: "(tek kullanımlık bağlantı)" });
    // Eğitim aşamasındaki etkinlikte bir gönderim hatası dursun: kabul kaydı yine de geçerli (KT-04)
    const hata = t.asama === "TRAINING" && i === 4;
    await db.emailMessage.create({ data: { eventId, to: a.k.email, ...m, templateKey: "application.accepted", relatedType: "Application", relatedId: a.id, createdAt: kararAn, attempts: hata ? 6 : 1, ...(hata ? { status: "FAILED", lastError: "Posta sunucusu yanıt vermedi (örnek hata)" } : { status: "SENT", sentAt: kararAn, lastError: "Örnek adres: posta sunucusuna gönderilmedi" }) } });
    kayit({ actorId: u.organizator, action: "application.accept", entityType: "Application", entityId: a.id, after: { fromReserve: !!a.yedekten }, createdAt: kararAn });
  }
  if (kabul.length) kayit({ actorId: u.organizator, action: "selection.finalize", entityType: "Event", entityId: eventId, after: { waitlisted: aday.filter((a: Aday) => a.status === "WAITLISTED").length, rejected: aday.filter((a: Aday) => a.status === "REJECTED").length }, createdAt: new Date(kararAn.getTime() + 36e5) });
  oyVerebilir.push(...kabul.map((a) => a.k.userId!).filter((x) => x !== u.katilimci && x !== u.katilimci2));

  /* ── Eğitim, yoklama, hakediş ── */
  await db.rateCard.createMany({ data: [{ eventId, role: "INSTRUCTOR", hourlyRate: 900 }, { eventId, role: "ASSISTANT", hourlyRate: 450 }, { eventId, role: "INSTRUCTOR", userId: u.egitmen2, hourlyRate: 1100 }] });
  const tarifeler = await db.rateCard.findMany({ where: { eventId } });
  const gecmis = t.egitimGun.filter((d) => an(d, "17:00") < simdi).length;
  for (const [i, gun] of t.egitimGun.entries()) {
    const e = I.EGITIMLER[t.asama === "JAM" ? [0, 1, 7][i] : t.asama === "JUDGING" ? [0, 2, 5, 7][i] : i], startsAt = an(gun, "14:00"), id = randomUUID(), yapildi = i < gecmis;
    // Eğitim aşamasında son yapılan dersin süresi henüz onaylanmamış durur
    const onayli = yapildi && !(t.asama === "TRAINING" && i === gecmis - 1);
    const actual = onayli ? e.dk + [0, 10, 0, -15][i % 4] : null, egitmen = i % 2 ? u.egitmen2 : u.egitmen;
    await db.training.create({ data: { id, eventId, title: e.baslik, description: e.aciklama, location: t.asama === "JAM" ? "Çevrimiçi" : `Lab ${1 + (i % 3)}`, startsAt, endsAt: new Date(startsAt.getTime() + e.dk * 60e3), plannedMinutes: e.dk, status: onayli ? "COMPLETED" : "SCHEDULED", actualMinutes: actual, durationApprovedAt: onayli ? new Date(startsAt.getTime() + GUN) : null, durationApprovedBy: onayli ? u.organizator : null, createdAt: an(g[1]) } });
    const ekip = [{ userId: egitmen, role: "INSTRUCTOR" as const }, ...(i % 2 === 0 ? [{ userId: u.asistan, role: "ASSISTANT" as const }] : [])];
    await db.trainingStaff.createMany({ data: ekip.map((s) => ({ trainingId: id, ...s })) });
    if (yapildi || i < gecmis + 2) await db.trainingMaterial.createMany({ data: e.materyal.map(([type, title, x]) => ({ trainingId: id, uploaderId: egitmen, type, title, ...(type === "LINK" ? { url: x } : { body: x }), createdAt: new Date(startsAt.getTime() - 2 * GUN) })) });
    if (onayli)
      for (const s of ekip) {
        const kart = resolveRate(tarifeler, { userId: s.userId, trainingId: id, role: s.role })!, odendi = bitti || (t.asama === "JUDGING" && i < 2), bekliyor = t.asama === "TRAINING" && i === gecmis - 2;
        const onay = new Date(startsAt.getTime() + 3 * GUN);
        const p = await db.payout.create({ data: { eventId, trainingId: id, ...s, approvedMinutes: actual!, hourlyRate: kart.hourlyRate, amount: dec(fromCents(payoutAmountCents(actual!, kart.hourlyRate))), createdAt: new Date(startsAt.getTime() + GUN), ...(bekliyor ? {} : { status: odendi ? "PAID" : "APPROVED", approvedAt: onay, approvedById: u.organizator }), ...(odendi ? { paidAt: new Date(onay.getTime() + 7 * GUN), paymentNote: "Banka havalesi (örnek)" } : {}) } });
        if (i === 1 && s.role === "INSTRUCTOR" && actual !== e.dk) await db.payoutAdjustment.create({ data: { payoutId: p.id, oldMinutes: e.dk, newMinutes: actual!, oldAmount: dec(fromCents(payoutAmountCents(e.dk, kart.hourlyRate))), newAmount: p.amount, reason: "Soru-cevap bölümü uzadı, süre düzeltildi", actorId: u.organizator, createdAt: new Date(startsAt.getTime() + 2 * GUN) } });
        if (!bekliyor) kayit({ actorId: u.organizator, action: odendi ? "payout.paid" : "payout.approved", entityType: "Payout", entityId: p.id, createdAt: onay });
      }
    if (!yapildi) continue;
    const katilan: string[] = [];
    const yoklama = kabul.flatMap((a, n) => {
      const zayif = n % 11 === 5, x = r(), demo = a.k.userId === u.katilimci;
      if (!demo && x < (zayif ? 0.5 : 0.04)) return [];
      const status = demo ? (i === 1 ? "LATE" as const : "PRESENT" as const) : x > 0.95 ? "EXCUSED" as const : x > 0.87 ? "LATE" as const : "PRESENT" as const;
      if (status !== "EXCUSED") katilan.push(a.k.userId!);
      return [{ id: randomUUID(), trainingId: id, userId: a.k.userId!, status, method: status === "EXCUSED" ? "MANUAL" as const : "QR" as const, checkedInAt: new Date(startsAt.getTime() + (status === "LATE" ? arasi(17, 35) : arasi(-10, 12)) * 60e3), note: status === "EXCUSED" ? "Sağlık raporu" : null }];
    });
    await db.attendance.createMany({ data: yoklama });
    await db.attendanceChange.createMany({ data: yoklama.filter((y) => y.status === "EXCUSED").map((y) => ({ attendanceId: y.id, newStatus: "EXCUSED" as const, actorId: egitmen, reason: "Sağlık raporu sunuldu", createdAt: new Date(startsAt.getTime() + 5 * 36e5) })) });
    await db.trainingFeedback.createMany({ data: katilan.filter(() => r() < 0.5).map((userId) => ({ trainingId: id, userId, rating: sec([3, 4, 4, 5, 5, 5]), comment: sec(I.GERI_BILDIRIM), createdAt: new Date(startsAt.getTime() + 6 * 36e5) })) });
    const [soru, cevap] = I.SORULAR[i % 3];
    await db.trainingQuestion.create({ data: { trainingId: id, authorId: katilan[i % katilan.length], body: soru, answer: cevap, answeredById: cevap ? egitmen : null, answeredAt: cevap ? new Date(startsAt.getTime() + 8 * 36e5) : null, createdAt: new Date(startsAt.getTime() + 4 * 36e5) } });
  }
  if (t.asama === "TRAINING") await db.training.create({ data: { eventId, title: "Serbest çalışma saati", description: "Eğitmen programı değiştiği için iptal edildi.", startsAt: an(-8, "16:00"), endsAt: an(-8, "18:00"), plannedMinutes: 120, status: "CANCELLED", createdAt: an(g[1]) } });

  /* ── Yaratıcı girdiler ve takımlar ── */
  if (sira >= 1)
    await db.creativeInput.createMany({ data: kabul.filter((a, i) => sira >= 2 || a.k.userId === u.katilimci2 || i % 5 < 3).filter((a) => sira >= 2 || a.k.userId !== u.katilimci).flatMap((a, i) => { const k = arasi(0, 15), c = arasi(0, 9); return [["CONCEPT", 0, I.KAVRAMLAR[k]], ["CONCEPT", 1, I.KAVRAMLAR[(k + 5) % 16]], ["COLOR", 0, I.RENKLER[c]], ["COLOR", 1, I.RENKLER[(c + 3) % 10]], ["SENTENCE", 0, I.CUMLELER[i % 6]]].map(([kind, slot, value]) => ({ eventId, userId: a.k.userId!, kind: kind as "CONCEPT", slot: slot as number, value: value as string })); }) });
  const alanlar = Array.from({ length: Math.min(4, Math.ceil(t.takim / 2)) }, (_, i) => ({ id: randomUUID(), eventId, name: t.asama === "JAM" ? `Çevrimiçi oda ${i + 1}` : `Masa grubu ${"ABCD"[i]}`, capacity: 8 }));
  if (sira >= 1) await db.workspace.createMany({ data: alanlar });
  const ekipman = [["Dizüstü bilgisayar", "COMPUTER", 14], ["Çizim tableti", "PERIPHERAL", 8], ["Kulaklık", "AV", 12], ["Uzatma kablosu", "NETWORK", 10]] as const;
  const ekipmanlar = sira >= 1 && t.asama !== "JAM" ? await db.equipment.createManyAndReturn({ data: ekipman.map(([name, kind, quantity]) => ({ eventId, name, kind, quantity })) }) : [];

  const takimlar: { id: string; name: string; uyeler: Aday[] }[] = [];
  if (sira >= 2) {
    const tohum = `ornek-${t.asama}`, kural = settings.teams, plan = planTeams(kabul.map((a) => ({ id: a.k.userId!, category: a.k.category, score: a.final })), kural, tohum);
    if (!plan.ok) throw new Error(plan.error);
    const kurAn = an(g[4] - 1, "12:00");
    for (const [i, p] of plan.teams.entries()) takimlar.push({ id: randomUUID(), name: `Takım ${TEAM_NAMES[(i + sira * 7) % TEAM_NAMES.length]}`, uyeler: p.members.map((m) => kabul.find((a) => a.k.userId === m.id)!) });
    await db.team.createMany({ data: takimlar.map((x, i) => ({ id: x.id, eventId, name: x.name, slug: `${slugify(x.name)}-${i + 1}`, description: sec(["İki klavye, bir tablet, çok kahve.", "Önce oynanır olsun, sonra güzel olsun.", "Uyumayı planlıyoruz. Gerçekten.", "Az özellik, temiz iş."]), palette: [I.RENKLER[i % 10], I.RENKLER[(i + 4) % 10]], workspaceId: alanlar[i % alanlar.length].id, createdAt: kurAn })) });
    await db.teamMember.createMany({ data: takimlar.flatMap((x) => x.uyeler.map((a) => ({ eventId, teamId: x.id, userId: a.k.userId!, category: a.k.category, joinedAt: kurAn }))) });
    await db.teamChange.createMany({ data: takimlar.flatMap((x) => x.uyeler.map((a) => ({ teamId: x.id, userId: a.k.userId!, action: "generated", reason: `Otomatik oluşturma (tohum ${tohum})`, actorId: u.organizator, createdAt: kurAn }))) });
    const uretim = await db.teamGeneration.create({ data: { eventId, seed: tohum, config: kural, status: "APPLIED", appliedAt: kurAn, createdAt: kurAn, createdById: u.organizator, result: { warnings: plan.warnings, teams: takimlar.map((x) => ({ name: x.name, members: x.uyeler.map((a) => ({ id: a.k.userId!, name: `${a.k.firstName} ${a.k.lastName}`, category: a.k.category, score: a.final })) })) } } });
    kayit({ actorId: u.organizator, action: "teams.apply", entityType: "TeamGeneration", entityId: uretim.id, after: { teams: takimlar.length }, createdAt: kurAn });
    if (ekipmanlar.length) await db.equipmentAllocation.createMany({ data: takimlar.map((x) => ({ equipmentId: ekipmanlar[1].id, teamId: x.id, quantity: 1, allocatedAt: jBas, returnedAt: simdi > jBit ? jBit : null })) });
  }
  if (t.tema) await db.jamTheme.create({ data: { eventId, title: t.tema[0], description: t.tema[1], revealAt: jBas, createdAt: an(g[4] - 5) } });

  /* ── Oyunlar ── */
  const oyunlar: { id: string; takim: (typeof takimlar)[number]; bitis: Date; kalite: number }[] = [];
  for (const [i, o] of t.oyunlar.entries()) {
    // Jam sürerken örnek katılımcının takımı teslimini kendi yapabilsin diye boş bırakılır
    const sirali = t.asama === "JAM" ? [...takimlar].sort((a, b) => Number(a.uyeler.some((x) => x.k.userId === u.katilimci)) - Number(b.uyeler.some((x) => x.k.userId === u.katilimci))) : takimlar;
    const takim = sirali[i], gonderen = takim.uyeler[0].k.userId!, id = randomUUID(), bas = t.asama === "JAM" ? an(-2) : jBas, son = kucuk(jBit, simdi);
    const zamanlar = [0.45, 0.9].map((x) => new Date(bas.getTime() + (son.getTime() - bas.getTime()) * (x + i * 0.008)));
    const derleme = oyunDerle(o), surum = t.asama === "JAM" ? 1 : 2, kesin = t.asama !== "JAM" || i === 0;
    const kapakId = await dosya("GAME_COVER", "kapak.png", await kapak(o.ad, o.palet), "image/png", { eventId, ownerId: gonderen, createdAt: zamanlar[0] });
    await db.game.create({ data: { id, eventId, teamId: takim.id, slug: `${slugify(o.ad)}-${yil}`, title: o.ad, description: o.aciklama, genre: o.tur, engine: "HTML5 Canvas", technologies: "JavaScript, Aseprite", instructions: derleme.nasil, coverFileId: kapakId, createdAt: zamanlar[0], ...(sira >= 3 ? { isPublished: true, publishedAt: an(g[5] + 1, "10:00"), publishedById: u.organizator } : {}) } });
    let sonId = "";
    for (let v = 1; v <= surum; v++) {
      const subId = randomUUID(), zip = await dosya("GAME_BUILD", `${slugify(o.ad)}-v${v}.zip`, derleme.zip, "application/zip", { eventId, ownerId: gonderen, createdAt: zamanlar[v - 1] });
      for (const [f, d] of Object.entries(derleme.files)) await storage.putObject("PUBLIC", `games/${subId}/${f}`, d, GAME_ASSET_TYPES[f.split(".").pop()!], "public, max-age=31536000, immutable");
      await db.gameSubmission.create({ data: { id: subId, gameId: id, version: v, notes: v === 1 ? "İlk oynanır sürüm" : "Başlangıç ekranı ve denge düzeltmeleri", buildFileId: zip, isHtml5: true, html5Prefix: `games/${subId}/`, submittedById: gonderen, createdAt: zamanlar[v - 1] } });
      kayit({ actorId: gonderen, action: "game.submit", entityType: "GameSubmission", entityId: subId, after: { version: v, html5: true }, createdAt: zamanlar[v - 1] });
      sonId = subId;
    }
    if (kesin) await db.game.update({ where: { id }, data: { finalSubmissionId: sonId, finalizedAt: zamanlar[surum - 1] } });
    await db.gameCredit.createMany({ data: takim.uyeler.map((a, n) => ({ gameId: id, userId: a.k.userId!, roleText: a.k.category === "DESIGNER" ? "Piksel çizim, arayüz" : n ? "Oynanış, ses" : "Programlama, derleme" })) });
    oyunlar.push({ id, takim, bitis: zamanlar[surum - 1], kalite: 9 - ((i * 3) % t.oyunlar.length) * 0.55 });
  }
  for (const [i, x] of takimlar.entries()) {
    const son = kucuk(jBit, simdi), yazar = (n: number) => x.uyeler[n % x.uyeler.length].k.userId!;
    const adet = sira >= 3 ? 3 : 1 + (i % 2);
    await db.devlogPost.createMany({ data: I.DEVLOG.slice(0, adet).map(([title, body], n) => ({ teamId: x.id, authorId: yazar(n), title, body, createdAt: new Date(jBas.getTime() + ((n + 0.5) / 3) * (son.getTime() - jBas.getTime())) })) });
    await db.teamTask.createMany({ data: I.GOREVLER.map((title, n) => ({ teamId: x.id, title, assigneeId: yazar(n), order: n, status: sira >= 3 || n < 2 ? "DONE" as const : n < 4 ? "DOING" as const : "TODO" as const, createdAt: jBas })) });
  }
  if (takimlar.length) {
    const cozuldu = sira >= 3, [x, y] = takimlar;
    await db.supportRequest.createMany({ data: [{ eventId, teamId: x.id, requesterId: x.uyeler[0].k.userId!, title: "Derleme tarayıcıda siyah açılıyor", body: "Yerelde çalışıyor ama yüklediğimiz sürüm siyah ekranda kalıyor.", createdAt: new Date(jBas.getTime() + 20 * 36e5), assigneeId: u.egitmen, status: "RESOLVED", response: "Dosya adlarında büyük-küçük harf farkı vardı, küçük harfe çevirince düzeldi.", resolvedAt: new Date(jBas.getTime() + 21 * 36e5) }, { eventId, teamId: y.id, requesterId: y.uyeler[0].k.userId!, title: "Ses ilk tıklamada gelmiyor", body: "Tarayıcı sesi engelliyor, nasıl çözeriz?", createdAt: new Date(jBas.getTime() + 26 * 36e5), assigneeId: cozuldu ? u.asistan : null, status: cozuldu ? "RESOLVED" : "OPEN", response: cozuldu ? "Sesi ilk tıklama olayında başlatın; örnek kod derste paylaşıldı." : null, resolvedAt: cozuldu ? new Date(jBas.getTime() + 27 * 36e5) : null }] });
  }

  /* ── Jüri, oylama, ödül ── */
  if (sira >= 3) {
    const juri = [u.juri, u.juri2, u.juri3], toplam = new Map<string, number[]>(), ilk = new Map<string, number[]>(), gorsel = new Map<string, number[]>();
    for (const [gi, o] of oyunlar.entries())
      for (const [ji, juryId] of juri.entries()) {
        const durum = bitti ? "SUBMITTED" : ji === 1 || gi < (ji ? 4 : 2) ? "SUBMITTED" : ji === 0 && gi === 2 ? "DRAFT" : null;
        if (!durum) continue;
        const scores = Object.fromEntries(juriK.map((c) => [c.id, Math.max(3, Math.min(10, Math.round(o.kalite + r() * 2.2 - 1.1)))]));
        const total = weightedTotal(juriK.map((c) => ({ ...c, weight: Number(c.weight) })), scores), id = randomUUID();
        await db.juryEvaluation.create({ data: { id, gameId: o.id, juryId, status: durum, total, feedback: I.JURI_YORUM[(gi + ji) % 5], submittedAt: durum === "SUBMITTED" ? kucuk(an(g[5] + 2, "11:00"), simdi) : null, scores: { create: Object.entries(scores).map(([criterionId, score]) => ({ criterionId, score })) } } });
        for (const [m, v] of [[toplam, total], [ilk, scores[juriK[0].id]], [gorsel, scores[juriK[2].id] * 10]] as const) m.set(o.id, [...(m.get(o.id) ?? []), v]);
      }
    const oylar = [...new Set(oyVerebilir)].map((userId) => { const uygun = oyunlar.filter((o) => !o.takim.uyeler.some((a) => a.k.userId === userId)); return { eventId, userId, gameId: uygun[Math.floor(r() * r() * uygun.length)].id, createdAt: zaman(jBit, kucuk(an(g[6] - 1), simdi)) }; });
    await db.publicVote.createMany({ data: oylar });
    if (bitti) {
      const kat = await db.awardCategory.findMany({ where: { eventId }, orderBy: { order: "asc" } });
      const ort = (m: Map<string, number[]>, id: string) => m.get(id)!.reduce((a, b) => a + b, 0) / m.get(id)!.length;
      const sirala = (puan: (id: string) => number[]) => rankGames(oyunlar.map((o) => ({ gameId: o.id, totals: puan(o.id), firstCriterionAvg: ort(ilk, o.id), votes: oylar.filter((x) => x.gameId === o.id).length, finalizedAt: o.bitis.getTime() })), "EARLIEST_FINAL");
      const oySay = (id: string) => [oylar.filter((x) => x.gameId === id).length];
      const genel = sirala((id) => toplam.get(id)!), odul = [genel.slice(0, 3), sirala(oySay).slice(0, 1), sirala((id) => gorsel.get(id)!).slice(0, 1), [{ gameId: genel[4].gameId, place: 1, score: null }]];
      await db.award.createMany({ data: odul.flatMap((l, i) => l.map((x) => ({ categoryId: kat[i].id, gameId: x.gameId, place: x.place, score: x.score, createdAt: sonuc }))) });
      kayit({ actorId: u.organizator, action: "results.publish", entityType: "Event", entityId: eventId, after: { awards: 6, resultsAt: sonuc }, createdAt: sonuc });
    }
  }

  /* ── Duyuru, medya ── */
  const duyuru: [string, string, Date, boolean][] = [["Başvurular açıldı", `Son başvuru ${formatDate(bBit)}. Transkriptini PDF olarak hazır tut, form altı durakta bitiyor.`, bBas, true]];
  if (sira >= 1) duyuru.push(["Kamp programı yayında", "Bütün derslerin yeri ve saati panelde. Takvimine eklemek için “Takvime ekle” düğmesini kullan.", an(g[2] - 3, "10:00"), false]);
  if (sira >= 2) duyuru.push(["Tema açıklandı!", `Bu jam’in teması: ${t.tema![0]}. ${t.tema![1]}`, jBas, true]);
  if (sira >= 3) duyuru.push(["Oyunlar yayında, oylama açıldı", "Hepsi tarayıcıda oynanıyor. Bir oyuna oy verebilirsin; kendi takımına oy verilemiyor.", an(g[5] + 1, "10:00"), true]);
  if (bitti) duyuru.push(["Sonuçlar açıklandı", "Emeği geçen herkese teşekkürler. Belgelerin panelinde seni bekliyor.", sonuc, true]);
  const tumRoller: EventRole[] = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY", "PARTICIPANT"];
  await db.announcement.createMany({ data: duyuru.map(([title, body, publishAt, isPublic], i) => ({ eventId, title, body, publishAt, isPublic, audience: tumRoller, pinned: i === duyuru.length - 1, dispatchedAt: publishAt, createdById: u.organizator, createdAt: publishAt, updatedAt: publishAt })) });
  if (t.asama === "TRAINING") await db.announcement.create({ data: { eventId, title: "Jam haftası hazırlıkları", body: "Bilgisayar ihtiyacı olanlar cuma gününe kadar panelden bildirsin.", publishAt: an(g[4] - 7, "10:00"), audience: ["PARTICIPANT"], createdById: u.organizator } });
  if (t.kare) {
    const album = await db.mediaAlbum.createManyAndReturn({ data: [{ eventId, title: "Eğitim günleri" }, ...(sira >= 2 ? [{ eventId, title: "Jam gecesi" }] : [])] });
    const sahneler: [Sahne, string][] = [["sinif", "İlk ders, ilk heyecan"], ["masa", "Kâğıt prototip saati"], ["ikram", "Mola: sıcak çay, sıcak poğaça"], ["gece", "Saat 03.00, herkes ayakta"], ["sahne", "Oyunlar sahnede"], ["masa", "Son dakika düzeltmeleri"], ["sinif", "Piksel sanat atölyesi"], ["gece", "Kahve sayısı bilinmiyor"], ["sahne", "Ödül töreni"]];
    const liste = t.kare === 3 ? [sahneler[1], sahneler[3], sahneler[5]] : sira < 2 ? [0, 1, 2, 6, 5, 0].map((x) => sahneler[x]) : sahneler.slice(0, t.kare);
    for (const [i, [s, caption]] of liste.entries()) {
      const uploader = kabul[(i * 5 + 1) % kabul.length].k.userId!, w = zaman(eBas, kucuk(sira >= 2 ? jBit : simdi, simdi)), img = await optimizePhoto(await kare(`${slug}-${i}`, s)), fid = randomUUID(), key = `media/ornek/${fid}/${storage.LARGE}`;
      await Promise.all([storage.putObject("PRIVATE", key, img.large, "image/webp"), storage.putObject("PRIVATE", storage.thumbKey(key), img.thumb, "image/webp")]);
      await db.fileObject.create({ data: { id: fid, key, visibility: "PRIVATE", purpose: "MEDIA", status: "READY", originalName: `kare-${i + 1}.jpg`, mimeType: "image/webp", size: img.large.byteLength + img.thumb.byteLength, width: img.width, height: img.height, ownerId: uploader, eventId, createdAt: w } });
      const begenen = kabul.filter(() => r() < 0.4).map((a) => a.k.userId!);
      await db.mediaItem.create({ data: { eventId, uploaderId: uploader, fileId: fid, caption, albumId: album[(s === "gece" || s === "sahne") && album[1] ? 1 : 0].id, visibility: i % 4 === 3 ? "EVENT" : "PUBLIC", createdAt: w, likes: { create: begenen.map((userId) => ({ userId })) }, comments: i % 2 ? undefined : { create: [{ userId: kabul[(i * 3 + 4) % kabul.length].k.userId!, body: sec(["Bu kareyi unutmuşum!", "Tam o an hata bulmuştuk.", "Arka sıradaki ben :)"]), createdAt: new Date(w.getTime() + 36e5) }] }, ...(takimlar.length ? { tags: { create: [{ teamId: takimlar[i % takimlar.length].id }] } } : {}) } });
    }
  }

  /* ── Bütçe, sponsor, yemek, görev ── */
  const kategori = await db.budgetCategory.findMany({ where: { eventId } }), kat = (n: string) => kategori.find((k) => k.name === n)!;
  for (const [n, planned] of [["Sponsorluk", 60000], ["Üniversite desteği", 50000], ["Eğitmen ve asistan ücretleri", 24000], ["Yemek ve ikram", 38000], ["Ekipman", 12000], ["Ödüller", 15000], ["Baskı ve tanıtım", 5000], ["Ulaşım", 3000]] as const) await db.budgetCategory.update({ where: { id: kat(n).id }, data: { planned } });
  const sponsorlar = await db.sponsor.createManyAndReturn({ data: I.SPONSORLAR.slice(0, t.asama === "JAM" ? 1 : 4).map((s, order) => ({ eventId, name: s.name, category: s.category, url: s.url, order, cashAmount: "cash" in s ? s.cash : null, inKindDescription: "kind" in s ? s.kind : null, inKindValue: "value" in s ? s.value : null })) });
  const kalem: { n: string; d: string; a: number; g: number; b?: string; s?: string }[] = [];
  if (sira >= 1) {
    kalem.push({ n: "Üniversite desteği", d: "Rektörlük etkinlik desteği", a: 50000, g: g[2] - 5, b: "ÖRN-001" }, { n: "Baskı ve tanıtım", d: "Afiş ve yaka kartı", a: 3200, g: g[0] + 2, b: "ÖRN-114" }, { n: "Sponsorluk", d: "nakdi destek", a: 40000, g: g[2] - 2, b: "ÖRN-021", s: sponsorlar[0].id });
    if (sponsorlar[1]) kalem.push({ n: "Sponsorluk", d: "nakdi destek", a: sira >= 3 ? 20000 : 8000, g: g[2] + 1, b: "ÖRN-022", s: sponsorlar[1].id });
  }
  if (sira >= 3) kalem.push({ n: "Ekipman", d: "Uzatma kablosu, yedek fare", a: 4350, g: g[4] - 3, b: "ÖRN-130" }, { n: "Ulaşım", d: "Jüri ulaşımı", a: 1800, g: g[5], b: "ÖRN-141" });
  if (bitti) kalem.push({ n: "Ödüller", d: "Hediye kartı ve plaketler", a: 14200, g: g[6], b: "ÖRN-150" });
  await db.budgetItem.createMany({ data: kalem.map((x) => ({ eventId, categoryId: kat(x.n).id, type: kat(x.n).type, description: x.d, amount: x.a, date: an(x.g), documentNo: x.b, sponsorId: x.s ?? null })) });
  if (sira >= 1 && t.asama !== "JAM") {
    const kisi = kabul.length + 8, ogun: [string, string, number, string, number][] = [["SNACK", "Açılış ikramı", g[2], "15:30", 45], ["DINNER", "Pide ve ayran", g[4], "20:00", 160], ["NIGHT", "Çorba ve tost", g[4] + 1, "01:00", 90], ["BREAKFAST", "Serpme kahvaltı", g[4] + 1, "08:30", 140], ["LUNCH", "Tavuklu pilav", g[4] + 1, "13:00", 150], ["DINNER", "Mercimek köfte ve salata (vegan)", g[4] + 1, "20:00", 130], ["LUNCH", "Sandviç", g[5], "13:00", 95]];
    await db.mealPlan.createMany({ data: ogun.map(([mealType, description, gun, saat, birim]) => ({ eventId, mealType, description, date: an(gun, saat), location: "Fakülte kantini", headcount: kisi, cost: kisi * birim, isConfirmed: an(gun, saat) < simdi })) });
  }
  const is: [string, Rol, number][] = [["Laboratuvar rezervasyonu", "organizator2", g[2] - 10], ["Afişlerin asılması", "organizator", g[0] + 3], ["Jüri üyelerinin onayı", "organizator", g[4] - 10], ["Yemek siparişinin kesinleşmesi", "organizator2", g[4] - 3], ["Belge şablonlarının kontrolü", "organizator", g[6] - 2]];
  await db.organizerTask.createMany({ data: is.map(([title, k, gun]) => ({ eventId, title, assigneeId: u[k], dueAt: an(gun, "17:00"), status: gun < 0 ? "DONE" as const : gun < 20 ? "DOING" as const : "TODO" as const, completedAt: gun < 0 ? an(gun, "15:00") : null, createdAt: an(g[0] - 10) })) });

  /* ── Kapanış ── */
  let not = "";
  if (bitti) {
    await autoIssue();
    await db.certificate.updateMany({ where: { eventId }, data: { issuedAt: sonuc } });
    // İptal edilmiş belge örneği: doğrulama sayfasında geçersiz görünür (KT-22)
    const gecerli = await db.certificate.findFirstOrThrow({ where: { eventId, userId: u.katilimci, kind: "PARTICIPANT" } });
    const iptal = await db.certificate.findFirstOrThrow({ where: { eventId, kind: "PARTICIPANT", userId: { notIn: [u.katilimci, u.katilimci2] } }, orderBy: { holderName: "asc" } });
    await db.certificate.update({ where: { id: iptal.id }, data: { revokedAt: an(g[6] + 4), revokedById: u.organizator, revokeReason: "Ad soyad yazımı hatalıydı", activeKey: null } });
    kayit({ actorId: u.organizator, action: "certificate.revoke", entityType: "Certificate", entityId: iptal.id, after: { number: iptal.number }, reason: "Ad soyad yazımı hatalıydı", createdAt: an(g[6] + 4) });
    kayit({ actorId: u.organizator, action: "event.status", entityType: "Event", entityId: eventId, before: { status: "PUBLISHED" }, after: { status: "ARCHIVED" }, createdAt: an(g[6] + 10) });
    await db.event.update({ where: { id: eventId }, data: { status: "ARCHIVED", archivedAt: an(g[6] + 10) } });
    not = `\n    geçerli belge: ${gecerli.number}   iptal edilmiş: ${iptal.number}`;
  }
  await db.auditLog.createMany({ data: denetim.filter((d) => d.createdAt <= simdi) });
  console.log(`• ${ad} (/${bitti ? "arsiv" : "etkinlik"}/${slug}): ${aday.length} başvuru, ${kabul.length} katılımcı, ${takimlar.length} takım, ${oyunlar.length} oyun${not}`);
  return eventId;
}

export async function ornekVeri(sifre: string) {
  bolumler = await db.department.findMany({ where: { faculty: { isActive: true }, isActive: true }, select: { id: true, facultyId: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
  const passwordHash = await hashPassword(sifre);
  for (const [k, [firstName, lastName, giris]] of Object.entries(ROLLER) as [Rol, (typeof ROLLER)[Rol]][]) {
    const data = { firstName, lastName, isActive: true, mustChangePassword: false, passwordHash: giris ? passwordHash : null, emailVerifiedAt: simdi, systemRole: k === "yonetici" ? "ADMIN" as const : "USER" as const };
    u[k] = (await db.user.upsert({ where: { email: `${k}@example.com` }, create: { email: `${k}@example.com`, ...data, ...(k === "katilimci" ? { studentNo: "999000001", githubUsername: "octocat" } : k === "katilimci2" ? { studentNo: "999000002" } : {}) }, update: data })).id;
  }
  // Etkinlik adları tarihe göre değişir; varlık denetimi bu yüzden ada değil örnek organizatöre bakar
  if (await db.eventRoleAssignment.count({ where: { userId: u.organizator, role: "ORGANIZER" } })) return console.log("Örnek etkinlikler zaten kurulu; yalnızca hesap şifreleri yenilendi.");
  for (const t of TANIMLAR) await etkinlikKur(t);
}
