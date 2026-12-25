import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import { formatDate, fullName } from "@/lib/utils";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { listOrgTasks } from "@/modules/organization/tasks";
import { TASK_LABEL } from "@/modules/organization/defaults";
import { deleteOrgTaskAction, saveOrgTaskAction, setOrgTaskStatusAction } from "@/modules/organization/actions";
import { ActionForm, Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExportLinks } from "@/components/ui/sub-nav";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Görev dağılımı" };
const MOVES: Record<TaskStatus, [TaskStatus, string][]> = { TODO: [["DOING", "Başla"], ["DONE", "Bitti"]], DOING: [["DONE", "Bitti"], ["TODO", "Geri al"]], DONE: [["DOING", "Yeniden aç"]] };
type Task = Awaited<ReturnType<typeof listOrgTasks>>["tasks"][number];

function TaskFields({ t, people }: { t?: Task; people: { id: string; name: string }[] }) {
  return (
    <>
      <Field name="title" label="Görev" required><Input name="title" defaultValue={t?.title} maxLength={150} placeholder="Jam günü internet hattını test et" /></Field>
      <Field name="assigneeId" label="Sorumlu"><Select name="assigneeId" defaultValue={t?.assigneeId ?? ""}><option value="">Atanmamış</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field name="dueAt" label="Son tarih"><Input name="dueAt" type="datetime-local" defaultValue={toLocalInput(t?.dueAt)} /></Field>
      <Field name="description" label="Ayrıntı"><Textarea name="description" defaultValue={t?.description ?? ""} maxLength={1000} className="min-h-16" /></Field>
    </>
  );
}

export default async function TasksPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ benim?: string }> }) {
  const { eventId } = await params;
  const mine = (await searchParams).benim === "1";
  await requirePanelRole(eventId, "ORGANIZER");
  const { tasks, organizers, me } = await listOrgTasks(eventId, mine);
  const B = `/panel/e/${eventId}/gorevler`;
  const now = Date.now();
  const late = (t: Task) => t.status !== "DONE" && !!t.dueAt && t.dueAt.getTime() < now;
  const load = organizers.map((o) => ({ ...o, open: tasks.filter((t) => t.assigneeId === o.id && t.status !== "DONE").length }));
  return (
    <>
      <PageHeader
        eyebrow="Organizasyon"
        title="Görev dağılımı"
        description="Organizatörler arasındaki işler. Görev verilen kişiye bildirim gider, son tarih yaklaşınca hatırlatılır."
        actions={<><Link href={mine ? B : `${B}?benim=1`} className={buttonClass("outline", "sm")}>{mine ? "Tüm görevler" : "Yalnızca benimkiler"}</Link><ExportLinks kind="tasks" eventId={eventId} /></>}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="grid min-w-0 items-start gap-4 md:grid-cols-3">
          {(["TODO", "DOING", "DONE"] as const).map((s) => {
            const list = tasks.filter((t) => t.status === s);
            return (
              <section key={s} aria-label={TASK_LABEL[s]} className="min-w-0 rounded-[12px] border-2 border-dashed border-ink bg-paper p-3">
                <h2 className="mb-2 flex items-center justify-between font-heading text-lg font-extrabold">{TASK_LABEL[s]} <Badge>{list.length}</Badge></h2>
                <ul className="flex flex-col gap-2">
                  {list.map((t) => (
                    <li key={t.id} className={`rounded-[10px] border-2 bg-card p-3 text-sm ${late(t) ? "border-danger" : "border-ink"}`}>
                      <p className={`break-words font-semibold ${s === "DONE" ? "text-ink-soft line-through" : ""}`}>{t.title}</p>
                      {t.description && <p className="mt-1 whitespace-pre-line text-xs text-ink-soft">{t.description}</p>}
                      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className={t.assigneeId === me.id ? "font-bold" : ""}>{t.assignee ? fullName(t.assignee) : "Atanmamış"}</span>
                        {s === "DONE" && t.completedAt ? <span className="text-muted">{formatDate(t.completedAt)} tarihinde bitti</span> : t.dueAt && <span className={late(t) ? "font-semibold text-danger" : "text-muted"}>{late(t) && "⚠ Gecikti: "}{formatDate(t.dueAt, true)}</span>}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {MOVES[s].map(([to, l], i) => (
                          <ActionForm key={to} action={setOrgTaskStatusAction.bind(null, eventId, t.id)}>
                            <input type="hidden" name="status" value={to} />
                            <SubmitButton size="sm" variant={i === 0 && s !== "DONE" ? "pine" : "outline"}>{l}</SubmitButton>
                          </ActionForm>
                        ))}
                      </div>
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer underline">Düzenle</summary>
                        <ActionForm action={saveOrgTaskAction.bind(null, eventId, t.id)} scope={t.id} className="mt-2 flex flex-col gap-2"><TaskFields t={t} people={organizers} /><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></ActionForm>
                        <ActionForm action={deleteOrgTaskAction.bind(null, eventId, t.id)} confirm={`“${t.title}” görevi silinsin mi?`} className="mt-2"><button type="submit" className="text-danger underline">Sil</button></ActionForm>
                      </details>
                    </li>
                  ))}
                  {!list.length && <li className="text-xs text-muted">Boş</li>}
                </ul>
              </section>
            );
          })}
        </div>
        <aside className="flex flex-col gap-6">
          <Card>
            <CardTitle>Görev ekle</CardTitle>
            <ActionForm action={saveOrgTaskAction.bind(null, eventId, null)} scope="yeni" resetOnSuccess className="mt-4 flex flex-col gap-3"><TaskFields people={organizers} /><SubmitButton variant="accent">Ekle</SubmitButton></ActionForm>
          </Card>
          {!mine && (
            <Card>
              <CardTitle>Kimde kaç iş var</CardTitle>
              <ul className="mt-3 flex flex-col gap-1 text-sm">{load.map((o) => <li key={o.id} className="flex justify-between gap-2"><span>{o.name}</span><span className="font-mono">{o.open} açık</span></li>)}</ul>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
