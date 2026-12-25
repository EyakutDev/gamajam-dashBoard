import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notFound, rule } from "@/lib/errors";
import { requireAdmin } from "@/modules/auth/session";
import { removeMedia } from "@/modules/media/service";
import { deleteObject } from "@/modules/files/storage";
import { RETENTION as R } from "./policy";

const DAY = 864e5;
const BATCH = 200;

/** Tamamlanmış ve bitişinin üzerinden en az `days` gün geçmiş etkinlikler. */
function endedBefore(now: Date, days: number): Prisma.EventWhereInput {
  const lt = new Date(now.getTime() - days * DAY);
  return {
    AND: [{ OR: [{ status: "ARCHIVED" }, { phase: "COMPLETED" }] }],
    OR: [{ resultsAt: { lt } }, { resultsAt: null, jamEnd: { lt } }, { resultsAt: null, jamEnd: null, archivedAt: { lt } }],
  };
}

/** Önce depodaki dosya, sonra kaydı silinir: yarıda kalırsa bir sonraki çalışmada yeniden denenir. */
async function removeFiles(where: Prisma.FileObjectWhereInput) {
  const files = await db.fileObject.findMany({ where, take: BATCH, select: { id: true, key: true, visibility: true } });
  let n = 0;
  for (const f of files) {
    try {
      await deleteObject(f.visibility, f.key);
      await db.fileObject.delete({ where: { id: f.id } });
      n++;
    } catch (e) {
      console.error("[retention] dosya silinemedi", f.id, e instanceof Error ? e.name : "");
    }
  }
  return n;
}

/** Kişiyi tanıtan her şey gider; kategori, sınıf, bölüm, durum ve puan istatistik için kalır. */
async function anonymizeApplications(tx: Prisma.TransactionClient, ids: string[]) {
  for (const id of ids)
    await tx.application.update({
      where: { id },
      data: {
        email: `silindi-${id}@anonim.invalid`, studentNo: `silindi-${id}`, firstName: "Silinmiş", lastName: "Başvuru", phone: "", gpa: 0,
        githubUsername: null, portfolioUrl: null, experience: null, technologies: null, motivation: null, manualReason: null,
        extra: {}, userId: null, anonymizedAt: new Date(),
      },
    });
  await tx.authToken.deleteMany({ where: { applicationId: { in: ids } } });
  await tx.applicationReview.updateMany({ where: { applicationId: { in: ids } }, data: { privateNote: null } });
  await tx.auditLog.updateMany({ where: { entityType: "Application", entityId: { in: ids } }, data: { before: Prisma.DbNull, after: Prisma.DbNull, reason: null, ip: null } });
  await tx.emailMessage.deleteMany({ where: { relatedType: { startsWith: "Application" }, relatedId: { in: ids } } });
}

/** Cron: saklama süresi dolan kişisel veriler. İdempotenttir; her çağrıda sınırlı sayıda kayıt işler. */
export async function runRetention(now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const unverified = await db.application.deleteMany({ where: { emailVerifiedAt: null, status: "PENDING_VERIFICATION", createdAt: { lt: ago(R.unverifiedApplicationDays) } } });
  const transcripts = await removeFiles({ transcriptOf: { event: endedBefore(now, R.transcriptDaysAfterEvent) } });
  const orphans = await removeFiles({
    createdAt: { lt: ago(R.orphanUploadDays) },
    OR: [{ purpose: "TRANSCRIPT", transcriptOf: null }, { purpose: "MEDIA", media: null }, { status: { in: ["PENDING", "REJECTED"] }, transcriptOf: null, material: null, gameCover: null, gameBuild: null, screenshot: null, media: null }],
  });
  const old = await db.application.findMany({ where: { anonymizedAt: null, transcriptFileId: null, event: endedBefore(now, R.applicationDaysAfterEvent) }, take: BATCH, select: { id: true } });
  if (old.length) await db.$transaction((tx) => anonymizeApplications(tx, old.map((a) => a.id)), { timeout: 30_000 });
  const [emails, votes, github, ips] = await Promise.all([
    db.emailMessage.deleteMany({ where: { createdAt: { lt: ago(R.emailDays) } } }),
    db.publicVote.updateMany({ where: { ipHash: { not: null }, createdAt: { lt: ago(R.voteIpDays) } }, data: { ipHash: null } }),
    db.githubProfileCache.deleteMany({ where: { fetchedAt: { lt: ago(R.githubCacheDays) } } }),
    db.auditLog.updateMany({ where: { ip: { not: null }, createdAt: { lt: ago(R.auditIpDays) } }, data: { ip: null } }),
  ]);
  const out = { unverified: unverified.count, transcripts, orphans, applications: old.length, emails: emails.count, votes: votes.count, github: github.count, ips: ips.count };
  if (Object.values(out).some(Boolean)) await audit({ actorId: null, action: "privacy.retention", entityType: "System", after: out });
  return out;
}

