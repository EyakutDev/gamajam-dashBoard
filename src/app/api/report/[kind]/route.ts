import { NextResponse, type NextRequest } from "next/server";
import { notFound, toSafeError } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { isReportKind } from "@/modules/reports/model";
import { exportReport, filterSchema } from "@/modules/reports/service";
import { reportPdf, reportXlsx, sectionCsv } from "@/modules/reports/files";

const TYPE = { pdf: "application/pdf", csv: "text/csv; charset=utf-8", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/** Ekrandaki raporun aynısı: PDF ve Excel tüm bölümleri, CSV tek bölümü (?bolumId=) içerir. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await params;
    const q = Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v !== ""));
    if (!isReportKind(kind)) throw notFound("Bilinmeyen rapor.");
    const format = q.format === "pdf" || q.format === "csv" ? q.format : "xlsx";
    const r = await exportReport(q.eventId ?? "", kind, filterSchema.parse(q), format);
    const section = format === "csv" ? r.sections.find((s) => s.id === q.bolumId) : undefined;
    if (format === "csv" && !section) throw notFound("Rapor bölümü bulunamadı.");
    const body = section ? sectionCsv(section) : new Uint8Array(format === "pdf" ? await reportPdf(r) : await reportXlsx(r));
    const name = slugify(`${r.title} ${section?.title ?? ""} ${r.eventName}`);
    return new NextResponse(body as BodyInit, { headers: { "Content-Type": TYPE[format], "Content-Disposition": `attachment; filename="${name}.${format}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    const err = toSafeError(e);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
