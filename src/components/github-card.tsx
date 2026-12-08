import type { GithubResult } from "@/modules/github/service";
import { formatDate } from "@/lib/utils";
import { Badge } from "./ui/badge";

/** Başvuranın GitHub profili: oyun projeleri, diller, etkinlik. Organizatör tek tıkla profile/depolara gider. */
export function GithubCard({ result, username }: { result: GithubResult; username: string | null }) {
  if (result.status === "none") return <p className="text-sm text-muted">GitHub kullanıcı adı verilmemiş.</p>;
  if (result.status === "not_found") return <p className="text-sm text-danger">GitHub’da <strong>@{username}</strong> bulunamadı. {result.note}</p>;
  if (result.status !== "ok" && result.status !== "stale") return <p className="text-sm text-kraft">GitHub’a şu an ulaşılamıyor: {result.note} <a className="underline" href={`https://github.com/${username}`} target="_blank" rel="noopener noreferrer">Profili doğrudan aç ↗</a></p>;
  const d = result.data;
  return (
    <div className="flex flex-col gap-4">
      {result.status === "stale" && <p className="rounded-lg border border-kraft bg-kraft/10 px-2 py-1 text-xs text-kraft">Son başarılı veri ({formatDate(result.fetchedAt, true)}) gösteriliyor. {result.note}</p>}
      <div className="flex items-center gap-3">
        <img src={d.avatarUrl} alt="" width={48} height={48} className="size-12 rounded-full border-2 border-ink" />
        <div className="min-w-0">
          <a href={d.profileUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{d.name ?? d.username} <span className="font-mono text-sm text-muted">@{d.username}</span> ↗</a>
          {d.bio && <p className="line-clamp-2 text-xs text-ink-soft">{d.bio}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-4 gap-2 text-center text-xs">
        {[["Depo", d.publicRepos], ["Yıldız", d.totalStars], ["Son 1 yıl aktif", d.activeReposLastYear], ["Takipçi", d.followers]].map(([l, v]) => (
          <div key={l as string} className="rounded-lg border border-line bg-paper p-2"><dd className="font-heading text-lg font-extrabold">{v}</dd><dt className="text-muted">{l}</dt></div>
        ))}
      </dl>
      {d.signals.length > 0 && <ul className="flex flex-wrap gap-1.5">{d.signals.map((s) => <li key={s}><Badge tone="pine">{s}</Badge></li>)}</ul>}
      {d.languages.length > 0 && (
        <div>
          <p className="mb-1 font-mono text-[11px] font-bold uppercase text-muted">Diller</p>
          <div className="flex h-3 overflow-hidden rounded-full border border-ink">
            {d.languages.slice(0, 6).map((l, i) => <span key={l.name} title={`${l.name} %${l.percent}`} style={{ width: `${l.percent}%`, background: ["var(--accent)", "var(--pine)", "var(--kraft)", "var(--info)", "var(--highlight)", "var(--muted)"][i] }} />)}
          </div>
          <p className="mt-1 text-xs text-ink-soft">{d.languages.slice(0, 6).map((l) => `${l.name} %${l.percent}`).join(" · ")}</p>
        </div>
      )}
      <div>
        <p className="mb-1 font-mono text-[11px] font-bold uppercase text-muted">Oyunla ilgili depolar ({d.gameRepos.length})</p>
        {d.gameRepos.length === 0 ? <p className="text-xs text-muted">Bulunamadı.</p> : (
          <ul className="flex flex-col gap-1.5">
            {d.gameRepos.slice(0, 6).map((r) => (
              <li key={r.url} className="text-sm">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{r.name}</a>
                <span className="ml-1 text-xs text-muted">{r.language ?? ""} · ★{r.stars} · {formatDate(r.pushedAt)}</span>
                {r.homepage && <a href={r.homepage} target="_blank" rel="noopener noreferrer nofollow" className="ml-1 text-xs underline">demo ↗</a>}
                {r.description && <p className="line-clamp-1 text-xs text-ink-soft">{r.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {d.topRepos.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Öne çıkan diğer depolar</summary>
          <ul className="mt-2 flex flex-col gap-1">{d.topRepos.slice(0, 8).map((r) => <li key={r.url} className="text-sm"><a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">{r.name}</a> <span className="text-xs text-muted">{r.language} · ★{r.stars}</span></li>)}</ul>
        </details>
      )}
      <p className="text-[11px] text-muted">Hesap açılışı {formatDate(d.createdAt)} · son push {formatDate(d.lastPushAt)} · veri {formatDate(result.fetchedAt, true)}</p>
    </div>
  );
}
