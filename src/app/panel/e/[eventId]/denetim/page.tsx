import { AuditView } from "@/components/audit-view";
import { requirePanelRole } from "@/modules/panel/context";

export const metadata = { title: "Denetim kaydı" };

export default async function EventAuditPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  return <AuditView eventId={eventId} base={`/panel/e/${eventId}/denetim`} search={await searchParams} />;
}
