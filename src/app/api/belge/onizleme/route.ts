import type { NextRequest } from "next/server";
import { notFound } from "@/lib/errors";
import { KINDS } from "@/modules/certificates/logic";
import { previewData } from "@/modules/certificates/service";
import { pdfResponse } from "@/modules/certificates/response";

export async function GET(req: NextRequest) {
  const kind = KINDS.find((k) => k === req.nextUrl.searchParams.get("tur"));
  const eventId = req.nextUrl.searchParams.get("etkinlik") ?? "";
  return pdfResponse(async () => {
    if (!kind) throw notFound("Bilinmeyen belge türü.");
    return previewData(eventId, kind);
  }, false);
}
