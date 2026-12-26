import { NextResponse, type NextRequest } from "next/server";
import { toSafeError } from "@/lib/errors";
import { quickSearch } from "@/modules/search/service";

/** Hızlı arama: ?q=metin&e=bulunulan etkinlik. Yalnızca kişinin açabildiği sayfalar döner. */
export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    return NextResponse.json({ items: await quickSearch(p.get("q") ?? "", p.get("e") ?? undefined) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    const err = toSafeError(e);
    return NextResponse.json({ error: err.message }, { status: err.status, headers: { "Cache-Control": "no-store" } });
  }
}
