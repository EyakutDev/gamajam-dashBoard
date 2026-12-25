import { NextResponse, type NextRequest } from "next/server";
import { AppError } from "@/lib/errors";
import { mediaFileUrl } from "@/modules/media/service";

export const dynamic = "force-dynamic";

/** Fotoğraf/video: yetki denetlenir, sonra kısa süreli imzalı adrese yönlendirilir. ?b=k küçük, ?b=b büyük. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const url = await mediaFileUrl((await params).id, req.nextUrl.searchParams.get("b") === "k" ? "k" : "b");
    // Göreli konum: ters vekil arkasında da doğru origin'e gider
    return new NextResponse(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[medya]", e);
    return NextResponse.json({ error: "Bulunamadı" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
