import type { Metadata } from "next";
import { toSafeError } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { verify } from "@/modules/certificates/service";
import { KIND_LABEL } from "@/modules/certificates/logic";
import { Card } from "@/components/ui/card";
import { Stamp } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";

// Kişi adı içerdiği için sonuç sayfaları arama motorlarına kapalı
export const metadata: Metadata = { title: "Belge doğrula", robots: { index: false }, referrer: "no-referrer" };

async function lookup(no: string) {
  try {
    return await verify(no);
  } catch (e) {
    return { state: "error" as const, message: toSafeError(e).message };
  }
}

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ no?: string | string[] }> }) {
  const sp = await searchParams;
  const no = (Array.isArray(sp.no) ? sp.no[0] : sp.no)?.trim().slice(0, 40) ?? "";
  const r = no ? await lookup(no) : null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-12">
      <h1 className="text-4xl font-extrabold sm:text-5xl">Belge doğrula</h1>
      <p className="mt-3 text-ink-soft">Belgenin üzerindeki QR kodu okutun ya da belge numarasını yazın.</p>
      <form className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-sm font-semibold">Belge numarası
          <input name="no" defaultValue={no} required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="GJ-2026-XXXXX-XXXXX" className="w-full rounded-[10px] border-2 border-ink bg-card px-3 py-2.5 font-mono" />
        </label>
        <button type="submit" className={buttonClass("primary", "md")}>Doğrula</button>
      </form>
      <div aria-live="polite" className="mt-8">
        {r && "cert" in r && r.cert && (
          <Card raised>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-2xl font-extrabold">{r.state === "valid" ? "Bu belge geçerli" : "Bu belge iptal edilmiş"}</h2>
              <Stamp tone={r.state === "valid" ? "pine" : "accent"}>{r.state === "valid" ? "Geçerli" : "Geçersiz"}</Stamp>
            </div>
            {r.state === "revoked" && <p className="mt-2 text-sm text-danger">Belge {formatDate(r.cert.revokedAt)} tarihinde iptal edildi; elinizdeki kopya geçerli sayılmaz.</p>}
            <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
              {([["Ad soyad", r.cert.holderName], ["Belge", `${r.cert.title} (${KIND_LABEL[r.cert.kind]})`], ["Etkinlik", `${r.cert.event.name} · ${r.cert.event.year}`], ["Düzenlenme", formatDate(r.cert.issuedAt)], ["Numara", r.cert.number]] as const).map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
          </Card>
        )}
        {r?.state === "missing" && <Card><h2 className="text-xl font-extrabold">Bu numarayla belge yok</h2><p className="mt-1 text-sm">Numarayı belgedekiyle karşılaştırın. Doğru yazıldıysa belge bu sistemden verilmemiştir.</p></Card>}
        {r?.state === "invalid" && <Card><h2 className="text-xl font-extrabold">Numara eksik ya da hatalı</h2><p className="mt-1 text-sm">Belge numarası GJ-2026-XXXXX-XXXXX biçimindedir. 0, O, 1, I ve L karakterleri kullanılmaz.</p></Card>}
        {r?.state === "error" && <Card><p role="alert">{r.message}</p></Card>}
      </div>
    </div>
  );
}
