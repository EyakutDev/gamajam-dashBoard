import { NextResponse, type NextRequest } from "next/server";
import { toSafeError } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { runExport } from "@/modules/export/registry";
import { toCsv, toXlsx } from "@/modules/export/format";

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const eventId = req.nextUrl.searchParams.get("eventId") ?? "";
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  try {
    const d = await runExport(kind, eventId);
    const name = `${slugify(d.sheet)}-${new Date().toISOString().slice(0, 10)}`;
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (format === "csv") {
      return new NextResponse(toCsv(d.rows as never[], d.cols), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
    }
    const buf = await toXlsx(d.sheet, d.rows as never[], d.cols);
    return new NextResponse(new Uint8Array(buf), { headers: { ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
  } catch (e) {
    const err = toSafeError(e);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
