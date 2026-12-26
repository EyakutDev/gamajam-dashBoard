import { NextResponse, type NextRequest } from "next/server";

/**
 * CSRF savunması: durum değiştiren API isteklerinde Origin başlığı kendi sitemizle eşleşmeli.
 * (Server Actions için Next.js aynı kontrolü kendisi yapar; oturum çerezi SameSite=Lax'tır.)
 * Cron ve dış webhook uçları kendi gizli anahtarlarıyla doğrulanır.
 */
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const EXEMPT = ["/api/cron"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") && !SAFE.has(req.method) && !EXEMPT.some((p) => pathname.startsWith(p))) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    // "null" ya da bozuk Origin da reddedilir (URL.canParse olmadan 500 dönerdi)
    if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) {
      return NextResponse.json({ error: "Geçersiz istek kaynağı." }, { status: 403 });
    }
  }
  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*"] };
