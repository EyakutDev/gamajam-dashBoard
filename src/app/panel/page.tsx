import Link from "next/link";
import { getCurrentUser } from "@/modules/auth/session";
import { listEventsForUser } from "@/modules/events/service";
import { ROLE_LABEL } from "@/modules/staff/service";
import { PHASE_LABEL } from "@/components/journey";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Doodles } from "@/components/sketch/doodles";

export const metadata = { title: "Panelim" };

function homeFor(eventId: string, roles: string[]) {
  const b = `/panel/e/${eventId}`;
  if (roles.includes("ORGANIZER")) return b;
  if (roles.includes("JURY")) return `${b}/juri-paneli`;
  if (roles.includes("INSTRUCTOR") || roles.includes("ASSISTANT")) return `${b}/egitmen`;
  return `${b}/katilimci`;
}

export default async function PanelHome({ searchParams }: { searchParams: Promise<{ hosgeldin?: string }> }) {
  const user = (await getCurrentUser())!;
  const admin = user.systemRole === "ADMIN";
  const events = await listEventsForUser(user.id, admin);
  const { hosgeldin } = await searchParams;
  return (
    <div className="grid-paper relative flex-1">
      <Doodles seed="panel-home" count={6} />
      <div className="relative mx-auto max-w-5xl px-5 py-10">
        {hosgeldin && <p role="status" className="mb-6 rounded-lg border-2 border-pine bg-pine/10 px-4 py-3 font-semibold text-pine">Hesabın etkinleştirildi. Hoş geldin, {user.firstName}!</p>}
        <PageHeader
          eyebrow="Etkinliklerim"
          title={`Merhaba, ${user.firstName}`}
          description="Görev aldığın veya katıldığın etkinlikler. Her etkinlikte rolüne göre farklı bir panel açılır."
          actions={admin ? <ButtonLink href="/panel/yonetim" variant="primary">Sistem yönetimi</ButtonLink> : null}
        />
        {events.length === 0 ? (
          <EmptyState title="Henüz bir etkinliğin yok">Başvurun kabul edildiğinde ya da bir etkinlikte görev aldığında burada görünecek.</EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {events.map((e) => {
              const roles = admin && e.roles.length === 0 ? ["ORGANIZER"] : e.roles.map((r) => r.role);
              return (
                <li key={e.id}>
                  <Link href={homeFor(e.id, roles)} className="block h-full rounded-[14px] border-2 border-ink bg-card p-5 hover:shadow-hard">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm text-muted">{e.year}</span>
                      <Badge tone={e.status === "DRAFT" ? "kraft" : e.status === "ARCHIVED" ? "neutral" : "pine"}>
                        {e.status === "DRAFT" ? "Taslak" : e.status === "ARCHIVED" ? "Arşiv" : PHASE_LABEL[e.phase]}
                      </Badge>
                    </div>
                    <h2 className="mt-2 text-2xl font-extrabold">{e.name}</h2>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {roles.map((r) => (
                        <Badge key={r} tone="info">{ROLE_LABEL[r as keyof typeof ROLE_LABEL]}</Badge>
                      ))}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
