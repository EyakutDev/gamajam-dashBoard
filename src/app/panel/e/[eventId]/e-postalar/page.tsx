import type { EmailStatus } from "@prisma/client";
import Link from "next/link";
import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listEmails } from "@/modules/notify/manage";
import { retryAllFailedAction, retryEmailAction } from "@/modules/notify/actions";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge, type Tone } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";

export const metadata = { title: "E-posta kutusu" };
const ST: Record<EmailStatus, [string, Tone]> = { PENDING: ["Kuyrukta", "neutral"], SENDING: ["Gönderiliyor", "info"], SENT: ["Gönderildi", "pine"], FAILED: ["Başarısız", "danger"] };

export default async function EmailsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ durum?: string; sayfa?: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const sp = await searchParams;
  const status = sp.durum && sp.durum in ST ? (sp.durum as EmailStatus) : undefined;
  const page = Math.max(1, Number(sp.sayfa) || 1);
  const { items, total, counts } = await listEmails(eventId, status, page);
  const B = `/panel/e/${eventId}/e-postalar`;
  return (
    <>
      <PageHeader
        eyebrow="İletişim"
        title="E-posta kutusu"
        description="Tüm e-postalar önce kuyruğa yazılır, sonra gönderilir. Başarısız gönderimler artan aralıklarla otomatik yeniden denenir; e-posta hatası hiçbir işlemi geri almaz."
        actions={counts.FAILED ? <ActionForm action={retryAllFailedAction.bind(null, eventId)}><SubmitButton size="sm" variant="outline">Başarısızların hepsini yeniden dene</SubmitButton></ActionForm> : null}
      />
      <nav aria-label="Durum filtresi" className="mb-4 flex flex-wrap gap-2">
        <Link href={B} className={cn("rounded-full border-2 border-ink px-3 py-1 text-sm", !status && "bg-ink text-bg")}>Tümü</Link>
        {(Object.keys(ST) as EmailStatus[]).map((s) => (
          <Link key={s} href={`${B}?durum=${s}`} className={cn("rounded-full border-2 border-ink px-3 py-1 text-sm", status === s && "bg-ink text-bg")}>{ST[s][0]} ({counts[s] ?? 0})</Link>
        ))}
      </nav>
      {items.length === 0 ? <EmptyState title="E-posta yok" /> : (
        <Table caption="E-postalar">
          <thead><tr><Th>Alıcı</Th><Th>Konu</Th><Th>Durum</Th><Th>Deneme</Th><Th>Zaman</Th><Th /></tr></thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.id}>
                <Td className="font-mono text-xs">{m.to}</Td>
                <Td>{m.subject}<div className="font-mono text-[11px] text-muted">{m.templateKey}</div></Td>
                <Td><Badge tone={ST[m.status][1]}>{ST[m.status][0]}</Badge>{m.lastError && <div className={cn("max-w-56 truncate text-xs", m.status === "SENT" ? "text-muted" : "text-danger")} title={m.lastError}>{m.lastError}</div>}</Td>
                <Td className="font-mono">{m.attempts}</Td>
                <Td className="text-xs">{m.sentAt ? `Gönderim: ${formatDate(m.sentAt, true)}` : `Oluşturma: ${formatDate(m.createdAt, true)}`}{m.status === "FAILED" && <div className="text-muted">Sonraki: {formatDate(m.nextAttemptAt, true)}</div>}</Td>
                <Td>{m.status !== "SENT" && <ActionForm action={retryEmailAction.bind(null, eventId, m.id)}><SubmitButton size="sm" variant="ghost">Şimdi dene</SubmitButton></ActionForm>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={30} total={total} href={(p) => `${B}?${new URLSearchParams({ ...(status && { durum: status }), sayfa: String(p) })}`} />
    </>
  );
}
