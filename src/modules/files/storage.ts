import "server-only";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileVisibility } from "@prisma/client";
import { env } from "@/lib/env";
import { hmac, safeEqual } from "@/lib/crypto";

/**
 * Depolama soyutlaması. Üretimde S3 uyumlu (Cloudflare R2), yerelde/testte disk sürücüsü.
 * Özel (PRIVATE) dosyalara yalnızca kısa süreli imzalı bağlantıyla erişilir;
 * genel (PUBLIC) dosyalar ana siteden FARKLI bir origin'den sunulur.
 */
const useS3 = Boolean(env.S3_ENDPOINT && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
const LOCAL_ROOT = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.LOCAL_STORAGE_DIR);

let s3: S3Client | null = null;
function client() {
  s3 ??= new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: true,
    // Varsayılan ayar imzalı adrese boş gövdenin sağlama toplamını yazar; bunu denetleyen depolar yüklemeyi reddedebilir
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  });
  return s3;
}
const bucket = (v: FileVisibility) => (v === "PUBLIC" ? env.S3_PUBLIC_BUCKET : env.S3_PRIVATE_BUCKET);

function localPath(v: FileVisibility, key: string) {
  const p = path.resolve(LOCAL_ROOT, v.toLowerCase(), key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Geçersiz anahtar");
  return p;
}

const localSig = (op: string, key: string, exp: number, extra = "") => hmac(`${op}|${key}|${exp}|${extra}`);

/**
 * Tarayıcının doğrudan yükleyeceği imzalı PUT adresi (Vercel'in gövde sınırını aşmak için).
 * Boyut ve tür imzaya girer, başka değerle yüklenemez. "If-None-Match: *" sayesinde adres tek kullanımlıktır:
 * denetimden geçen dosya, süresi dolmamış aynı adresle sonradan değiştirilemez.
 */
export async function presignPut(v: FileVisibility, key: string, contentType: string, size: number): Promise<{ url: string; headers: Record<string, string> }> {
  if (useS3) {
    const url = await getSignedUrl(client(), new PutObjectCommand({ Bucket: bucket(v), Key: key, ContentType: contentType, ContentLength: size, IfNoneMatch: "*" }), {
      expiresIn: 600,
      signableHeaders: new Set(["host", "content-length", "content-type", "if-none-match"]),
    });
    return { url, headers: { "Content-Type": contentType, "If-None-Match": "*" } };
  }
  const exp = Date.now() + 600_000;
  const qs = new URLSearchParams({ v, key, exp: String(exp), size: String(size), sig: localSig("put", key, exp, `${v}|${size}`) });
  return { url: `/api/files/local?${qs}`, headers: { "Content-Type": contentType } };
}

/** Özel dosya için kısa süreli indirme bağlantısı. */
export async function presignGet(v: FileVisibility, key: string, downloadName?: string, ttlSec = 120) {
  if (v === "PUBLIC") return publicUrl(key);
  if (useS3) {
    return getSignedUrl(
      client(),
      new GetObjectCommand({ Bucket: bucket(v), Key: key, ResponseContentDisposition: downloadName ? `inline; filename="${downloadName}"` : undefined }),
      { expiresIn: ttlSec },
    );
  }
  const exp = Date.now() + ttlSec * 1000;
  const qs = new URLSearchParams({ v, key, exp: String(exp), sig: localSig("get", key, exp, v) });
  return `/api/files/local?${qs}`;
}

export function publicUrl(key: string) {
  if (useS3) return `${env.PUBLIC_FILES_URL.replace(/\/$/, "")}/${key}`;
  return `/api/files/public/${key}`;
}

/** HTML5 oyun dosyaları: ana siteden AYRI origin (çerez ve DOM paylaşılmaz). */
export function gamesUrl(key: string) {
  const base = env.GAMES_ORIGIN.replace(/\/$/, "");
  return useS3 ? `${base}/${key}` : `${base}/api/files/public/${key}`;
}

export async function head(v: FileVisibility, key: string): Promise<{ size: number } | null> {
  try {
    if (useS3) {
      const r = await client().send(new HeadObjectCommand({ Bucket: bucket(v), Key: key }));
      return { size: Number(r.ContentLength ?? 0) };
    }
    const s = await stat(localPath(v, key));
    return { size: s.size };
  } catch {
    return null;
  }
}

/** İlk N baytı okur (magic byte tespiti için). */
export async function readHead(v: FileVisibility, key: string, bytes = 4100): Promise<Uint8Array> {
  if (useS3) {
    const r = await client().send(new GetObjectCommand({ Bucket: bucket(v), Key: key, Range: `bytes=0-${bytes - 1}` }));
    return new Uint8Array(await r.Body!.transformToByteArray());
  }
  const buf = await readFile(localPath(v, key));
  return new Uint8Array(buf.subarray(0, bytes));
}

export async function readAll(v: FileVisibility, key: string): Promise<Uint8Array> {
  if (useS3) {
    const r = await client().send(new GetObjectCommand({ Bucket: bucket(v), Key: key }));
    return new Uint8Array(await r.Body!.transformToByteArray());
  }
  return new Uint8Array(await readFile(localPath(v, key)));
}

export async function putObject(v: FileVisibility, key: string, body: Uint8Array, contentType: string, cacheControl?: string) {
  if (useS3) {
    await client().send(new PutObjectCommand({ Bucket: bucket(v), Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }));
    return;
  }
  const p = localPath(v, key);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, body);
}

/** Fotoğrafın iki sürümü yan yana durur: büyük (kayıttaki anahtar) ve küçük. */
export const LARGE = "l.webp";
export const thumbKey = (key: string) => (key.endsWith(`/${LARGE}`) ? key.replace(/l\.webp$/, "t.webp") : key);

/** Dosyayı, varsa küçük sürümüyle birlikte siler. */
export async function deleteObject(v: FileVisibility, key: string) {
  for (const k of new Set([key, thumbKey(key)])) await deleteOne(v, k);
}
async function deleteOne(v: FileVisibility, key: string) {
  if (useS3) await client().send(new DeleteObjectCommand({ Bucket: bucket(v), Key: key }));
  else await rm(localPath(v, key), { force: true });
}

/* ── Yerel sürücü yardımcıları (yalnızca S3 yapılandırılmamışken kullanılır) ── */
export const localDriver = {
  enabled: !useS3,
  verify(op: "put" | "get", q: URLSearchParams) {
    const v = q.get("v") as FileVisibility, key = q.get("key") ?? "", exp = Number(q.get("exp")), sig = q.get("sig") ?? "";
    if (!key || !exp || exp < Date.now()) return null;
    const extra = op === "put" ? `${v}|${q.get("size")}` : v;
    if (!safeEqual(sig, localSig(op, key, exp, extra))) return null;
    return { v, key, size: Number(q.get("size")) };
  },
  path: localPath,
};