/**
 * Kişinin silme talebi: hesap kapatılır, adı ve iletişim bilgileri her yerden kalkar. Satırın kendisi kalır;
 * böylece takım, puan ve ödeme kayıtlarının bütünlüğü (arşiv dahil) bozulmaz.
 */
export async function eraseUser(userId: string, reason: string) {
  const admin = await requireAdmin();
  if (userId === admin.id) throw rule("Kendi hesabınızı silemezsiniz.");
  const u = await db.user.findUnique({ where: { id: userId }, include: { applications: { select: { id: true, transcriptFileId: true } } } });
  if (!u) throw notFound("Kullanıcı bulunamadı.");
  if (u.systemRole === "ADMIN") throw rule("Önce yöneticilik yetkisini kaldırın.");
  const files = [...u.applications.map((a) => a.transcriptFileId), u.avatarFileId].filter((x): x is string => !!x);
  await db.$transaction(async (tx) => {
    await anonymizeApplications(tx, u.applications.map((a) => a.id));
    await tx.user.update({
      where: { id: userId },
      data: { email: `silindi-${userId}@anonim.invalid`, firstName: "Silinmiş", lastName: "Kullanıcı", phone: null, studentNo: null, githubUsername: null, bio: null, avatarFileId: null, passwordHash: null, isActive: false },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.authToken.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.emailMessage.deleteMany({ where: { to: u.email } });
    await tx.publicVote.updateMany({ where: { userId }, data: { ipHash: null } });
    await tx.mediaTag.deleteMany({ where: { userId } });
    await tx.mediaComment.deleteMany({ where: { userId } });
    await tx.mediaLike.deleteMany({ where: { userId } });
    await tx.mediaReport.updateMany({ where: { reporterId: userId }, data: { reason: "(silindi)" } });
    await tx.certificate.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokedById: admin.id, revokeReason: "Kişinin talebiyle silindi", activeKey: null } });
    await tx.certificate.updateMany({ where: { userId }, data: { holderName: "Silinmiş Kullanıcı", body: "Belge sahibinin talebiyle içeriği silindi." } });
    await tx.auditLog.updateMany({ where: { OR: [{ actorId: userId }, { entityType: "User", entityId: userId }] }, data: { ip: null } });
    await tx.auditLog.updateMany({ where: { entityType: "User", entityId: userId }, data: { before: Prisma.DbNull, after: Prisma.DbNull } });
    // Gerekçe serbest metindir; kişinin adını ya da sağlık mazeretini içerebilir
    await tx.auditLog.updateMany({ where: { reason: { not: null }, OR: [{ entityType: { in: ["User", "TeamMember"] }, entityId: userId }, { entityType: "Attendance", entityId: { endsWith: `:${userId}` } }] }, data: { reason: null } });
    await audit({ actorId: admin.id, action: "user.erase", entityType: "User", entityId: userId, reason }, tx);
  }, { timeout: 30_000 });
  await removeFiles({ id: { in: files } });
  await removeMedia(await db.mediaItem.findMany({ where: { uploaderId: userId }, select: { id: true, fileId: true } }));
}
