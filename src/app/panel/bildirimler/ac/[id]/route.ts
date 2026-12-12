import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/auth/session";

/** Bildirimi açar: okundu olarak işaretler ve bağlantısına yönlendirir (yalnızca site içi göreli bağlantı). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/giris?next=/panel/bildirimler", req.url));
  const n = await db.notification.findFirst({ where: { id, userId: user.id }, select: { id: true, link: true, readAt: true } });
  if (!n) return NextResponse.redirect(new URL("/panel/bildirimler", req.url));
  if (!n.readAt) await db.notification.update({ where: { id: n.id }, data: { readAt: new Date() } });
  const safe = n.link && /^\/(?![/\\])[^\s]*$/.test(n.link) ? n.link : "/panel/bildirimler";
  return NextResponse.redirect(new URL(safe, req.url));
}
