import "server-only";
import { NextResponse } from "next/server";
import { toSafeError } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { renderCertificate, type CertificatePdf } from "./pdf";

export async function pdfResponse(load: () => Promise<CertificatePdf>, download: boolean) {
  try {
    const d = await load();
    const bytes = await renderCertificate(d);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${slugify(`${d.title} ${d.holderName}`) || "belge"}.pdf"`,
      },
    });
  } catch (e) {
    const err = toSafeError(e);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
