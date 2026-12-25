import type { Metadata } from "next";
import QRCode from "qrcode";
import { env } from "@/lib/env";
import { getPanelEvent } from "@/modules/panel/context";
import { wallItems } from "@/modules/media/service";
import { EventThemeScope } from "@/components/event-theme";
import { MediaWall } from "@/components/media/wall";

export const metadata: Metadata = { title: "Canlı paylaşım duvarı", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Salondaki büyük ekran. Etkinlikte görevi olan biri kendi oturumuyla açar; karekod paylaşma sayfasına götürür. */
export default async function WallPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await getPanelEvent(eventId);
  const [items, qr] = await Promise.all([wallItems(eventId), QRCode.toString(`${env.APP_URL}/panel/e/${eventId}/galeri/paylas`, { type: "svg", margin: 2 })]);
  return <EventThemeScope theme={event.activeTheme}><main id="icerik"><MediaWall eventId={eventId} name={event.name} initial={items} qr={qr} /></main></EventThemeScope>;
}
