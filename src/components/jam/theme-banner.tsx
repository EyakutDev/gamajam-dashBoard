import type { ThemeView } from "@/modules/jam/control";
import { formatDate } from "@/lib/utils";
import { Countdown } from "@/components/sketch/countdown";

/** Tema kartı: açıklanmadan önce yalnızca geri sayım; metin sunucudan hiç gönderilmez. */
export function ThemeBanner({ theme }: { theme: ThemeView }) {
  const now = new Date().toISOString();
  if (theme.state === "NONE") return <p className="text-sm text-muted">Tema henüz belirlenmedi.</p>;
  if (theme.state === "HIDDEN")
    return (
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-muted">Tema mühürlü · {formatDate(theme.revealAt, true)}</p>
        <div className="mt-2"><Countdown target={theme.revealAt.toISOString()} serverNow={now} doneText="Açıklandı! Sayfayı yenileyin." /></div>
      </div>
    );
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-wider text-muted">Jam teması</p>
      <p className="mt-1 font-heading text-4xl font-extrabold leading-tight">“{theme.title}”</p>
      {theme.description && <p className="mt-2 max-w-2xl whitespace-pre-line text-ink-soft">{theme.description}</p>}
    </div>
  );
}

const STATE = { NOT_SET: "Jam tarihleri belirlenmedi", NOT_STARTED: "Jam başlamadı", OPEN: "Teslim açık", CLOSED: "Teslim kapandı" } as const;

export function JamClock({ state, jamStart, jamEnd }: { state: keyof typeof STATE; jamStart: Date | null; jamEnd: Date | null }) {
  const now = new Date().toISOString();
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-wider text-muted">{STATE[state]}</p>
      {state === "NOT_STARTED" && jamStart && <Countdown target={jamStart.toISOString()} serverNow={now} compact doneText="Başladı!" />}
      {state === "OPEN" && jamEnd && <><Countdown target={jamEnd.toISOString()} serverNow={now} compact doneText="Süre doldu" /><p className="mt-1 text-xs text-muted">Bitiş: {formatDate(jamEnd, true)}</p></>}
      {state === "CLOSED" && jamEnd && <p className="text-sm">Bitti: {formatDate(jamEnd, true)}</p>}
    </div>
  );
}
