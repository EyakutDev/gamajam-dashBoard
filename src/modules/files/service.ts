import "server-only";
import type { FilePurpose } from "@prisma/client";
import { cookies } from "next/headers";
import { fileTypeFromBuffer } from "file-type";
import { unzipSync } from "fflate";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/crypto";
import { enforce } from "@/lib/rate-limit";
import { forbidden, notFound, rule } from "@/lib/errors";
import { requestMeta } from "@/lib/request";
import { getCurrentUser } from "@/modules/auth/session";
import { readSettings } from "@/modules/events/settings";
import { FILE_RULES, MEDIA_IMAGE_MB, safeFileName } from "./policy";
import * as storage from "./storage";

const NONCE_COOKIE = "gj_upl";
const ANON_PURPOSES: FilePurpose[] = ["TRANSCRIPT"];

async function uploadNonce(create: boolean) {
  const jar = await cookies();
  let v = jar.get(NONCE_COOKIE)?.value;
  if (!v && create) {
    v = randomToken(24);
    jar.set(NONCE_COOKIE, v, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return v ? sha256(v) : null;
}

export const requestUploadSchema = z.object({
  purpose: z.enum(["TRANSCRIPT", "AVATAR", "MATERIAL", "GAME_BUILD", "GAME_COVER", "GAME_SCREENSHOT", "MEDIA", "EVENT_ASSET", "TEAM_LOGO"]),
  name: z.string().min(1).max(255),
  size: z.number().int().positive(),
  contentType: z.string().max(100),
  eventId: z.string().optional(),
});

/** 1. adım: yükleme yeri ayır. Boyut, tür, kota ve hız sınırı burada kontrol edilir. */
export async function requestUpload(input: z.infer<typeof requestUploadSchema>) {
  const r = FILE_RULES[input.purpose];
  const user = await getCurrentUser();
  const { ip } = await requestMeta();
  let nonce: string | null = null;
  if (!user) {
    if (!ANON_PURPOSES.includes(input.purpose)) throw forbidden("Dosya yüklemek için giriş yapmalısınız.");
    await enforce(`upload:anon:${ip}`, 600, 3600); // kampüs tek IP’den çıkabilir
    nonce = await uploadNonce(true);
  } else {
    await enforce(`upload:user:${user.id}`, 120, 3600);
  }

  let maxMb = r.maxMb;
  let quotaMb = 300;
  if (input.eventId) {
    const ev = await db.event.findUnique({ where: { id: input.eventId }, select: { settings: true } });
    if (ev) {
      const s = readSettings(ev.settings);
      quotaMb = s.storage.userQuotaMb;
      if (input.purpose === "GAME_BUILD") maxMb = Math.min(maxMb, s.jam.maxBuildSizeMb) || maxMb;
    }
  }
  if (input.purpose === "MEDIA" && input.contentType.startsWith("image/")) maxMb = MEDIA_IMAGE_MB;
  if (input.size > maxMb * 1024 * 1024) throw rule(`Dosya en fazla ${maxMb} MB olabilir.`);
  if (!r.mimes.includes(input.contentType)) throw rule(`İzin verilen türler: ${r.mimes.map((m) => m.split("/")[1]).join(", ")}.`);

  if (user) {
    const used = await db.fileObject.aggregate({ where: { ownerId: user.id, status: { not: "REJECTED" } }, _sum: { size: true } });
    if ((used._sum.size ?? 0) + input.size > quotaMb * 1024 * 1024) throw rule(`Depolama kotanız (${quotaMb} MB) doldu.`);
  }

  const name = safeFileName(input.name);
  const key = `${input.purpose.toLowerCase()}/${new Date().getUTCFullYear()}/${randomToken(12)}/${name}`;
  const file = await db.fileObject.create({
    data: { key, visibility: r.visibility, purpose: input.purpose, originalName: name, mimeType: input.contentType, size: input.size, ownerId: user?.id ?? null, uploadNonce: nonce, eventId: input.eventId ?? null },
  });
  const put = await storage.presignPut(r.visibility, key, input.contentType, input.size);
  return { fileId: file.id, ...put };
}

async function assertUploader(fileId: string) {
  const file = await db.fileObject.findUnique({ where: { id: fileId } });
  if (!file) throw notFound("Dosya bulunamadı.");
  const user = await getCurrentUser();
  const nonce = await uploadNonce(false);
  const mine = (user && file.ownerId === user.id) || (!file.ownerId && nonce && file.uploadNonce === nonce);
  if (!mine) throw forbidden();
  return file;
}

const PDF_DANGEROUS = [/\/JavaScript/, /\/JS\s*[(<]/, /\/Launch/, /\/EmbeddedFile/, /\/RichMedia/, /\/OpenAction[\s\S]{0,200}\/JS/];

/**
 * 2. adım: yüklenen dosyayı doğrula. Tür, uzantıya değil İÇERİĞE (magic byte) bakılarak tespit edilir.
 * PDF'lerde betik/gömülü dosya, ZIP'lerde yol aşımı ve sıkıştırma bombası kontrol edilir (kabul testi 19).
 */
export async function finalizeUpload(fileId: string) {
  const file = await assertUploader(fileId);
  if (file.status !== "PENDING") return file;
  const rules = FILE_RULES[file.purpose];
  const reject = async (reason: string) => {
    await db.fileObject.update({ where: { id: file.id }, data: { status: "REJECTED", rejectReason: reason } });
    await audit({ actorId: file.ownerId, eventId: file.eventId, action: "file.rejected", entityType: "FileObject", entityId: file.id, reason });
    throw rule(`Dosya reddedildi: ${reason}`);
  };

  const h = await storage.head(file.visibility, file.key);
  if (!h) throw rule("Dosya yüklenmemiş görünüyor, tekrar deneyin.");
  if (h.size !== file.size || h.size > rules.maxMb * 1024 * 1024) await reject("boyut uyuşmuyor");

  const headBytes = await storage.readHead(file.visibility, file.key);
  const detected = await fileTypeFromBuffer(headBytes);
  if (!detected || !rules.mimes.includes(detected.mime)) await reject(`içerik türü izinli değil (${detected?.mime ?? "bilinmiyor"})`);

  if (file.purpose === "MEDIA" && detected!.mime.startsWith("image/")) {
    if (h.size > MEDIA_IMAGE_MB * 1024 * 1024) await reject(`fotoğraf en fazla ${MEDIA_IMAGE_MB} MB olabilir`);
    const { optimizePhoto } = await import("./images");
    const img = await optimizePhoto(await storage.readAll(file.visibility, file.key)).catch(() => null);
    if (!img) return reject("görsel okunamadı");
    const key = `${file.key.slice(0, file.key.lastIndexOf("/"))}/${storage.LARGE}`;
    await Promise.all([
      storage.putObject(file.visibility, key, img.large, "image/webp"),
      storage.putObject(file.visibility, storage.thumbKey(key), img.thumb, "image/webp"),
    ]);
    const updated = await db.fileObject.update({ where: { id: file.id }, data: { status: "READY", key, mimeType: "image/webp", size: img.large.byteLength + img.thumb.byteLength, width: img.width, height: img.height } });
    // Özgün dosya konum ve cihaz bilgisi taşıyabilir; saklanmaz
    await storage.deleteObject(file.visibility, file.key);
    return updated;
  }

  let checksum: string | null = null;
  if (detected!.mime === "application/pdf" || detected!.mime === "application/zip") {
    const all = await storage.readAll(file.visibility, file.key);
    if (all.byteLength <= 25 * 1024 * 1024) checksum = sha256(Buffer.from(all).toString("base64"));
    if (detected!.mime === "application/pdf") {
      const text = Buffer.from(all).toString("latin1");
      if (PDF_DANGEROUS.some((re) => re.test(text))) await reject("PDF içinde betik veya gömülü dosya var");
    } else {
      const problem = inspectZip(all);
      if (problem) await reject(problem);
    }
  }
  const updated = await db.fileObject.update({ where: { id: file.id }, data: { status: "READY", mimeType: detected!.mime, sha256: checksum } });
  return updated;
}

/** ZIP içeriğini AÇMADAN üst verisinden denetler. */
export function inspectZip(buf: Uint8Array): string | null {
  let total = 0;
  let count = 0;
  let problem: string | null = null;
  try {
    unzipSync(buf, {
      filter(f) {
        count++;
        total += f.originalSize;
        const n = f.name.replace(/\\/g, "/");
        if (n.startsWith("/") || n.split("/").includes("..")) problem = "arşivde geçersiz yol (path traversal)";
        if (f.size > 0 && f.originalSize / f.size > 200 && f.originalSize > 50 * 1024 * 1024) problem = "şüpheli sıkıştırma oranı";
        return false; // hiçbir dosyayı açma
      },
    });
  } catch {
    return "ZIP arşivi okunamadı";
  }
  if (count > 5000) return "arşivde çok fazla dosya var";
  if (total > 1024 * 1024 * 1024) return "açılmış boyut 1 GB'ı aşıyor";
  return problem;
}

/** Dosyanın, bir iş kaydına bağlanmaya uygun ve çağıranın kendisine ait olduğunu doğrular. */
export async function claimFile(fileId: string, purpose: FilePurpose) {
  const file = await assertUploader(fileId);
  if (file.purpose !== purpose) throw rule("Dosya türü bu alan için uygun değil.");
  if (file.status !== "READY") throw rule("Dosya henüz doğrulanmadı.");
  return file;
}

/** Yetki kontrolünü çağıran yapar; burada yalnızca kısa süreli bağlantı üretilir ve erişim kaydedilir. */
export async function signedUrlFor(fileId: string, actorId: string | null, eventId?: string | null) {
  const f = await db.fileObject.findUnique({ where: { id: fileId } });
  if (!f || f.status !== "READY") throw notFound("Dosya bulunamadı.");
  if (f.purpose === "TRANSCRIPT") await audit({ actorId, eventId, action: "file.transcript_view", entityType: "FileObject", entityId: f.id });
  return storage.presignGet(f.visibility, f.key, f.originalName);
}

export function publicFileUrl(key: string) {
  return storage.publicUrl(key);
}
