/** Yetki testlerinin ortak kurulumu: her kaynaktan birer kayıt içeren etkinlik ve her rolden bir kişi. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

export const KISILER = {
  anonim: "Girişsiz", uye: "Rolsüz", disOrg: "Dış org.", katilimci: "Katılımcı", takim: "Takım üyesi",
  juri: "Jüri", asistan: "Yrd. eğt.", egitmen: "Eğitmen", org: "Organizatör", admin: "Yönetici",
} as const;
export type Kisi = keyof typeof KISILER;

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const GUN = 864e5;

export async function kur(db: PrismaClient, tag: string) {
  const u = {} as Record<Exclude<Kisi, "anonim">, string>, oturum: Partial<Record<Kisi, string>> = {};
  for (const k of Object.keys(KISILER).filter((k) => k !== "anonim") as Exclude<Kisi, "anonim">[]) {
    u[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: k, lastName: "Yetki", emailVerifiedAt: new Date(), systemRole: k === "admin" ? "ADMIN" : "USER" } })).id;
    oturum[k] = `${tag}-${k}-oturum`;
    await db.session.create({ data: { id: sha(oturum[k]!), userId: u[k], expiresAt: new Date(Date.now() + GUN) } });
  }
  const fac = await db.faculty.create({ data: { name: `Fakülte ${tag}`, departments: { create: { name: "Bölüm" } } }, include: { departments: true } });
  const now = Date.now();
  const etkinlik = (s: string) => db.event.create({ data: { slug: `${tag}-${s}`, name: `Yetki ${s}`, year: 2099, description: "yetki testi", status: "PUBLISHED", phase: "JAM", applicationStart: new Date(now - 9 * GUN), applicationEnd: new Date(now - 5 * GUN), jamStart: new Date(now - GUN), jamEnd: new Date(now + GUN) } });
  const [A, B] = [await etkinlik("a"), await etkinlik("b")];
  const eventId = A.id;
  await db.eventRoleAssignment.createMany({
    data: [
      { eventId, userId: u.org, role: "ORGANIZER" }, { eventId, userId: u.egitmen, role: "INSTRUCTOR" }, { eventId, userId: u.asistan, role: "ASSISTANT" }, { eventId, userId: u.juri, role: "JURY" },
      { eventId, userId: u.katilimci, role: "PARTICIPANT" }, { eventId, userId: u.takim, role: "PARTICIPANT" }, { eventId: B.id, userId: u.disOrg, role: "ORGANIZER" },
    ],
  });
  const rol = await db.eventRoleAssignment.findFirstOrThrow({ where: { eventId, userId: u.juri } });
  const mkApp = (no: string, userId: string | null, status: "ACCEPTED" | "SUBMITTED") =>
    db.application.create({ data: { eventId, email: `${no}.${tag}@example.com`, studentNo: `${no}${tag}`, firstName: "Aday", lastName: no, phone: "05550000000", facultyId: fac.id, departmentId: fac.departments[0].id, classYear: 2, gpa: 3, category: "PROGRAMMER", status, userId, emailVerifiedAt: new Date(), submittedAt: new Date() } });
  const [app, kabul] = [await mkApp("a", null, "SUBMITTED"), await mkApp("k", u.katilimci, "ACCEPTED")];
  await db.participationInvite.create({ data: { eventId, applicationId: kabul.id, userId: u.katilimci, deadline: new Date(now + GUN) } });
  const dosya = (ad: string, purpose: "TRANSCRIPT" | "MATERIAL" | "GAME_BUILD" | "MEDIA" | "GAME_SCREENSHOT", ownerId: string) =>
    db.fileObject.create({ data: { key: `${tag}/${ad}`, visibility: "PRIVATE", purpose, status: "READY", originalName: ad, mimeType: "application/pdf", size: 10, ownerId, eventId } });
  await db.application.update({ where: { id: app.id }, data: { transcriptFileId: (await dosya("transkript", "TRANSCRIPT", u.uye)).id } });

  const training = await db.training.create({ data: { eventId, title: "Eğitim", startsAt: new Date(now - 36e5), endsAt: new Date(now + 36e5), plannedMinutes: 120, staff: { create: [{ userId: u.egitmen, role: "INSTRUCTOR" }, { userId: u.asistan, role: "ASSISTANT" }] } } });
  const trainingId = training.id;
  await db.attendance.create({ data: { trainingId, userId: u.takim, status: "PRESENT", method: "MANUAL" } });
  const [takim, diger] = await Promise.all(["t1", "t2"].map((s) => db.team.create({ data: { eventId, name: s, slug: s } })));
  await db.teamMember.createMany({ data: [{ eventId, teamId: takim.id, userId: u.takim, category: "PROGRAMMER" }, { eventId, teamId: diger.id, userId: u.katilimci, category: "DESIGNER" }] });
  const teamId = takim.id;
  const game = await db.game.create({ data: { eventId, teamId, slug: `${tag}-oyun`, title: "Oyun", description: "Yetki testinin oyunu, yeterince uzun açıklama." } });
  const sub = await db.gameSubmission.create({ data: { gameId: game.id, version: 1, submittedById: u.takim, buildFileId: (await dosya("oyun.zip", "GAME_BUILD", u.takim)).id } });
  await db.game.update({ where: { id: game.id }, data: { finalSubmissionId: sub.id, finalizedAt: new Date() } });
  const yayinda = await db.game.create({ data: { eventId, teamId: diger.id, slug: `${tag}-yayinda`, title: "Yayındaki oyun", description: "Oylanabilen, yayımlanmış oyun açıklaması.", isPublished: true, publishedAt: new Date() } });
  await db.game.update({ where: { id: yayinda.id }, data: { finalSubmissionId: (await db.gameSubmission.create({ data: { gameId: yayinda.id, version: 1, submittedById: u.katilimci } })).id } });
  await db.emailMessage.create({ data: { eventId, to: `k.${tag}@example.com`, subject: "Kabul", html: "h", text: "t", templateKey: "application.accepted", relatedType: "Application", relatedId: kabul.id } });
  const [{ signQr }, { env }] = await Promise.all([import("@/modules/camp/logic"), import("@/lib/env")]);
  const shot = await db.gameScreenshot.create({ data: { gameId: game.id, fileId: (await dosya("ekran", "GAME_SCREENSHOT", u.takim)).id } });
  const media = await db.mediaItem.create({ data: { eventId, uploaderId: u.takim, fileId: (await dosya("foto", "MEDIA", u.takim)).id, visibility: "EVENT", tags: { create: { userId: u.takim } } } });
  const comment = await db.mediaComment.create({ data: { mediaId: media.id, userId: u.takim, body: "yorum" } });
  const targetKey = `m:${media.id}`;
  await db.mediaReport.create({ data: { mediaId: media.id, reporterId: u.juri, targetKey, reason: "test" } });
  await db.certificateTemplate.create({ data: { eventId, kind: "JURY", title: "Teşekkür", body: "{{name}}" } });
  const kategori = await db.budgetCategory.create({ data: { eventId, type: "EXPENSE", name: "Baskı" } });
  const sponsor = await db.sponsor.create({ data: { eventId, name: "Sponsor", cashAmount: 100 } });
  const workspace = await db.workspace.create({ data: { eventId, name: "Lab" } });
  const equipment = await db.equipment.create({ data: { eventId, name: "Bilgisayar" } });
  const allocation = await db.equipmentAllocation.create({ data: { equipmentId: equipment.id, teamId } });
  const jk = await db.criterion.create({ data: { eventId, scope: "JURY", name: "Oynanış", weight: 1 } });
  await db.criterion.create({ data: { eventId, scope: "APPLICATION", name: "Motivasyon", weight: 1 } });
  const ids = {
    eventId, trainingId, teamId, digerTeamId: diger.id, gameId: game.id, yayindaId: yayinda.id, submissionId: sub.id, appId: app.id, kabulId: kabul.id, equipmentId: equipment.id, allocationId: allocation.id, sponsorId: sponsor.id, targetKey, roleId: rol.id,
    kriterId: jk.id, workspaceId: workspace.id, kategoriId: kategori.id, mediaId: media.id, commentId: comment.id, shotId: shot.id, facultyId: fac.id, departmentId: fac.departments[0].id, digerEventId: B.id,
    materialId: (await db.trainingMaterial.create({ data: { trainingId, uploaderId: u.org, type: "PDF", title: "Not", fileId: (await dosya("not.pdf", "MATERIAL", u.org)).id } })).id,
    questionId: (await db.trainingQuestion.create({ data: { trainingId, authorId: u.takim, body: "Soru?" } })).id,
    payoutId: (await db.payout.create({ data: { eventId, trainingId, userId: u.egitmen, role: "INSTRUCTOR", approvedMinutes: 120, hourlyRate: 100, amount: 200 } })).id,
    rateId: (await db.rateCard.create({ data: { eventId, role: "INSTRUCTOR", hourlyRate: 100 } })).id,
    taskId: (await db.teamTask.create({ data: { teamId, title: "Görev" } })).id,
    postId: (await db.devlogPost.create({ data: { teamId, authorId: u.takim, title: "Gün 1", body: "Başladık" } })).id,
    supportId: (await db.supportRequest.create({ data: { eventId, teamId, requesterId: u.takim, title: "Yardım", body: "Yardım" } })).id,
    evaluationId: (await db.juryEvaluation.create({ data: { gameId: game.id, juryId: u.juri, status: "SUBMITTED", total: 80, submittedAt: new Date(), scores: { create: { criterionId: jk.id, score: 8 } } } })).id,
    awardId: (await db.awardCategory.create({ data: { eventId, name: "Birincilik" } })).id,
    generationId: (await db.teamGeneration.create({ data: { eventId, seed: "s", config: {}, result: { teams: [] }, createdById: u.org } })).id,
    announcementId: (await db.announcement.create({ data: { eventId, title: "Duyuru", body: "Metin", audience: ["PARTICIPANT"], publishAt: new Date(now + GUN), createdById: u.org } })).id,
    albumId: (await db.mediaAlbum.create({ data: { eventId, title: "Albüm" } })).id,
    faqId: (await db.faq.create({ data: { eventId, question: "S?", answer: "C" } })).id,
    itemId: (await db.budgetItem.create({ data: { eventId, type: "EXPENSE", categoryId: kategori.id, description: "Afiş", amount: 10, date: new Date() } })).id,
    mealId: (await db.mealPlan.create({ data: { eventId, date: new Date(), mealType: "LUNCH", description: "Öğle", headcount: 10 } })).id,
    orgTaskId: (await db.organizerTask.create({ data: { eventId, title: "Afiş as" } })).id,
    certificateId: (await db.certificate.create({ data: { number: `T-${tag}`, eventId, userId: u.takim, kind: "PARTICIPANT", title: "Belge", body: "Belge", holderName: "Takım Üyesi", activeKey: tag } })).id,
    emailId: (await db.emailMessage.create({ data: { eventId, to: `x.${tag}@example.com`, subject: "s", html: "h", text: "t", status: "FAILED", nextAttemptAt: new Date(now + 9 * GUN) } })).id,
    themeId: (await db.eventTheme.create({ data: { eventId, version: 1 } })).id,
    fieldId: (await db.applicationFormField.create({ data: { eventId, key: "ek", label: "Ek alan" } })).id,
    ekranId: (await dosya("yeni-ekran", "GAME_SCREENSHOT", u.takim)).id,
    fileId: (await dosya("bekleyen", "MEDIA", u.takim)).id,
  };
  const temizle = async () => {
    await db.event.deleteMany({ where: { id: { in: [A.id, B.id] } } });
    await db.fileObject.deleteMany({ where: { key: { startsWith: `${tag}/` } } });
    await db.user.deleteMany({ where: { email: { endsWith: `.${tag}@example.com` } } });
    await db.faculty.deleteMany({ where: { id: fac.id } });
  };
  return { tag, ids, u, oturum, temizle, slug: A.slug, qr: () => signQr(trainingId, Date.now(), 60, env.APP_SECRET) };
}
export type Kurulum = Awaited<ReturnType<typeof kur>>;

/** "id" adlı parametrenin işleme göre hangi kayda karşılık geldiği */
const ID: Record<string, string> = {
  "certificates.revokeAction": "certificateId", "admin.toggleFacultyAction": "facultyId", "admin.toggleDepartmentAction": "departmentId", "notify.retryEmailAction": "emailId",
  "jam.claimSupportAction": "supportId", "jam.resolveSupportAction": "supportId", "jam.removeScreenshotAction": "shotId", "jam.deleteCategoryAction": "awardId",
  "announce.updateAnnouncementAction": "announcementId", "announce.deleteAnnouncementAction": "announcementId", "announce.publishNowAction": "announcementId", "camp.deactivateRateAction": "rateId",
  "media.deleteCommentAction": "commentId", "media.saveAlbumAction": "albumId", "media.deleteAlbumAction": "albumId", "events.deleteFaqAction": "faqId", "events.toggleCustomFieldAction": "fieldId",
  "organization.deleteCategoryAction": "kategoriId", "organization.saveItemAction": "itemId", "organization.deleteItemAction": "itemId", "organization.saveSponsorAction": "sponsorId", "organization.deleteSponsorAction": "sponsorId",
  "organization.saveWorkspaceAction": "workspaceId", "organization.deleteWorkspaceAction": "workspaceId", "organization.saveEquipmentAction": "equipmentId", "organization.deleteEquipmentAction": "equipmentId",
  "organization.saveMealAction": "mealId", "organization.deleteMealAction": "mealId", "organization.saveOrgTaskAction": "orgTaskId", "organization.setOrgTaskStatusAction": "orgTaskId", "organization.deleteOrgTaskAction": "orgTaskId",
};

