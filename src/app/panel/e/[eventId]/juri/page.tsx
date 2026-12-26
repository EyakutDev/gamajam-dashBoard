import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { toLocalInput } from "@/lib/time";
import { requirePanelRole } from "@/modules/panel/context";
import { computeResults, juryProgress, listCategories } from "@/modules/jam/jury";
import { saveCriteriaAction } from "@/modules/applications/actions";
import {
  deleteCategoryAction, publishResultsAction, remindJurorsAction, reopenEvaluationAction, saveCategoryAction, withdrawResultsAction,
} from "@/modules/jam/actions";
import { CriteriaEditor } from "@/components/criteria-editor";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, PageHeader, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";

export const metadata = { title: "Jüri ve ödüller" };

const SRC = { JURY: "Jüri puanı", PUBLIC_VOTE: "Halk oylaması", MANUAL: "Elle" } as const;
const TIE = { FIRST_CRITERION: "ilk kriter ortalaması", PUBLIC_VOTES: "halk oyu", EARLIEST_FINAL: "erken kesinleştirme" } as const;

export default async function JuryAdminPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "ORGANIZER");
  const [p, cats, res] = await Promise.all([juryProgress(eventId), listCategories(eventId), computeResults(eventId)]);
  const B = `/panel/e/${eventId}`;
  const locked = p.rows.some((r) => r.cells.some((c) => c.evaluation?.status === "SUBMITTED"));
  const crit = p.criteria.map((c) => ({ id: c.id, name: c.name, description: c.description ?? "", weight: String(Number(c.weight)), minScore: c.minScore, maxScore: c.maxScore }));
  const games = p.rows.map((r) => r.game);

  return (
    <>
      <PageHeader
        eyebrow={event.name}
        title="Jüri ve ödüller"
        description="Kriterler ve ağırlıklar bu etkinliğe özeldir. Her jüri bağımsız puanlar; onaylanan değerlendirme kilitlenir. Nihai puan onaylı değerlendirmelerin ortalamasıdır (0–100)."
        actions={<Link href={`${B}/personel`} className="underline">Jüri üyesi ata →</Link>}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardTitle>Jüri kriterleri</CardTitle>
          {!p.weightOk && p.criteria.length > 0 && <p className="mt-2 text-sm font-semibold text-accent">Ağırlık toplamı 1 değil; değerlendirme yapılamaz.</p>}
          <div className="mt-4">
            <CriteriaEditor key={crit.map((r) => r.id + r.weight).join()} action={saveCriteriaAction.bind(null, eventId, "JURY")} initial={crit} locked={locked ? "Onaylanmış değerlendirme var; kriterler kilitli. Değiştirmek için ilgili değerlendirmeleri yeniden açın." : undefined} />
          </div>
        </Card>
        <Card>
          <CardTitle as="h3">Ödül kategorileri</CardTitle>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {cats.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-md border-2 border-ink p-2">
                <span><strong>{c.name}</strong> <Badge>{SRC[c.source]}{c.criterion ? ` · ${c.criterion.name}` : ""}</Badge> <span className="text-xs text-muted">{c.places} derece</span></span>
                {!res.published.length && (
                  <ActionForm action={deleteCategoryAction.bind(null, eventId, c.id)} confirm={`“${c.name}” silinsin mi?`}>
                    <button type="submit" className="text-xs text-danger underline">Sil</button>
                  </ActionForm>
                )}
              </li>
            ))}
            {!cats.length && <li className="text-muted">Kategori yok. Örn. “Genel Birincilik” (jüri, 3), “En İyi Görsel” (jüri, Görsel kriteri, 1), “Halkın Favorisi” (oy, 1).</li>}
          </ul>
          {!res.published.length && (
            <ActionForm action={saveCategoryAction.bind(null, eventId)} resetOnSuccess className="mt-4 flex flex-col gap-3">
              <Field name="name" label="Kategori adı"><Input name="name" maxLength={80} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field name="source" label="Kaynak">
                  <Select name="source" defaultValue="JURY">{Object.entries(SRC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                </Field>
                <Field name="places" label="Derece sayısı"><Input name="places" type="number" min={1} max={10} defaultValue={1} /></Field>
              </div>
              <Field name="criterionId" label="Tek kritere göre (isteğe bağlı)" hint="Yalnızca jüri kaynağında; boşsa ağırlıklı toplam kullanılır.">
                <Select name="criterionId" defaultValue=""><option value="">Ağırlıklı toplam</option>{p.criteria.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
              <div><SubmitButton size="sm">Ekle</SubmitButton></div>
            </ActionForm>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Değerlendirme ilerlemesi</CardTitle>
          <ActionForm action={remindJurorsAction.bind(null, eventId)}><SubmitButton size="sm" variant="outline">Eksiklere hatırlatma gönder</SubmitButton></ActionForm>
        </div>
        <p className="mt-1 text-sm text-ink-soft">{p.missing.map((m) => `${m.user.firstName}: ${m.missing} eksik`).join(" · ") || "Jüri üyesi atanmadı."}</p>
        {p.jurors.length > 0 && p.rows.length > 0 && (
          <div className="mt-3">
            <Table caption="Jüri × oyun matrisi">
              <thead><tr><Th>Oyun</Th>{p.jurors.map((j) => <Th key={j.id}>{fullName(j)}</Th>)}</tr></thead>
              <tbody>
                {p.rows.map((r) => (
                  <tr key={r.game.id}>
                    <Td><strong>{r.game.title}</strong><br /><span className="text-xs text-muted">{r.game.team.name}</span></Td>
                    {r.cells.map((c) => (
                      <Td key={c.juryId} className="text-xs">
                        {c.conflict ? <Badge>çıkar çatışması</Badge> : !c.evaluation ? <Badge tone="danger">başlamadı</Badge> : c.evaluation.status === "DRAFT" ? <Badge tone="kraft">taslak</Badge> : (
                          <div className="flex flex-col gap-1">
                            <span><Badge tone="pine">onaylı</Badge> <strong>{Number(c.evaluation.total).toFixed(1)}</strong></span>
                            {!p.locked && (
                              <details>
                                <summary className="cursor-pointer underline">yeniden aç</summary>
                                <ActionForm action={reopenEvaluationAction.bind(null, eventId, c.evaluation.id)} className="mt-1 flex flex-col gap-1">
                                  <Input name="reason" placeholder="Gerekçe" className="py-1 text-xs" />
                                  <SubmitButton size="sm" variant="outline">Aç</SubmitButton>
                                </ActionForm>
                              </details>
                            )}
                          </div>
                        )}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>

      <Card raised className="mt-6">
        <CardTitle>Sonuçlar</CardTitle>
        <p className="mt-1 text-sm text-ink-soft">
          Eşitlik kuralı: <strong>{TIE[res.tieBreak]}</strong> (ayarlardan). Yine de eşit kalan oyunlar aynı dereceyi paylaşır; ödül sırasında bozulamayan eşitlik varsa yayın engellenir.
          {res.pendingEvals > 0 && <strong className="text-accent"> {res.pendingEvals} taslak değerlendirme var.</strong>}
        </p>
        <ActionForm action={publishResultsAction.bind(null, eventId)} confirm="Ödüller kaydedilsin mi? Açıklama zamanından önce hiçbir genel sayfada görünmez." className="mt-4 flex flex-col gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            {res.categories.map((c) => (
              <div key={c.category.id} className="rounded-[12px] border-2 border-dashed border-ink p-3">
                <p className="font-heading font-extrabold">{c.category.name} <Badge>{SRC[c.category.source]}{c.category.criterionName ? ` · ${c.category.criterionName}` : ""}</Badge></p>
                {c.unresolvedTie && <p className="mt-1 text-xs font-semibold text-accent">Ödül sırasında eşitlik var.</p>}
                {c.category.source === "MANUAL" ? (
                  <div className="mt-2 flex flex-col gap-2">
                    {Array.from({ length: c.category.places }, (_, i) => (
                      <Field key={i} name={`manual.${c.category.id}.${i}`} label={`${i + 1}. derece`}>
                        <Select name={`manual.${c.category.id}.${i}`} defaultValue={res.published.find((a) => a.categoryId === c.category.id && a.place === i + 1)?.gameId ?? ""}>
                          <option value="">—</option>
                          {games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
                        </Select>
                      </Field>
                    ))}
                  </div>
                ) : (
                  <ol className="mt-2 text-sm">
                    {c.ranked.slice(0, Math.max(c.category.places + 2, 5)).map((r) => (
                      <li key={r.gameId} className={`flex justify-between gap-2 ${r.place <= c.category.places ? "font-semibold" : "text-muted"}`}>
                        <span>{r.place}. {r.title}{r.tie && " (eşit)"}</span>
                        <span className="font-mono">{c.category.source === "PUBLIC_VOTE" ? `${r.score} oy` : `${r.score.toFixed(2)} · ${r.evaluations} jüri`}</span>
                      </li>
                    ))}
                    {!c.ranked.length && <li className="text-muted">Henüz veri yok.</li>}
                  </ol>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field name="resultsAt" label="Sonuç açıklama zamanı" hint="Ödüller bu andan itibaren oyun sayfalarında ve galeride görünür.">
              <Input name="resultsAt" type="datetime-local" defaultValue={toLocalInput(res.resultsAt)} />
            </Field>
            <SubmitButton variant="accent">{res.published.length ? "Sonuçları yeniden hesapla ve kaydet" : "Ödülleri kaydet"}</SubmitButton>
          </div>
        </ActionForm>
        {res.published.length > 0 && (
          <div className="mt-6 rounded-[12px] border-2 border-pine p-4">
            <p className="font-semibold">Kayıtlı ödüller · {res.resultsAt && (res.resultsAt <= new Date() ? `açıklandı (${formatDate(res.resultsAt, true)})` : `${formatDate(res.resultsAt, true)} tarihinde açıklanacak`)}</p>
            <ul className="mt-2 text-sm">{res.published.map((a) => <li key={a.id}>{a.category.name} · {a.place}. {a.game.title}</li>)}</ul>
            <ActionForm action={withdrawResultsAction.bind(null, eventId)} confirm="Ödüller geri çekilsin mi?" className="mt-3 flex flex-wrap items-end gap-2">
              <Field name="reason" label="Geri çekme gerekçesi"><Input name="reason" maxLength={300} /></Field>
              <SubmitButton size="sm" variant="danger">Geri çek</SubmitButton>
            </ActionForm>
          </div>
        )}
      </Card>
      <StickyNote className="mt-6">Jüri, takım üyesi olduğu oyunu göremez ve puanlayamaz (çıkar çatışması). Bir jüri başka jürinin puanını hiçbir yoldan değiştiremez.</StickyNote>
    </>
  );
}
