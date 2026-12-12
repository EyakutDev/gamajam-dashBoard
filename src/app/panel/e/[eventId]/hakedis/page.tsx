import Link from "next/link";
import type { PayoutStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { formatDate, formatMoney, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { listPayouts, listRateCards, payoutGaps } from "@/modules/camp/payouts";
import { RATE_LEVEL_LABEL } from "@/modules/camp/logic";
import { adjustPayoutAction, advancePayoutAction, approveAllAction, approveDurationAction, deactivateRateAction, saveRateAction } from "@/modules/camp/actions";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge, type Tone } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Hakedişler" };

const PS: Record<PayoutStatus, [string, Tone]> = { PENDING: ["Onay bekliyor", "kraft"], APPROVED: ["Onaylandı", "info"], PAID: ["Ödendi", "pine"] };
const ROLE = { INSTRUCTOR: "Eğitmen", ASSISTANT: "Asistan" } as const;

export default async function PayoutsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<{ durum?: string }> }) {
  const { eventId } = await params;
  const { durum } = await searchParams;
  const { user, admin } = await requirePanelRole(eventId, "ORGANIZER");
  const filter = (["PENDING", "APPROVED", "PAID"] as const).find((s) => s === durum);
  const [{ items, totals }, cards, gaps, staff, trainings] = await Promise.all([
    listPayouts(eventId, filter),
    listRateCards(eventId),
    payoutGaps(eventId),
    db.eventRoleAssignment.findMany({ where: { eventId, role: { in: ["INSTRUCTOR", "ASSISTANT"] }, revokedAt: null }, include: { user: { select: { id: true, firstName: true, lastName: true } } } }),
    db.training.findMany({ where: { eventId, status: { not: "CANCELLED" } }, select: { id: true, title: true }, orderBy: { startsAt: "asc" } }),
  ]);
  const open = gaps.filter((g) => !g.approved || g.staff.some((s) => !s.rate));
  const B = `/panel/e/${eventId}`;
  const tot = (s: PayoutStatus) => totals[s] ?? { sum: "0", count: 0 };

  return (
    <>
      <PageHeader
        eyebrow="Kamp"
        title="Eğitmen hakedişleri"
        description="Gerçekleşen süre onaylanınca her eğitmen ve asistan için o anki tarifeyle anlık görüntü oluşur; tarife sonradan değişse de onaylı hakediş değişmez. Akış: onay bekliyor → onaylandı → ödendi. Kendi hakedişinizi onaylayamazsınız."
        actions={<>
          <a href={`/api/export/payouts?eventId=${eventId}&format=xlsx`} className={buttonClass("outline", "sm")}>Excel</a>
          <a href={`/api/export/payouts?eventId=${eventId}&format=csv`} className={buttonClass("ghost", "sm")}>CSV</a>
        </>}
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {(["PENDING", "APPROVED", "PAID"] as const).map((s) => (
          <Link key={s} href={filter === s ? `${B}/hakedis` : `${B}/hakedis?durum=${s}`} aria-current={filter === s ? "true" : undefined} className="rounded-[12px] outline-offset-2 aria-[current=true]:outline-3 aria-[current=true]:outline-ink">
            <Stat label={PS[s][0]} value={formatMoney(tot(s).sum)} hint={`${tot(s).count} kayıt`} tone={s === "PAID" ? "pine" : s === "APPROVED" ? undefined : "kraft"} />
          </Link>
        ))}
      </div>

      {open.length > 0 && (
        <Card className="mb-6 border-kraft">
          <CardTitle>Bekleyen işler</CardTitle>
          <p className="mt-1 text-sm text-ink-soft">Süresi onaylanmamış ya da tarifesi eksik geçmiş eğitimler.</p>
          <ul className="mt-4 flex flex-col gap-3">
            {open.map((g) => (
              <li key={g.id} className="flex flex-wrap items-end justify-between gap-3 rounded-[12px] border border-line-strong p-3">
                <div className="min-w-0">
                  <Link href={`${B}/egitim/${g.id}`} className="font-semibold hover:underline">{g.title}</Link>
                  <span className="text-sm text-muted"> · {formatDate(g.startsAt, true)} · planlanan {g.plannedMinutes} dk</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {g.staff.length === 0 && <Badge tone="accent">Personel atanmamış</Badge>}
                    {g.staff.map((s, i) => <Badge key={i} tone={s.rate ? "neutral" : "accent"}>{s.name}: {s.rate ? `${formatMoney(s.rate)}/sa · ${RATE_LEVEL_LABEL[s.level as keyof typeof RATE_LEVEL_LABEL]}` : "tarife yok"}</Badge>)}
                  </div>
                </div>
                {!g.approved && g.staff.length > 0 && (
                  <ActionForm action={approveDurationAction.bind(null, eventId, g.id)} className="flex items-end gap-2">
                    <Field name="actualMinutes" label="Gerçekleşen (dk)"><Input name="actualMinutes" type="number" min={1} max={720} defaultValue={g.plannedMinutes} className="w-28" /></Field>
                    <SubmitButton size="sm" variant="accent">Süreyi onayla</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-extrabold">Hakedişler{filter && ` · ${PS[filter][0]}`}</h2>
        {tot("PENDING").count > 0 && (
          <ActionForm action={approveAllAction.bind(null, eventId)} confirm={`Bekleyen tüm hakedişler (kendiniz hariç) onaylanacak.`}>
            <SubmitButton size="sm" variant="pine">Bekleyenlerin tümünü onayla</SubmitButton>
          </ActionForm>
        )}
      </div>
      {items.length === 0 ? <EmptyState title="Hakediş yok">Bir eğitimin gerçekleşen süresi onaylanınca burada görünür.</EmptyState> : (
        <Table caption="Hakedişler" className="mb-8">
          <thead><tr><Th>Kişi</Th><Th>Eğitim</Th><Th>Süre</Th><Th>Ücret</Th><Th>Tutar</Th><Th>Durum</Th><Th>İşlem</Th></tr></thead>
          <tbody>
            {items.map((p) => {
              const self = p.userId === user.id && !admin;
              return (
                <tr key={p.id}>
                  <Td><strong>{fullName(p.user)}</strong><div className="text-xs text-muted">{ROLE[p.role]}</div></Td>
                  <Td><Link href={`${B}/egitim/${p.training.id}`} className="hover:underline">{p.training.title}</Link><div className="text-xs text-muted">{formatDate(p.training.startsAt)}</div></Td>
                  <Td className="font-mono">{p.approvedMinutes} dk</Td>
                  <Td className="font-mono whitespace-nowrap">{formatMoney(p.hourlyRate.toString())}/sa</Td>
                  <Td className="font-mono font-bold whitespace-nowrap">{formatMoney(p.amount.toString())}</Td>
                  <Td>
                    <Badge tone={PS[p.status][1]}>{PS[p.status][0]}</Badge>
                    {p.paidAt && <div className="mt-1 text-xs text-muted">{formatDate(p.paidAt)}{p.paymentNote && ` · ${p.paymentNote}`}</div>}
                    {p.adjustments.length > 0 && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer underline">{p.adjustments.length} düzeltme</summary>
                        <ul className="mt-1 flex flex-col gap-1">
                          {p.adjustments.map((a) => <li key={a.id}>{a.oldMinutes}→{a.newMinutes} dk · {formatMoney(a.oldAmount.toString())}→{formatMoney(a.newAmount.toString())} · “{a.reason}” · {formatDate(a.createdAt)}</li>)}
                        </ul>
                      </details>
                    )}
                  </Td>
                  <Td>
                    <div className="flex flex-col items-start gap-2">
                      {p.status === "PENDING" && (self
                        ? <span className="text-xs text-muted">Kendi hakedişiniz: başka bir organizatör onaylamalı.</span>
                        : <ActionForm action={advancePayoutAction.bind(null, eventId, p.id, "APPROVED")}><SubmitButton size="sm" variant="pine">Onayla</SubmitButton></ActionForm>)}
                      {p.status === "APPROVED" && (
                        <ActionForm action={advancePayoutAction.bind(null, eventId, p.id, "PAID")} className="flex items-start gap-1" confirm="Ödendi olarak işaretlenecek; bu geri alınamaz.">
                          <label className="sr-only" htmlFor={`n-${p.id}`}>Ödeme notu</label>
                          <Input name="note" id={`n-${p.id}`} placeholder="Dekont / not" className="w-32" />
                          <SubmitButton size="sm">Ödendi</SubmitButton>
                        </ActionForm>
                      )}
                      {p.status !== "PAID" && (
                        <details className="text-sm">
                          <summary className="cursor-pointer underline">Düzelt</summary>
                          <ActionForm action={adjustPayoutAction.bind(null, eventId, p.id)} className="mt-2 flex flex-col gap-2">
                            <Field name="minutes" label="Yeni süre (dk)"><Input name="minutes" type="number" min={1} max={720} defaultValue={p.approvedMinutes} /></Field>
                            <Field name="reason" label="Gerekçe"><Input name="reason" /></Field>
                            <SubmitButton size="sm" variant="outline">Kaydet</SubmitButton>
                          </ActionForm>
                        </details>
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card>
          <CardTitle>Tarife ekle</CardTitle>
          <p className="mt-1 text-sm text-ink-soft">Öncelik: kişi+eğitim &gt; kişi &gt; eğitim &gt; rol varsayılanı. Aynı kapsamda yeni tarife eskisini pasifleştirir.</p>
          <ActionForm action={saveRateAction.bind(null, eventId)} className="mt-4 flex flex-col gap-3" resetOnSuccess>
            <Field name="role" label="Rol"><Select name="role"><option value="INSTRUCTOR">Eğitmen</option><option value="ASSISTANT">Asistan</option></Select></Field>
            <Field name="userId" label="Kişi" hint="Boş: roldeki herkes"><Select name="userId"><option value="">— Herkes —</option>{staff.map((s) => <option key={s.id} value={s.user.id}>{fullName(s.user)} ({ROLE[s.role as keyof typeof ROLE]})</option>)}</Select></Field>
            <Field name="trainingId" label="Eğitim" hint="Boş: tüm eğitimler"><Select name="trainingId"><option value="">— Tümü —</option>{trainings.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</Select></Field>
            <Field name="hourlyRate" label="Saatlik ücret (₺)" required><Input name="hourlyRate" inputMode="decimal" placeholder="1250" /></Field>
            <SubmitButton variant="accent" className="self-start">Kaydet</SubmitButton>
          </ActionForm>
        </Card>
        <div className="min-w-0">
          <h2 className="mb-3 text-2xl font-extrabold">Tarifeler</h2>
          {cards.length === 0 ? <EmptyState title="Tarife yok">En az bir rol varsayılanı ekleyin.</EmptyState> : (
            <Table caption="Tarifeler">
              <thead><tr><Th>Kapsam</Th><Th>Rol</Th><Th>Ücret</Th><Th>Durum</Th><Th /></tr></thead>
              <tbody>
                {cards.map((c) => (
                  <tr key={c.id} className={c.isActive ? "" : "opacity-60"}>
                    <Td>{[c.user && fullName(c.user), c.training?.title].filter(Boolean).join(" · ") || "Rol varsayılanı"}<div className="text-xs text-muted">{formatDate(c.createdAt)}</div></Td>
                    <Td>{ROLE[c.role]}</Td>
                    <Td className="font-mono">{formatMoney(c.hourlyRate.toString())}</Td>
                    <Td>{c.isActive ? <Badge tone="pine">Etkin</Badge> : <Badge>Geçmiş</Badge>}</Td>
                    <Td>{c.isActive && <ActionForm action={deactivateRateAction.bind(null, eventId, c.id)} confirm="Tarife pasifleştirilecek."><SubmitButton size="sm" variant="ghost">Pasifleştir</SubmitButton></ActionForm>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </div>
    </>
  );
}
