import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sayfa bulunamadı" };

/** Yetkisiz kaynaklar da buraya düşer; bu yüzden metin "yok" ile "yetkin yok" arasında ayrım yapmaz. */
export default function NotFound() {
  return (
    <main id="icerik" className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center px-5 py-16">
      <Eyebrow>404</Eyebrow>
      <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">Bu yol bir yere çıkmıyor</h1>
      <p className="mt-3 text-ink-soft">Sayfa taşınmış ya da silinmiş olabilir, ya da bu hesapla görme iznin yok.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink href="/">Ana sayfa</ButtonLink>
        <ButtonLink href="/panel" variant="outline">Panelim</ButtonLink>
      </div>
    </main>
  );
}
