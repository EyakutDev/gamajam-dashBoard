import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { publicGame } from "@/modules/jam/games";
import { voteState } from "@/modules/jam/votes";
import { buildDownloadAction, castVoteAction } from "@/modules/jam/actions";
import { GamePlayer } from "@/components/jam/game-player";
import { youtubeEmbed } from "@/lib/youtube";
import { TranscriptButton } from "@/components/transcript-button";
import { PixelBits } from "@/components/story/pixel-art";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, CardTitle, Eyebrow } from "@/components/ui/card";
import { Badge, Stamp } from "@/components/ui/badge";

const load = cache(async (slug: string) => {
  try {
    return await publicGame(slug);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") return null;
    throw e;
  }
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await load((await params).slug);
  if (!d) return { title: "Oyun bulunamadı" };
  return { title: d.game.title, description: d.game.description.slice(0, 160), openGraph: d.coverUrl ? { images: [d.coverUrl] } : undefined, robots: d.game.isPublished ? undefined : { index: false } };
}

export default async function GamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await load(slug);
  if (!d) notFound();
  const g = d.game;
  const vote = g.isPublished && g.finalSubmission ? await voteState(g.eventId) : null;
  const trailer = youtubeEmbed(g.trailerUrl);
  const awards = [...g.awards].sort((a, b) => a.place - b.place);

  return (
    <div className="relative mx-auto max-w-6xl px-4 py-10">
      <PixelBits seed={g.slug} count={4} />
      <Link href="/oyunlar" className="text-sm underline">← Tüm oyunlar</Link>
      {!g.isPublished && <p role="status" className="mt-3 rounded-[10px] border-2 border-kraft bg-kraft/10 p-3 text-sm font-semibold">Ön izleme: bu oyun henüz yayımlanmadı, yalnızca takım, organizatör ve jüri görebilir.</p>}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow><Link className="underline" href={`/etkinlik/${g.event.slug}`}>{g.event.name}</Link> · {g.team.name}</Eyebrow>
          <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">{g.title}</h1>
          <p className="mt-2 flex flex-wrap gap-1.5">
            {g.genre && <Badge>{g.genre}</Badge>}
            {g.engine && <Badge tone="info">{g.engine}</Badge>}
            {d.playUrl && <Badge tone="pine">Tarayıcıda oynanır</Badge>}
          </p>
        </div>
        {awards.length > 0 && <div className="flex flex-wrap gap-2">{awards.map((a) => <Stamp key={a.id} tone={a.place === 1 ? "accent" : "kraft"}>{a.place}. {a.category.name}</Stamp>)}</div>}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {d.playUrl ? <GamePlayer src={d.playUrl} title={g.title} /> : d.coverUrl ? <img src={d.coverUrl} alt={`${g.title} kapak görseli`} className="aspect-video w-full rounded-[12px] border-2 border-ink object-cover" /> : null}
          <Card>
            <CardTitle>Oyun hakkında</CardTitle>
            <p className="mt-2 whitespace-pre-line">{g.description}</p>
            {g.instructions && <><h3 className="mt-5 font-heading text-lg font-extrabold">Nasıl oynanır</h3><p className="whitespace-pre-line">{g.instructions}</p></>}
          </Card>
          {d.shots.length > 0 && (
            <ul aria-label="Ekran görüntüleri" className="grid gap-3 sm:grid-cols-2">
              {d.shots.map((s, i) => <li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer"><img src={s.url} alt={`${g.title} ekran görüntüsü ${i + 1}`} loading="lazy" className="aspect-video w-full rounded-[10px] border-2 border-ink object-cover" /></a></li>)}
            </ul>
          )}
          {trailer && (
            <div className="aspect-video overflow-hidden rounded-[12px] border-2 border-ink">
              <iframe src={trailer} title={`${g.title} tanıtım videosu`} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen className="size-full" />
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          {vote && vote.enabled && (
            <Card raised>
              <CardTitle as="h3">Halkın favorisi</CardTitle>
              {vote.mine ? (
                <p className="mt-2 text-sm">Oyunuzu <strong>{vote.mine.game.title}</strong> için kullandınız. Teşekkürler!</p>
              ) : !vote.open ? (
                <p className="mt-2 text-sm text-muted">{vote.startsAt && new Date(vote.startsAt) > new Date() ? `Oylama ${formatDate(vote.startsAt, true)} tarihinde açılacak.` : "Oylama kapandı."}</p>
              ) : !vote.loggedIn ? (
                <p className="mt-2 text-sm">Oy vermek için <Link className="underline" href={`/giris?next=/oyun/${g.slug}`}>giriş yapın</Link>. Her hesap etkinlikte bir oy verebilir.</p>
              ) : d.isMember ? (
                <p className="mt-2 text-sm text-muted">Kendi takımınızın oyununa oy veremezsiniz.</p>
              ) : (
                <ActionForm action={castVoteAction.bind(null, g.id, g.slug)} confirm={`Bu etkinlikteki tek oyunuzu “${g.title}” için kullanmak istiyor musunuz? Oy geri alınamaz.`} className="mt-3">
                  <SubmitButton variant="accent">♥ Bu oyuna oy ver</SubmitButton>
                </ActionForm>
              )}
              {vote.endsAt && vote.open && <p className="mt-2 text-xs text-muted">Son: {formatDate(vote.endsAt, true)}</p>}
            </Card>
          )}
          <Card>
            <CardTitle as="h3">Bağlantılar</CardTitle>
            <div className="mt-3 flex flex-col items-start gap-2">
              {g.finalSubmission?.buildFileId && <TranscriptButton action={buildDownloadAction.bind(null, g.id)} label="Oyunu indir (ZIP)" />}
              {g.downloadUrl && <a className="underline" href={g.downloadUrl} target="_blank" rel="noopener noreferrer nofollow">Harici indirme ↗</a>}
              {g.repoUrl && <a className="underline" href={g.repoUrl} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu ↗</a>}
            </div>
            {g.technologies && <p className="mt-3 text-sm"><span className="text-muted">Teknolojiler:</span> {g.technologies}</p>}
            {g.finalSubmission && <p className="mt-1 text-xs text-muted">Sürüm v{g.finalSubmission.version} · {formatDate(g.finalSubmission.createdAt, true)}</p>}
          </Card>
          <Card>
            <CardTitle as="h3">{g.team.name}</CardTitle>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm">
              {g.credits.map((c) => (
                <li key={c.id}>
                  <strong>{c.user.firstName} {c.user.lastName}</strong>
                  {c.user.githubUsername && <a className="ml-1 font-mono text-xs underline" href={`https://github.com/${c.user.githubUsername}`} target="_blank" rel="noopener noreferrer nofollow">@{c.user.githubUsername}</a>}
                  <br /><span className="text-ink-soft">{c.roleText}</span>
                </li>
              ))}
              {!g.credits.length && <li className="text-muted">Ekip bilgisi girilmemiş.</li>}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
