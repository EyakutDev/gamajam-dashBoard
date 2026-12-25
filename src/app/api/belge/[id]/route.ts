import type { NextRequest } from "next/server";
import { pdfData } from "@/modules/certificates/service";
import { pdfResponse } from "@/modules/certificates/response";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pdfResponse(() => pdfData(id), req.nextUrl.searchParams.get("indir") === "1");
}
