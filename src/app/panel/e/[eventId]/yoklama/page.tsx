import Link from "next/link";
import { formatDate, fullName } from "@/lib/utils";
import { requirePanelRole } from "@/modules/panel/context";
import { attendanceMatrix } from "@/modules/camp/attendance";
import { ATT } from "@/components/training-bits";
import { EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Yoklama" };

const STATE = { OK: ["Yeterli", "pine"], WARN: ["Sınırda", "kraft"], BELOW: ["Yetersiz", "accent"] } as const;

export default async function AttendanceMatrixPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const { rules, trainings, rows } = await attendanceMatrix(eventId);
  const visible = trainings.filter((t) => t.status !== "CANCELLED");
  const below = rows.filter((r) => r.summary.state === "BELOW").length;
  const warn = rows.filter((r) => r.summary.state === "WARN").length;
  const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.summary.rate, 0) / rows.length) : 0;

  return (
    <>
      <PageHeader
        eyebrow="Kamp"
        title="Yoklama matrisi"
        description={`Devam şartı %${rules.threshold}. Geç kalma ${rules.lateWeight} katsayıyla sayılır; mazeretli ${rules.excusedCountsAsPresent ? "katılmış sayılır" : "hesaptan düşülür"}. Yalnızca gerçekleşmiş eğitimler hesaba girer; kaydı olmayan kişi "gelmedi" sayılır.`}
        actions={<>
          <a href={`/api/export/attendance?eventId=${eventId}&format=xlsx`} className={buttonClass("outline", "sm")}>Excel</a>
          <a href={`/api/export/attendance?eventId=${eventId}&format=csv`} className={buttonClass("ghost", "sm")}>CSV</a>
        </>}
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Katılımcı" value={rows.length} />
        <Stat label="Ortalama devam" value={`%${avg}`} tone="pine" />
        <Stat label="Sınırda" value={warn} tone="kraft" />
        <Stat label="Şartı sağlamayan" value={below} tone="accent" hint="Sertifika ve jam için risk" />
      </div>
      {rows.length === 0 || visible.length === 0 ? <EmptyState title="Gösterilecek yoklama yok">Kabul edilmiş katılımcı ve planlanmış eğitim olunca matris oluşur.</EmptyState> : (
        <>
          <p className="mb-2 flex flex-wrap gap-3 text-sm" aria-label="Lejant">
            {Object.values(ATT).map(([l, , s]) => <span key={l}><span className="font-mono font-bold">{s}</span> {l}</span>)}
            <span><span className="font-mono">·</span> Henüz yapılmadı</span>
          </p>
          <Table caption="Katılımcı × eğitim yoklama matrisi">
            <thead>
              <tr>
                <Th className="sticky left-0 z-10">Katılımcı</Th>
                {visible.map((t) => (
                  <Th key={t.id} className="text-center normal-case tracking-normal">
                    <Link href={`/panel/e/${eventId}/egitim/${t.id}/yoklama`} className="mx-auto block max-w-28 truncate hover:underline" title={t.title}>{t.title}</Link>
                    <span className="font-normal">{formatDate(t.startsAt)}</span>
                  </Th>
                ))}
                <Th>Devam</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user.id}>
                  <Td className="sticky left-0 bg-card whitespace-nowrap"><strong>{fullName(r.user)}</strong><div className="font-mono text-xs text-muted">{r.user.studentNo}</div></Td>
                  {visible.map((t) => {
                    const c = r.cells.get(t.id);
                    const past = t.startsAt <= new Date();
                    const st = c?.status ?? (past ? "ABSENT" : null);
                    return (
                      <Td key={t.id} className="text-center font-mono font-bold" title={st ? `${ATT[st][0]}${c ? (c.method === "QR" ? " (QR)" : " (elle)") : " (kayıt yok)"}` : "Henüz yapılmadı"}>
                        {st ? <span className={st === "PRESENT" ? "text-pine" : st === "LATE" ? "text-kraft" : st === "EXCUSED" ? "text-info" : "text-accent"}>{ATT[st][2]}<span className="sr-only"> {ATT[st][0]}</span></span> : <span className="text-muted">·</span>}
                      </Td>
                    );
                  })}
                  <Td className="whitespace-nowrap"><span className="font-mono font-bold">%{Math.round(r.summary.rate)}</span> <Badge tone={STATE[r.summary.state][1]}>{STATE[r.summary.state][0]}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
    </>
  );
}
