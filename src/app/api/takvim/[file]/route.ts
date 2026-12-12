import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { enforce } from "@/lib/rate-limit";
import { buildIcs, calendarSig } from "@/modules/camp/logic";

/**
 * Takvim aboneliği (.ics). Takvim uygulamaları çerez göndermediği için bağlantı kullanıcıya özel HMAC imzası taşır:
 * /api/takvim/<etkinlik>.<kullanıcı>.<imza>.ics — imza tahmin edilemez; rol düşerse takvim boş döner.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = /^([a-z0-9]{10,40})\.([a-z0-9]{10,40})\.([A-Za-z0-9_-]{32})\.ics$/.exec(file);
  if (!m) return new NextResponse("Bulunamadı", { status: 404 });
  const [, eventId, userId, sig] = m;
  if (!safeEqual(sig, calendarSig(userId, eventId, env.APP_SECRET))) return new NextResponse("Bulunamadı", { status: 404 });
  try {
    await enforce(`ics:${userId}`, 60, 3600);
  } catch {
    return new NextResponse("Çok fazla istek", { status: 429 });
  }
  const [event, roles, staffOf] = await Promise.all([
    db.event.findUnique({ where: { id: eventId }, select: { name: true } }),
    db.eventRoleAssignment.findMany({ where: { eventId, userId, revokedAt: null }, select: { role: true } }),
    db.trainingStaff.findMany({ where: { userId, training: { eventId } }, select: { trainingId: true } }),
  ]);
  if (!event) return new NextResponse("Bulunamadı", { status: 404 });
  const r = roles.map((x) => x.role);
  const all = r.includes("ORGANIZER") || r.includes("PARTICIPANT");
  const mine = new Set(staffOf.map((s) => s.trainingId));
  const trainings = r.length
    ? await db.training.findMany({ where: { eventId, ...(all ? {} : { id: { in: [...mine] } }) }, orderBy: { startsAt: "asc" } })
    : [];
  const ics = buildIcs({ name: `${event.name} · Eğitim programı` }, trainings.map((t) => ({
    uid: `${t.id}@gamejam`, title: t.title, description: t.description, location: t.location, startsAt: t.startsAt, endsAt: t.endsAt,
    cancelled: t.status === "CANCELLED", url: `${env.APP_URL}/panel/e/${eventId}/egitim/${t.id}`, updatedAt: t.updatedAt,
  })));
  return new NextResponse(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `inline; filename="program.ics"`, "Cache-Control": "private, max-age=300" } });
}
