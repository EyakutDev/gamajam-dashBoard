import type { EventRole } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePanelRole } from "@/modules/panel/context";
import { ROLE_LABEL } from "@/modules/staff/service";
import { assignStaffAction, instructorTeamsAction, revokeRoleAction } from "@/modules/events/actions";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { TeamsMessageButton } from "@/components/teams-message";

export const metadata = { title: "Ekip ve roller" };

const ORDER: EventRole[] = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT", "JURY"];

export default async function StaffPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const rows = await db.eventRoleAssignment.findMany({
    where: { eventId, revokedAt: null, role: { not: "PARTICIPANT" } },
    include: { user: { select: { id: true, firstName: true, lastName: true, email: true, passwordHash: true, isActive: true } } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
  return (
    <>
      <PageHeader eyebrow="Etkinlik bazlı yetkiler" title="Ekip ve roller" description="Bir kişi birden fazla rol alabilir (ör. hem eğitmen hem jüri). Yetkiler yalnızca bu etkinlik için geçerlidir ve rol geri alındığında anında düşer." />
      <Card className="mb-6">
        <CardTitle>Kişi davet et / rol ata</CardTitle>
        <ActionForm action={assignStaffAction.bind(null, eventId)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" resetOnSuccess>
          <Field name="email" label="E-posta" required className="lg:col-span-2"><Input name="email" type="email" /></Field>
          <Field name="firstName" label="Ad" hint="Yeni kişiyse"><Input name="firstName" /></Field>
          <Field name="lastName" label="Soyad" hint="Yeni kişiyse"><Input name="lastName" /></Field>
          <Field name="role" label="Rol">
            <Select name="role">{ORDER.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
          </Field>
          <SubmitButton variant="accent" className="self-start">Ata ve davet et</SubmitButton>
        </ActionForm>
      </Card>
      <Table caption="Ekip">
        <thead><tr><Th>Kişi</Th><Th>Rol</Th><Th>Hesap</Th><Th>Teams</Th><Th>Rolü geri al</Th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td><strong>{r.user.firstName} {r.user.lastName}</strong><br /><span className="text-xs text-muted">{r.user.email}</span></Td>
              <Td><Badge tone={r.role === "ORGANIZER" ? "accent" : r.role === "JURY" ? "info" : "pine"}>{ROLE_LABEL[r.role]}</Badge></Td>
              <Td>{r.user.passwordHash ? <Badge tone="pine">Etkin</Badge> : <Badge tone="kraft">Aktivasyon bekliyor</Badge>}</Td>
              <Td className="min-w-64">
                {(r.role === "INSTRUCTOR" || r.role === "ASSISTANT") && (
                  <TeamsMessageButton action={instructorTeamsAction.bind(null, eventId)} hidden={{ userId: r.user.id }} label="Davet mesajı" />
                )}
              </Td>
              <Td>
                <ActionForm action={revokeRoleAction.bind(null, eventId)} className="flex gap-2" confirm="Rol geri alınacak; kişi bu etkinlikteki ilgili yetkilerini hemen kaybeder.">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="sr-only" htmlFor={`reason-${r.id}`}>Gerekçe</label>
                  <input id={`reason-${r.id}`} name="reason" placeholder="Gerekçe" className="w-28 rounded-lg border-2 border-ink bg-card px-2 text-sm" />
                  <SubmitButton size="sm" variant="ghost">Geri al</SubmitButton>
                </ActionForm>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
