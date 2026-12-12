import { formatDate } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { myPassport } from "@/modules/camp/attendance";
import { ATT } from "@/components/training-bits";
import { Card, PageHeader, StickyNote } from "@/components/ui/card";
import { Stamp } from "@/components/ui/badge";

export const metadata = { title: "Jam Pasaportu" };

const TONE = { PRESENT: "pine", LATE: "kraft", EXCUSED: "info", ABSENT: "accent" } as const;

export default async function PassportPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requirePanelRole(eventId, "PARTICIPANT");
  const { user, rules, trainings, records, summary } = await myPassport(eventId);
  const now = new Date();
  const pct = Math.min(100, summary.rate);

  return (
    <>
      <PageHeader eyebrow={event.name} title="Jam Pasaportu" description={`Her eğitimde QR okutunca damgan basılır. Sertifika ve jam için devam şartı %${rules.threshold}.`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="bg-paper">
          <div className="mb-4 flex items-baseline justify-between border-b-2 border-dashed border-ink pb-3">
            <span className="font-heading text-2xl font-extrabold">{user.firstName} {user.lastName}</span>
            <span className="font-mono text-sm text-muted">{user.email}</span>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {trainings.map((t, i) => {
              const r = records.get(t.id);
              const past = t.startsAt <= now;
              const st = t.status === "CANCELLED" ? null : r?.status ?? (past ? "ABSENT" : null);
              return (
                <li key={t.id} className="flex min-h-32 flex-col justify-between rounded-[12px] border-2 border-ink bg-card p-3">
                  <div>
                    <p className="font-mono text-xs text-muted">#{i + 1} · {formatDate(t.startsAt)}</p>
                    <p className={`font-semibold leading-tight ${t.status === "CANCELLED" ? "line-through" : ""}`}>{t.title}</p>
                  </div>
                  <div className="mt-2 self-end">
                    {t.status === "CANCELLED" ? <span className="text-xs text-muted">İptal edildi</span>
                      : st ? <Stamp tone={TONE[st]} tilt={((i * 37) % 13) - 6}>{ATT[st][0]}</Stamp>
                      : <span className="font-hand text-xl text-muted">yakında…</span>}
                  </div>
                </li>
              );
            })}
          </ol>
          {trainings.length === 0 && <p className="text-muted">Program açıklanınca sayfalar dolacak.</p>}
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-muted">Devam oranı</p>
            <p className={`font-mono text-5xl font-bold ${summary.state === "OK" ? "text-pine" : summary.state === "WARN" ? "text-kraft" : "text-accent"}`}>%{Math.round(summary.rate)}</p>
            <div className="mt-3 h-3 rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Devam oranı">
              <div className="relative h-3 rounded-full bg-ink" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-right font-mono text-xs">şart %{rules.threshold}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
              {(Object.keys(ATT) as (keyof typeof ATT)[]).map((k) => <div key={k} className="flex justify-between gap-2"><dt>{ATT[k][0]}</dt><dd className="font-mono font-bold">{summary.counts[k]}</dd></div>)}
            </dl>
            <p className="mt-2 text-xs text-muted">{summary.held} eğitim gerçekleşti. Geç kalma {rules.lateWeight} sayılır{rules.excusedCountsAsPresent ? "; mazeretli katılmış sayılır" : "; mazeretli hesaptan düşülür"}.</p>
          </Card>
          {summary.state !== "OK" && summary.held > 0 && (
            <StickyNote tilt={-2}>{summary.state === "BELOW" ? "Devam şartının altındasın! Sıradaki eğitimleri kaçırma." : "Sınırdasın, bir devamsızlık daha riskli."}</StickyNote>
          )}
          <p className="text-sm text-ink-soft">Bir kayıt hatalıysa eğitmenine söyle; düzeltmeler gerekçesiyle kayıt altına alınır.</p>
        </div>
      </div>
    </>
  );
}
