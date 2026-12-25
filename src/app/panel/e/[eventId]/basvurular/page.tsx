import Link from "next/link";
import { db } from "@/lib/db";
import { requirePanelRole } from "@/modules/panel/context";
import { listApplications, listFilterSchema } from "@/modules/applications/review";
import { recomputeAllAction } from "@/modules/applications/actions";
import { CATEGORY_LABEL } from "@/modules/applications/selection";
import { AppStatusBadge, APP_STATUS, LIST_LABEL } from "@/components/application-status";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge, Stamp } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { ButtonLink, buttonClass } from "@/components/ui/button";

export const metadata = { title: "Başvurular" };
const PAGE = 25;

export default async function ApplicationsPage({ params, searchParams }: { params: Promise<{ eventId: string }>; searchParams: Promise<Record<string, string>> }) {
  const { eventId } = await params;
  await requirePanelRole(eventId, "ORGANIZER");
  const sp = await searchParams;
  const clean = Object.fromEntries(Object.entries(sp).filter(([, v]) => v !== ""));
  const parsed = listFilterSchema.safeParse(clean);
  const f = parsed.success ? parsed.data : listFilterSchema.parse({});
  const [{ items, total }, faculties, criteriaCount] = await Promise.all([
    listApplications(eventId, f, PAGE),
    db.faculty.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.criterion.count({ where: { eventId, scope: "APPLICATION", isActive: true } }),
  ]);
  const B = `/panel/e/${eventId}/basvurular`;
  const qs = (over: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams(Object.entries({ ...clean, ...over }).filter(([, v]) => v !== undefined && v !== "") as [string, string][]);
    return `${B}?${u}`;
  };
  const sel = "rounded-[10px] border-2 border-ink bg-card px-2 py-2 text-sm";

  return (
    <>
      <PageHeader
        eyebrow="Seçim süreci"
        title="Başvurular"
        description="Her başvuruyu bağımsız puanlayın. Diğer organizatörlerin puanları, siz kendi değerlendirmenizi gönderene kadar gizlidir."
        actions={
          <>
            <a href={`/api/export/applications?eventId=${eventId}&format=xlsx`} className={buttonClass("outline", "sm")}>Excel</a>
            <a href={`/api/export/applications?eventId=${eventId}&format=csv`} className={buttonClass("outline", "sm")}>CSV</a>
            <ActionForm action={recomputeAllAction.bind(null, eventId)}><SubmitButton size="sm" variant="ghost">Puanları yeniden hesapla</SubmitButton></ActionForm>
            <ButtonLink href={`/panel/e/${eventId}/kabul`} size="sm" variant="pine">Seçim ve kabul →</ButtonLink>
          </>
        }
      />
      {criteriaCount === 0 && (
        <p className="mb-4 rounded-[12px] border-2 border-kraft bg-kraft/10 p-3 text-sm">Henüz değerlendirme kriteri yok. <Link className="underline" href={`/panel/e/${eventId}/kriterler`}>Kriterleri tanımlayın</Link>.</p>
      )}
      <form key={JSON.stringify(f)} method="get" className="mb-4 flex flex-wrap items-end gap-2" role="search" aria-label="Başvuru filtreleri">
        <label className="flex flex-col text-xs font-semibold">Ara
          <input name="q" defaultValue={f.q} placeholder="Ad, no, e-posta, bölüm" className={`${sel} w-56`} />
        </label>
        <label className="flex flex-col text-xs font-semibold">Kategori
          <select name="category" defaultValue={f.category ?? ""} className={sel}><option value="">Tümü</option><option value="PROGRAMMER">Programcı</option><option value="DESIGNER">Tasarımcı</option></select>
        </label>
        <label className="flex flex-col text-xs font-semibold">Durum
          <select name="status" defaultValue={f.status ?? ""} className={sel}><option value="">Doğrulanmış tümü</option>{Object.entries(APP_STATUS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="flex flex-col text-xs font-semibold">Sınıf
          <select name="classYear" defaultValue={f.classYear ?? ""} className={sel}><option value="">Tümü</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <label className="flex flex-col text-xs font-semibold">Fakülte
          <select name="facultyId" defaultValue={f.facultyId ?? ""} className={`${sel} max-w-48`}><option value="">Tümü</option>{faculties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </label>
        <label className="flex flex-col text-xs font-semibold">Benim
          <select name="mine" defaultValue={f.mine ?? ""} className={sel}><option value="">Tümü</option><option value="todo">Puanlamadıklarım</option><option value="done">Puanladıklarım</option></select>
        </label>
        <label className="flex flex-col text-xs font-semibold">Sırala
          <select name="sort" defaultValue={f.sort} className={sel}><option value="score">Puan</option><option value="date">Başvuru tarihi</option><option value="name">Ad</option><option value="gpa">Ortalama</option></select>
        </label>
        <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" name="prev" value="1" defaultChecked={!!f.prev} className="size-4" /> Önceki yıl reddedilen</label>
        <button className={buttonClass("primary", "sm")}>Uygula</button>
        <Link href={B} className={buttonClass("ghost", "sm")}>Temizle</Link>
      </form>

      {items.length === 0 ? (
        <EmptyState title="Bu filtreyle başvuru yok">Filtreleri değiştirin ya da başvuru döneminin açık olduğundan emin olun.</EmptyState>
      ) : (
        <Table caption="Başvurular">
          <thead><tr><Th>Aday</Th><Th>Bölüm / sınıf</Th><Th>Kategori</Th><Th>AGNO</Th><Th>GitHub</Th><Th>Değerlendirme</Th><Th>Puan</Th><Th>Durum</Th></tr></thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id} className="hover:bg-paper">
                <Td>
                  <Link href={`${B}/${a.id}`} className="font-semibold underline-offset-2 hover:underline">{a.firstName} {a.lastName}</Link>
                  <div className="font-mono text-xs text-muted">{a.studentNo}</div>
                  <div className="mt-1 flex gap-1">
                    {a.previouslyRejected && <Stamp tone="kraft" tilt={-2}>Önceki red</Stamp>}
                    {a.studentVerifiedAt && <Badge tone="pine">Öğrenci ✓</Badge>}
                  </div>
                </Td>
                <Td>{a.department.name}<div className="text-xs text-muted">{a.classYear}. sınıf</div></Td>
                <Td>{CATEGORY_LABEL[a.category]}</Td>
                <Td className="font-mono">{a.gpa.toFixed(2)}</Td>
                <Td>{a.githubUsername ? <a href={`https://github.com/${a.githubUsername}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs underline">@{a.githubUsername} ↗</a> : <span className="text-muted">—</span>}</Td>
                <Td>{a.reviewedByMe ? <Badge tone="pine">Puanladım</Badge> : <Badge tone="highlight">Bekliyor</Badge>}<div className="mt-1 text-xs text-muted">{a.reviewCount} değerlendirme</div></Td>
                <Td className="font-mono font-bold">{a.finalScore != null ? Number(a.finalScore).toFixed(1) : "—"}</Td>
                <Td><AppStatusBadge status={a.status} />{a.selectionList !== "NONE" && <div className="mt-1 text-xs text-muted">{LIST_LABEL[a.selectionList]} listesi</div>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={f.page} pageSize={PAGE} total={total} href={(p) => qs({ page: p })} />
    </>
  );
}
