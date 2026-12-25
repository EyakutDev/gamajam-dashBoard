import { NextResponse, type NextRequest } from "next/server";
import { toSafeError } from "@/lib/errors";
import { auditFilterSchema, exportAudit } from "@/modules/audit/service";
import { toCsv, toXlsx } from "@/modules/export/format";

/** eventId verilmezse tüm kayıtlar istenmiş olur ve yalnızca sistem yöneticisi alabilir. */
export async function GET(req: NextRequest) {
  try {
    const q = Object.fromEntries([...req.nextUrl.searchParams].filter(([, v]) => v !== ""));
    const csv = q.format === "csv";
    const { rows, cols } = await exportAudit(q.eventId ?? null, auditFilterSchema.parse(q), csv ? "csv" : "xlsx");
    const body = csv ? toCsv(rows, cols) : new Uint8Array(await toXlsx("Denetim kaydı", rows, cols));
    return new NextResponse(body, { headers: { "Content-Type": csv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="denetim-kaydi-${new Date().toISOString().slice(0, 10)}.${csv ? "csv" : "xlsx"}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    const err = toSafeError(e);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
}