export type Islem = { modul: string; ad: string; anahtar: string; parametreler: string[] };
const KOK = path.resolve(import.meta.dirname, "../../src/modules");

/** "use server" dosyalarından dışa açılan bütün işlemler (kaynak koddan okunur; yeni işlem kendiliğinden kapsama girer). */
export const ISLEMLER: Islem[] = readdirSync(KOK).flatMap((modul) => {
  let kod = "";
  try { kod = readFileSync(path.join(KOK, modul, "actions.ts"), "utf8"); } catch { return []; }
  return [...kod.matchAll(/^export async function (\w+)\(([^)]*)\)/gm)].map((m) => ({ modul, ad: m[1], anahtar: `${modul}.${m[1]}`, parametreler: m[2].split(/,(?![^<{]*[>}])/).map((p) => p.split(":")[0].replace("?", "").trim()).filter(Boolean) }));
});

/** Formun alanları: bütün işlemlerin ortak alan adlarına geçerli değer verir. */
export function form(k: Kurulum) {
  const { ids, u } = k, fd = new FormData();
  const alan = {
    name: "Yetki denemesi", title: "Yetki denemesi", body: "Yetki denemesinin metni", description: "Yetki denemesinin açıklaması", reason: "Yetki denemesi", question: "Soru nedir?", answer: "Cevap budur", response: "Yanıt metni", note: "not",
    email: `yeni.${k.tag}@example.com`, firstName: "Yetki", lastName: "Deneme", role: "INSTRUCTOR", userId: u.takim, applicationId: ids.appId, roleId: ids.roleId, trainingId: ids.trainingId, teamId: ids.digerTeamId, categoryId: ids.kategoriId, facultyId: ids.facultyId, sponsorId: ids.sponsorId, workspaceId: ids.workspaceId,
    status: "DONE", decision: "CONFIRMED", accept: "1", kind: "PARTICIPANT", key: "application.accepted", channel: "EMAIL", subject: "Konu", amount: "10", planned: "10", cost: "10", quantity: "1", capacity: "4", headcount: "10", hourlyRate: "100", minutes: "60", actualMinutes: "60", rating: "5",
    type: "EXPENSE", mealType: "LUNCH", category: "MAIN", date: "2099-01-01T10:00", startsAt: "2099-01-01T10:00", endsAt: "2099-01-01T12:00", publishAt: "2099-01-01T10:00", dueAt: "2099-01-01T10:00", revealAt: "2099-01-01T10:00", jamStart: "2099-01-01T10:00", jamEnd: "2099-01-02T10:00", resultsAt: "2099-01-01T10:00",
    k: k.qr(), appId: ids.kabulId, active: "1", admin: "1", audience: "PARTICIPANT", list: "RESERVE", rules: "Kurallar metni", token: "gecersiz-belirtec", code: "gecersiz", url: "https://example.com", repoUrl: "https://github.com/ornek/oyun", videoUrl: "https://youtu.be/dQw4w9WgXcQ", confirm: "SİL", year: "2099", phase: "JUDGING", tags: `u:${u.takim}`, places: "1", source: "JURY",
  };
  for (const [a, v] of Object.entries(alan)) fd.set(a, v);
  return fd;
}

