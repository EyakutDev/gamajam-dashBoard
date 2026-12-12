import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listSupport } from "@/modules/jam/workspace";
import { claimSupportAction, resolveSupportAction } from "@/modules/jam/actions";
import { ActionForm, Field, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Destek masası" };

const ST = { OPEN: ["Açık", "accent"], IN_PROGRESS: ["İlgileniliyor", "info"], RESOLVED: ["Çözüldü", "pine"] } as const;
const FILTERS = [["", "Tümü"], ["OPEN", "Açık"], ["IN_PROGRESS", "İlgilenilen"], ["RESOLVED", "Çözülen"]] as const;

export default async function SupportDesk({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ d?: string }> }) {
  const { eventId } = await params;
  const { d } = await searchParams;
  const { event, user, has } = await requirePanelRole(eventId, "ORGANIZER", "INSTRUCTOR", "ASSISTANT");
  const status = d === "OPEN" || d === "IN_PROGRESS" || d === "RESOLVED" ? d : undefined;
  const list = await listSupport(eventId, status);
  const B = `/panel/e/${eventId}`;
  return (
    <>
      <PageHeader eyebrow={event.name} title="Destek masası" description="Takımların jam sırasında açtığı talepler. Üstlendiğinizde takım bilgilendirilir; yanıtınız takımın çalışma alanında görünür." />
      <nav aria-label="Durum filtresi" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={k ? `${B}/destek?d=${k}` : `${B}/destek`} aria-current={(status ?? "") === k ? "page" : undefined} className="rounded-full border-2 border-ink px-3 py-1 text-sm aria-[current=page]:bg-ink aria-[current=page]:text-bg">{l}</Link>
        ))}
      </nav>
      {!list.length ? <EmptyState title="Talep yok">Şimdilik herkes yolunda.</EmptyState> : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {list.map((s) => (
            <li key={s.id}>
              <Card className={s.status === "OPEN" ? "border-accent" : undefined}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-heading text-lg font-extrabold">{s.title}</p>
                  <Badge tone={ST[s.status][1]}>{ST[s.status][0]}</Badge>
                </div>
                <p className="text-sm text-muted">
                  {has("ORGANIZER") ? <Link className="underline" href={`${B}/takim?t=${s.team.id}#destek`}>{s.team.name}</Link> : s.team.name} · {fullName(s.requester)} · {formatDate(s.createdAt, true)}
                  {s.assignee && <> · üstlenen: {s.assignee.id === user.id ? "siz" : fullName(s.assignee)}</>}
                </p>
                <p className="mt-2 whitespace-pre-line">{s.body}</p>
                {s.response && <p className="mt-2 rounded-md bg-pine/10 p-2 text-sm"><strong>Yanıt:</strong> {s.response}</p>}
                {s.status === "OPEN" && (
                  <ActionForm action={claimSupportAction.bind(null, eventId, s.id)} className="mt-3"><SubmitButton size="sm" variant="outline">Üstlen</SubmitButton></ActionForm>
                )}
                {s.status !== "RESOLVED" && (
                  <ActionForm action={resolveSupportAction.bind(null, eventId, s.id)} className="mt-3 flex flex-col gap-2">
                    <Field name="response" label="Yanıt / çözüm"><Textarea name="response" maxLength={2000} className="min-h-20" /></Field>
                    <div><SubmitButton size="sm">Çözüldü olarak kapat</SubmitButton></div>
                  </ActionForm>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
