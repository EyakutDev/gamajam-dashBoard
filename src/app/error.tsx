"use client";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/card";

/** Beklenmeyen hata: ayrıntı kullanıcıya gösterilmez, sunucu kaydındaki hatayı bulmaya yarayan kod gösterilir. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main id="icerik" className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-start justify-center px-5 py-16">
      <Eyebrow>Hata</Eyebrow>
      <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">Sayfa açılamadı</h1>
      <p className="mt-3 text-ink-soft">Sorun bizde. Yeniden denemek çoğu zaman yeter; sürerse aşağıdaki kodu organizatöre ilet.</p>
      {error.digest && <p className="mt-2 font-mono text-sm text-muted">Hata kodu: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={reset}>Yeniden dene</Button>
        <ButtonLink href="/" variant="outline">Ana sayfa</ButtonLink>
      </div>
    </main>
  );
}
