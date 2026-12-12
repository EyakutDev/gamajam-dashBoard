import { Card, CardTitle } from "./ui/card";
import { CopyButton } from "./ui/form";
import { buttonClass } from "./ui/button";

/** Kişiye özel, imzalı iCal aboneliği. Bağlantı gizli tutulmalı; eğitim değişince takvim kendiliğinden güncellenir. */
export function CalendarSubscribe({ url }: { url: string }) {
  const webcal = url.replace(/^https?:\/\//, "webcal://");
  return (
    <Card>
      <CardTitle as="h2">Takvimine ekle</CardTitle>
      <p className="mt-1 text-sm text-ink-soft">Telefon, Outlook ya da Google Takvim’e abone ol; saat değişiklikleri ve iptaller otomatik yansır. Bağlantı sana özeldir, paylaşma.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={webcal} className={buttonClass("accent", "sm")}>Takvim uygulamasında aç</a>
        <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm")}>Google Takvim ↗</a>
        <a href={url} className={buttonClass("ghost", "sm")} download>.ics indir</a>
        <CopyButton text={url} label="Bağlantıyı kopyala" />
      </div>
    </Card>
  );
}
