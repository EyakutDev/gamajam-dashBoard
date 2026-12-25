import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Pagination } from "@/components/ui/pagination";
import { formatTime } from "@/lib/utils";
import type { Change } from "@/modules/audit/diff";
import { auditEvents, auditFilterSchema, auditGroups, EXPORT_LIMIT, listAudit, PAGE_SIZE, type AuditRow } from "@/modules/audit/service";

const dayName = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", weekday: "long", timeZone: "Europe/Istanbul" });

function Changes({ list }: { list: Change[] }) {
  const items = (
    <dl className="mt-1.5 flex flex-col gap-y-1 text-sm">
      {list.map((c, i) => (
        <div key={i} className="flex flex-wrap gap-x-2">
          <dt className="text-ink-soft">{c.field}:</dt>
          <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
            {c.from !== null && <><span className="sr-only">Eski: </span><del className="text-ink-soft">{c.from}</del> <span aria-hidden>→</span> <span className="sr-only">Yeni: </span></>}
            <span className="font-semibold">{c.to ?? (c.from !== null ? "boş" : "—")}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
  if (list.length <= 3) return items;
  return <details className="mt-1"><summary className="inline-flex min-h-8 cursor-pointer items-center text-sm font-semibold underline">{list.length} alanı göster</summary>{items}</details>;
}

function Entry({ r, admin, historyHref }: { r: AuditRow; admin: boolean; historyHref: string | null }) {
  return (
    <li className="grid gap-x-4 gap-y-1 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[3.5rem_1fr_auto]">
      <time dateTime={r.at.toISOString()} className="pt-0.5 font-mono text-sm text-ink-soft">{formatTime(r.at)}</time>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold">{r.label}</span>
          {r.important && <Badge tone="kraft">Önemli</Badge>}
          <span className="text-sm text-ink-soft">{r.group}</span>
        </div>
        <p className="mt-0.5 text-sm [overflow-wrap:anywhere]">
          {r.target && <>{r.href ? <Link href={r.href} className="font-semibold underline">{r.target}</Link> : <span className="font-semibold">{r.target}</span>} · </>}
          <span className="text-ink-soft">Yapan: </span>{r.actor}
          {admin && r.event && <> · <span className="text-ink-soft">{r.event}</span></>}
          {admin && r.ip && <> · <span className="font-mono text-xs text-ink-soft">IP {r.ip}</span></>}
        </p>
        {r.reason && <p className="mt-1 border-l-4 border-kraft pl-3 text-sm"><span className="text-ink-soft">Gerekçe: </span>{r.reason}</p>}
        {r.hidden && r.action !== "vote.cast" && <p className="mt-1 text-sm text-ink-soft">Puan burada gösterilmez; başvuru sayfasında, kendi değerlendirmenizi gönderince açılır.</p>}
        {r.changes.length > 0 && <Changes list={r.changes} />}
      </div>
      {historyHref && <Link href={historyHref} className="inline-flex min-h-8 items-center self-start text-sm underline" aria-label={`${r.target}: bu kaydın geçmişi`}>Geçmişi</Link>}
    </li>
  );
}

/** Etkinliğin (eventId) ya da tüm sistemin (null) denetim kaydı. Yetki listAudit içinde denetlenir. */
export async function AuditView({ eventId, base, search }: { eventId: string | null; base: string; search: Record<string, string | string[] | undefined> }) {
  const raw = Object.fromEntries(Object.entries(search).filter(([, v]) => typeof v === "string" && v !== "")) as Record<string, string>;
  const f = auditFilterSchema.parse(raw), admin = eventId === null;
  if (!admin) f.etkinlik = undefined;
  const page = Math.min(100_000, Math.max(1, Math.floor(Number(raw.sayfa)) || 1));
  const [{ rows, total }, events] = await Promise.all([listAudit(eventId, f, page), admin ? auditEvents() : null]);
  const active = Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>;
  const filtered = Object.keys(active).length > 0;
  const q = (extra: Record<string, string> = {}) => `${base}?${new URLSearchParams({ ...active, ...extra })}`;
  const file = (format: string) => `/api/denetim?${new URLSearchParams({ ...(eventId && { eventId }), ...active, format })}`;
  const days: { day: string; rows: AuditRow[] }[] = [];
  for (const r of rows) {
    const day = dayName.format(r.at);
    if (days.at(-1)?.day === day) days.at(-1)!.rows.push(r);
    else days.push({ day, rows: [r] });
  }
  const label = "flex min-w-0 flex-col gap-1 text-sm font-semibold";

  return (
    <>
      <PageHeader eyebrow={admin ? "Sistem yöneticisi" : "Organizasyon"} title="Denetim kaydı" description={`${admin ? "Tüm etkinliklerde ve hesaplarda" : "Bu etkinlikte"} kim, neyi, ne zaman değiştirdi. Kayıtlar düzenlenemez ve silinemez.`} actions={<><a href={file("xlsx")} className={buttonClass("outline", "sm")}>Excel</a><a href={file("csv")} className={buttonClass("outline", "sm")}>CSV</a></>} />
      {/* key: bağlantıyla (Temizle, Geçmişi) gelindiğinde form eski seçimleri göstermesin */}
      <form key={JSON.stringify(active)} method="get" action={base} role="search" aria-label="Denetim kaydı süzgeçleri" className="mb-6 flex flex-wrap items-end gap-2">
        {f.kayit && <input type="hidden" name="kayit" value={f.kayit} />}
        <label className={label}>Konu
          <Select name="konu" id="d-konu" defaultValue={f.konu ?? ""} className="w-auto max-w-64 font-normal"><option value="">Tümü</option>{auditGroups(eventId).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </label>
        {events && <label className={label}>Etkinlik
          <Select name="etkinlik" id="d-etkinlik" defaultValue={f.etkinlik ?? ""} className="w-auto max-w-64 font-normal"><option value="">Tümü</option><option value="sistem">Etkinlik dışı</option>{events.map((e) => <option key={e.id} value={e.id}>{e.year} · {e.name}</option>)}</Select>
        </label>}
        <label className={label}>İşlemi yapan
          <Input name="kisi" id="d-kisi" defaultValue={f.kisi} placeholder={admin ? "Ad ya da e-posta" : "Ad soyad"} className="w-44 font-normal" />
        </label>
        <label className={label}>İlk gün<Input type="date" name="bas" id="d-bas" defaultValue={f.bas} className="w-40 font-normal" /></label>
        <label className={label}>Son gün<Input type="date" name="bit" id="d-bit" defaultValue={f.bit} className="w-40 font-normal" /></label>
        <label className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold"><input type="checkbox" name="onemli" value="1" defaultChecked={!!f.onemli} className="size-5 accent-[var(--pine)]" /> Yalnızca önemli</label>
        <button className={buttonClass("outline")}>Süz</button>
        {filtered && <ButtonLink href={base} variant="ghost">Temizle</ButtonLink>}
      </form>
      {f.kayit && <p className="mb-4 rounded-[12px] border-2 border-kraft bg-kraft/10 p-3 text-sm">Tek kaydın geçmişine bakıyorsunuz{rows[0]?.target ? <>: <strong>{rows[0].target}</strong></> : ""}.</p>}
      <p className="mb-3 text-sm text-ink-soft" role="status">{total.toLocaleString("tr-TR")} kayıt{total > EXPORT_LIMIT ? `; dosyaya en yeni ${EXPORT_LIMIT.toLocaleString("tr-TR")} kayıt yazılır` : ""}</p>
      {rows.length === 0 ? <EmptyState title="Kayıt bulunamadı">{filtered ? "Süzgeçleri değiştirip yeniden deneyin." : "Bu etkinlikte yapılan işlemler burada görünecek."}</EmptyState> : days.map((d) => (
        <section key={d.day} aria-label={d.day} className="mb-6">
          <h2 className="mb-2 text-lg font-extrabold">{d.day}</h2>
          <ol className="rounded-[14px] border-2 border-ink bg-card">{d.rows.map((r) => <Entry key={r.id} r={r} admin={admin} historyHref={r.historyKey && !f.kayit ? `${base}?${new URLSearchParams({ kayit: r.historyKey })}` : null} />)}</ol>
        </section>
      ))}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} href={(p) => q({ sayfa: String(p) })} />
    </>
  );
}
