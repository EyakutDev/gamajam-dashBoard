import type { FilePurpose, FileVisibility } from "@prisma/client";

/**
 * Yükleme kuralları: amaç başına izinli türler (içerikten/magic byte'tan tespit edilen),
 * azami boyut ve görünürlük. Dosya adı ya da istemcinin bildirdiği MIME türüne güvenilmez.
 */
export type PurposeRule = { visibility: FileVisibility; maxMb: number; mimes: string[]; label: string };

const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export const FILE_RULES: Record<FilePurpose, PurposeRule> = {
  TRANSCRIPT: { visibility: "PRIVATE", maxMb: 10, mimes: ["application/pdf"], label: "Transkript (PDF)" },
  AVATAR: { visibility: "PUBLIC", maxMb: 2, mimes: IMG, label: "Profil fotoğrafı" },
  MATERIAL: { visibility: "PRIVATE", maxMb: 50, mimes: ["application/pdf", "application/zip", ...IMG, "video/mp4"], label: "Eğitim materyali" },
  GAME_BUILD: { visibility: "PRIVATE", maxMb: 200, mimes: ["application/zip"], label: "Oyun dosyası (ZIP)" },
  GAME_COVER: { visibility: "PUBLIC", maxMb: 5, mimes: IMG, label: "Kapak görseli" },
  GAME_SCREENSHOT: { visibility: "PUBLIC", maxMb: 5, mimes: IMG, label: "Ekran görüntüsü" },
  MEDIA: { visibility: "PRIVATE", maxMb: 50, mimes: ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"], label: "Fotoğraf ya da video" },
  EVENT_ASSET: { visibility: "PUBLIC", maxMb: 5, mimes: IMG, label: "Etkinlik görseli" },
  TEAM_LOGO: { visibility: "PUBLIC", maxMb: 2, mimes: IMG, label: "Takım logosu" },
};

/** Etkinlik fotoğrafında üst sınır (video için MEDIA.maxMb geçerlidir) */
export const MEDIA_IMAGE_MB = 15;

/** Güvenli dosya adı: yalnızca harf/rakam/.-_ ; yol ayırıcıları ve gizli dosya önekleri atılır. */
export function safeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "dosya";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(-100);
  return cleaned || "dosya";
}

/** HTML5 oyun arşivinden çıkarılmasına izin verilen uzantılar ve içerik türleri. */
export const GAME_ASSET_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", wasm: "application/wasm", data: "application/octet-stream",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2", txt: "text/plain; charset=utf-8", xml: "application/xml",
  unityweb: "application/octet-stream", br: "application/octet-stream", gz: "application/octet-stream", pck: "application/octet-stream", mem: "application/octet-stream",
};