export function argumanlar(i: Islem, k: Kurulum, eventId = k.ids.eventId): unknown[] {
  const ozel: Record<string, unknown> = {
    _: { ok: true }, fd: form(k), eventId, slug: k.slug, token: "gecersiz-belirtec", userId: k.u.egitmen, publish: true, active: false, hidden: true, on: true, to: "APPROVED", scope: "JURY", fields: ["email"],
    input: { purpose: "MEDIA", name: "a.png", size: 100, contentType: "image/png", eventId }, id: ID[i.anahtar] ? k.ids[ID[i.anahtar] as keyof typeof k.ids] : k.ids.mediaId,
  };
  if (i.ad === "castVoteAction") ozel.gameId = k.ids.yayindaId;
  if (["participantTeamsAction", "resendAcceptanceAction"].includes(i.ad)) ozel.appId = k.ids.kabulId;
  if (i.ad === "addScreenshotAction") (ozel.fd as FormData).set("fileId", k.ids.ekranId);
  return i.parametreler.map((p) => {
    const v = p in ozel ? ozel[p] : k.ids[p as keyof typeof k.ids];
    if (v === undefined) throw new Error(`${i.anahtar}: "${p}" parametresi için değer tanımlanmalı (tests/integration/yetki-ortak.ts)`);
    return v;
  });
}

/** İşlemi çağırır; yetki katmanının kararını döndürür. */
export async function cagir(fn: (...a: unknown[]) => Promise<unknown>, args: unknown[]): Promise<{ red: boolean; kod: string }> {
  let kod = "OK";
  try {
    const r = (await fn(...args)) as { ok?: boolean; code?: string; error?: string } | undefined;
    if (r && r.ok === false) kod = r.code ?? "INTERNAL";
  } catch (e) {
    const x = e as { code?: string; digest?: string };
    kod = x.digest?.startsWith("NEXT_REDIRECT") ? "OK" : x.digest?.includes("404") ? "NOT_FOUND" : (x.code ?? "INTERNAL");
  }
  return { red: ["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND"].includes(kod), kod };
}
