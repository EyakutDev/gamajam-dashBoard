import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { getResources } from "@/modules/organization/resources";
import { EQUIPMENT_LABEL } from "@/modules/organization/defaults";
import { allocateAction, assignWorkspaceAction, autoPlaceAction, deleteEquipmentAction, deleteWorkspaceAction, returnAction, saveEquipmentAction, saveWorkspaceAction } from "@/modules/organization/actions";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExportLinks, SubNav } from "@/components/ui/sub-nav";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Alan ve ekipman" };
type Equipment = Awaited<ReturnType<typeof getResources>>["equipment"][number];

function EquipmentFields({ e }: { e?: Equipment }) {
  return (
    <>
      <Field name="name" label="Ad" required><Input name="name" defaultValue={e?.name} maxLength={100} placeholder="Dizüstü bilgisayar" /></Field>
      <Field name="kind" label="Tür"><Select name="kind" defaultValue={e?.kind ?? "COMPUTER"}>{Object.entries(EQUIPMENT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field name="quantity" label="Adet" required><Input name="quantity" type="number" min={1} max={10000} defaultValue={e?.quantity ?? 1} /></Field>
      <Field name="serialNo" label="Seri no" hint="Doluysa adet 1 olmalı"><Input name="serialNo" defaultValue={e?.serialNo ?? ""} maxLength={80} /></Field>
      <Field name="notes" label="Not"><Input name="notes" defaultValue={e?.notes ?? ""} maxLength={300} /></Field>
    </>
  );
}

export default async function ResourcesPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const { workspaces, equipment, teams } = await getResources(eventId);
  const B = `/panel/e/${eventId}`;
  const homeless = teams.filter((t) => !t.workspaceId);
  const total = equipment.reduce((a, e) => a + e.quantity, 0), out = equipment.reduce((a, e) => a + e.out, 0);
  const seats = workspaces.reduce((a, w) => a + w.capacity, 0), used = workspaces.reduce((a, w) => a + w.used, 0);
  const locked = event.status === "ARCHIVED";
  return (
    <>
      <PageHeader eyebrow="Organizasyon" title="Alan ve ekipman" description="Takımların çalışacağı yerler ile bilgisayar ve ekipman envanteri. Takımlar kendilerine ayrılanı takım sayfasında görür." actions={<ExportLinks kind="equipment" eventId={eventId} label="Envanter" />} />
      <SubNav label="Kaynak sayfaları" current={`${B}/kaynaklar`} items={[{ href: `${B}/kaynaklar`, label: "Alan ve ekipman" }, { href: `${B}/kaynaklar/ikram`, label: "Yemek ve ikram" }]} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Yerleşen takım" value={`${teams.length - homeless.length}/${teams.length}`} hint={homeless.length ? `${homeless.length} takımın yeri yok` : "Tüm takımlar yerleşti"} tone={homeless.length ? "kraft" : "pine"} />
        <Stat label="Dolu kapasite" value={`${used}/${seats}`} hint={`${workspaces.length} çalışma alanı`} />
        <Stat label="Tahsisli ekipman" value={`${out}/${total}`} hint={`${total - out} adet depoda`} />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-extrabold">Çalışma alanları</h2>
        {homeless.length > 0 && workspaces.length > 0 && !locked && (
          <ActionForm action={autoPlaceAction.bind(null, eventId)} confirm={`Yeri olmayan ${homeless.length} takım kapasiteye göre yerleştirilecek ve üyelerine bildirilecek. Mevcut yerleşim değişmez.`}>
            <SubmitButton size="sm" variant="pine">Yersiz takımları yerleştir</SubmitButton>
          </ActionForm>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {workspaces.map((w) => (
          <Card key={w.id} className={w.used > w.capacity ? "border-danger" : undefined}>
            <div className="flex items-start justify-between gap-2"><CardTitle as="h3" className="break-words">{w.name}</CardTitle><Badge tone={w.used > w.capacity ? "danger" : w.used === w.capacity ? "kraft" : "pine"}>{w.used}/{w.capacity} kişi</Badge></div>
            {w.used > w.capacity && <p className="mt-1 text-xs font-semibold text-danger">⚠ Takımlara sonradan üye eklenmiş; kapasite aşıldı.</p>}
            <ul className="mt-2 text-sm">
              {w.teams.map((t) => <li key={t.id}>{t.name} <span className="text-muted">· {t._count.members} kişi</span></li>)}
              {!w.teams.length && <li className="text-muted">Boş</li>}
            </ul>
            {w.equipment.length > 0 && <p className="mt-2 text-sm text-ink-soft">Ortak ekipman: {w.equipment.map((a) => `${a.quantity} × ${a.equipment.name}`).join(", ")}</p>}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer underline">Düzenle</summary>
              <ActionForm action={saveWorkspaceAction.bind(null, eventId, w.id)} scope={w.id} className="mt-2 flex flex-wrap items-end gap-2">
                <Field name="name" label="Ad" className="min-w-32 flex-1"><Input name="name" defaultValue={w.name} maxLength={60} /></Field>
                <Field name="capacity" label="Kişi"><Input name="capacity" type="number" min={1} max={500} defaultValue={w.capacity} className="w-20" /></Field>
                <SubmitButton size="sm" variant="outline">Kaydet</SubmitButton>
              </ActionForm>
              {!w.teams.length && !w.equipment.length && <ActionForm action={deleteWorkspaceAction.bind(null, eventId, w.id)} confirm={`“${w.name}” silinsin mi?`} className="mt-2"><button type="submit" className="text-danger underline">Alanı sil</button></ActionForm>}
            </details>
          </Card>
        ))}
        <Card className="border-dashed">
          <CardTitle as="h3">Alan ekle</CardTitle>
          <ActionForm action={saveWorkspaceAction.bind(null, eventId, null)} scope="alan" resetOnSuccess className="mt-3 flex flex-wrap items-end gap-2">
            <Field name="name" label="Ad" className="min-w-32 flex-1"><Input name="name" maxLength={60} placeholder="Lab 2, Masa 5" /></Field>
            <Field name="capacity" label="Kişi"><Input name="capacity" type="number" min={1} max={500} defaultValue={4} className="w-20" /></Field>
            <SubmitButton size="sm">Ekle</SubmitButton>
          </ActionForm>
        </Card>
      </div>

      {teams.length > 0 && workspaces.length > 0 && !locked && (
        <Card className="mt-4">
          <CardTitle as="h3">Takımların yeri</CardTitle>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {teams.map((t) => (
              <li key={t.id}>
                <ActionForm action={assignWorkspaceAction.bind(null, eventId, t.id)} scope={t.id} className="grid grid-cols-[1fr_auto] items-end gap-2">
                  <Field name="workspaceId" label={<>{t.name} <span className="font-normal text-muted">· {t.size} kişi</span></>}>
                    <Select name="workspaceId" key={t.workspaceId ?? ""} defaultValue={t.workspaceId ?? ""}>
                      <option value="">Yeri yok</option>
                      {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.used}/{w.capacity})</option>)}
                    </Select>
                  </Field>
                  <SubmitButton size="sm" variant="outline">Kaydet</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <h2 className="mb-3 mt-10 text-2xl font-extrabold">Ekipman envanteri</h2>
      <Card className="mb-4">
        <CardTitle as="h3">Ekipman ekle</CardTitle>
        <ActionForm action={saveEquipmentAction.bind(null, eventId, null)} scope="ekipman" resetOnSuccess className="mt-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><EquipmentFields /></div>
          <div className="mt-3"><SubmitButton>Ekle</SubmitButton></div>
        </ActionForm>
      </Card>
      {!equipment.length ? <EmptyState title="Envanter boş">Kayıtlı ekipmanı takımlara ya da çalışma alanlarına ayırabilirsiniz.</EmptyState> : (
        <Table caption="Ekipman envanteri">
          <thead><tr><Th>Ekipman</Th><Th>Depoda</Th><Th>Kimde</Th><Th>Tahsis et</Th></tr></thead>
          <tbody>
            {equipment.map((e) => (
              <tr key={e.id}>
                <Td className="min-w-52">
                  <strong>{e.name}</strong>
                  <div className="text-xs text-muted">{EQUIPMENT_LABEL[e.kind]}{e.serialNo && <> · <span className="font-mono">{e.serialNo}</span></>}</div>
                  {e.notes && <div className="text-xs text-ink-soft">{e.notes}</div>}
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer underline">Düzenle</summary>
                    <ActionForm action={saveEquipmentAction.bind(null, eventId, e.id)} scope={e.id} className="mt-2 flex w-56 flex-col gap-2"><EquipmentFields e={e} /><SubmitButton size="sm" variant="outline">Kaydet</SubmitButton></ActionForm>
                    {!e.out && <ActionForm action={deleteEquipmentAction.bind(null, eventId, e.id)} confirm={`“${e.name}” ve iade geçmişi silinsin mi?`} className="mt-2"><button type="submit" className="text-danger underline">Envanterden sil</button></ActionForm>}
                  </details>
                </Td>
                <Td className="whitespace-nowrap font-mono">{e.available}/{e.quantity}</Td>
                <Td className="min-w-56">
                  <ul className="flex flex-col gap-2">
                    {e.active.map((a) => (
                      <li key={a.id}>
                        <ActionForm action={returnAction.bind(null, eventId, a.id)} className="flex flex-wrap items-center gap-2">
                          <span>{a.team?.name ?? a.workspace?.name} · {a.quantity} adet <span className="block text-xs text-muted">{formatDate(a.allocatedAt, true)}</span></span>
                          {a.quantity > 1 && <Input name="quantity" id={`iade-${a.id}`} aria-label={`${a.team?.name ?? a.workspace?.name} iade adedi`} type="number" min={1} max={a.quantity} defaultValue={a.quantity} className="w-20 py-1.5" />}
                          <SubmitButton size="sm" variant="ghost">İade al</SubmitButton>
                        </ActionForm>
                      </li>
                    ))}
                    {!e.active.length && <li className="text-muted">Depoda</li>}
                  </ul>
                  {e.returned > 0 && (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer underline">{e.returned} iade</summary>
                      <ul>{e.allocations.filter((a) => a.returnedAt).map((a) => <li key={a.id}>{a.team?.name ?? a.workspace?.name} · {a.quantity} adet · {formatDate(a.returnedAt!, true)}</li>)}</ul>
                    </details>
                  )}
                </Td>
                <Td>
                  {e.available > 0 && (teams.length > 0 || workspaces.length > 0) ? (
                    <ActionForm action={allocateAction.bind(null, eventId, e.id)} resetOnSuccess className="flex min-w-64 flex-wrap items-center gap-2">
                      <Select name="target" id={`hedef-${e.id}`} aria-label={`${e.name} için takım ya da alan`} defaultValue="" className="w-40 py-1.5">
                        <option value="" disabled>Takım ya da alan</option>
                        <optgroup label="Takımlar">{teams.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}</optgroup>
                        <optgroup label="Çalışma alanları">{workspaces.map((w) => <option key={w.id} value={`w:${w.id}`}>{w.name}</option>)}</optgroup>
                      </Select>
                      {e.available > 1 && <Input name="quantity" id={`adet-${e.id}`} aria-label={`${e.name} tahsis adedi`} type="number" min={1} max={e.available} defaultValue={1} className="w-20 py-1.5" />}
                      <SubmitButton size="sm" variant="outline">Tahsis et</SubmitButton>
                    </ActionForm>
                  ) : <span className="text-sm text-muted">{e.available ? "Önce takım ya da alan ekleyin" : "Tamamı tahsisli"}</span>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
