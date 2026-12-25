import type { NextConfig } from "next";

const gamesOrigin = new URL(process.env.GAMES_ORIGIN ?? "http://localhost:9000").origin;
const filesUrl = process.env.PUBLIC_FILES_URL ?? "http://localhost:9000";
const filesOrigin = new URL(filesUrl).origin;
// Özel dosyalar (etkinlik fotoğrafları) kısa süreli imzalı adresle doğrudan depodan gelir
const s3Origin = new URL(process.env.S3_ENDPOINT ?? filesUrl).origin;
const isDev = process.env.NODE_ENV !== "production";

/**
 * Güvenlik başlıkları (OWASP Secure Headers). HTML5 oyunlar yalnızca GAMES_ORIGIN'den iframe ile yüklenir;
 * ana site hiçbir sitede iframe içine alınamaz (clickjacking).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${filesOrigin} ${s3Origin} https://avatars.githubusercontent.com`,
  `media-src 'self' ${filesOrigin} ${s3Origin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${filesOrigin} ${s3Origin}`,
  `frame-src ${gamesOrigin} https://www.youtube-nocookie.com`,
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  // Üretim derlemesi yerelde http ile çalıştırıldığında tarayıcı yönlendirmeleri https'e yükseltip görselleri kırar
  ...(isDev || process.env.APP_URL?.startsWith("http://") ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "sharp"],
  // Belge PDF'inin yazı tipleri çalışma anında diskten okunur; sunucusuz pakete eklenmeli
  outputFileTracingIncludes: { "/api/belge/**": ["./src/assets/fonts/*.ttf"], "/api/report/**": ["./src/assets/fonts/*.ttf"] },
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  async headers() {
    // Yerel sürücüde HTML5 oyunlar uygulama üzerinden (ayrı host adıyla) sunulur; bu yolun kendi CSP'si vardır
    return [{ source: "/((?!api/files/public/games/).*)", headers: securityHeaders }];
  },
};

export default nextConfig;
