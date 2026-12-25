import { formatDate } from "@/lib/utils";
import { myCertificates } from "@/modules/certificates/service";
import { KIND_LABEL } from "@/modules/certificates/logic";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Belgelerim" };

export default async function MyCertificatesPage() {
  const items = await myCertificates();
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10">
      <PageHeader eyebrow="Tüm etkinlikler" title="Belgelerim" description="Katılım, görev ve ödül belgelerin. Her belgenin QR kodu herkese açık doğrulama sayfasını açar." />
      {!items.length ? (
        <EmptyState title="Henüz belgen yok">Belgeler, etkinlik sonuçları açıklandıktan sonra koşulları sağlayanlara düzenlenir ve sana bildirim gelir.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((c) => (
            <li key={c.id}>
              <Card className={c.revokedAt ? "border-dashed" : ""}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-muted">{c.event.name} · {c.event.year}<Badge>{KIND_LABEL[c.kind]}</Badge>{c.revokedAt ? <Badge tone="danger">İptal edildi</Badge> : <Badge tone="pine">Geçerli</Badge>}</p>
                    <h2 className="mt-1 text-xl font-extrabold">{c.title}</h2>
                    <p className="mt-1 max-w-prose text-sm">{c.body}</p>
                    <p className="mt-2 font-mono text-xs text-ink-soft">{c.number} · {formatDate(c.issuedAt)}</p>
                    {c.revokedAt && <p className="mt-2 text-sm text-danger">{formatDate(c.revokedAt)} tarihinde iptal edildi. Gerekçe: {c.revokeReason}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a href={`/api/belge/${c.id}`} target="_blank" rel="noreferrer" className={buttonClass("outline", "sm")}>Aç</a>
                    {!c.revokedAt && <a href={`/api/belge/${c.id}?indir=1`} className={buttonClass("primary", "sm")}>PDF indir</a>}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
