import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { requireUser } from "@/modules/auth/session";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Bildirimler" };

async function markAllRead() {
  "use server";
  const user = await requireUser();
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/panel", "layout");
}

export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10">
      <PageHeader
        eyebrow="Bildirim merkezi"
        title="Bildirimler"
        actions={
          <form action={markAllRead}>
            <Button type="submit" variant="outline">Tümünü okundu say</Button>
          </form>
        }
      />
      {items.length === 0 ? (
        <EmptyState title="Bildirim yok" />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((n) => (
            <li key={n.id} className={`rounded-[12px] border-2 border-ink p-4 ${n.readAt ? "bg-card" : "bg-sticky"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <strong>{n.title}</strong>
                <span className="text-xs text-muted">{formatDate(n.createdAt, true)}</span>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{n.body}</p>
              {n.link && <a href={`/panel/bildirimler/ac/${n.id}`} className="mt-2 inline-block text-sm font-semibold underline">Aç →</a>}
              {!n.readAt && <span className="ml-3 text-xs font-semibold text-accent">Yeni</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
