import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, type ReactNode } from "react";
import { formatDate, renderTemplate } from "@/lib/utils";
import { youtubeEmbed } from "@/lib/youtube";
import { getArchive } from "@/modules/archive/service";
import { SPONSOR_LABEL } from "@/modules/events/labels";
import { PHASE_SCENE, readStory, splitBoxes } from "@/modules/story/content";
import { EventThemeScope } from "@/components/event-theme";
import { StoryHome } from "@/components/story/story-home";
import { Badge } from "@/components/ui/badge";

const load = cache(getArchive);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await load((await params).slug);
  return a ? { title: `${a.event.name} arşivi`, description: a.event.description.slice(0, 160) } : { title: "Arşiv kaydı bulunamadı" };
}

function Section({ id, title, children, band }: { id: string; title: string; children: ReactNode; band?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-b`} className={band ? "scroll-mt-4 border-y-2 border-ink bg-card" : "scroll-mt-4"}>
      <div className="mx-auto max-w-6xl px-5 py-12">
        <h2 id={`${id}-b`} className="text-3xl sm:text-4xl">{title}</h2>
        <div className="mt-6">{children}</div>
      </div>
    </section>
  );
}

const range = (a: Date | null, b: Date | null) => (a ? (b ? `${formatDate(a)} – ${formatDate(b)}` : formatDate(a)) : null);
const hours = (min: number) => `${(Math.round(min / 6) / 10).toLocaleString("tr-TR")} saat`;

export default async function ArchiveEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const { event: e, stats: s, people } = a;
  const story = readStory(e.activeTheme?.story);
  const dates = [["Başvuru", range(e.applicationStart, e.applicationEnd)], ["Eğitim kampı", range(e.trainingStart, e.trainingEnd)], ["Game Jam", range(e.jamStart, e.jamEnd)], ["Sonuçlar", range(e.resultsAt, null)], ["Yer", e.location]].filter(([, v]) => v);
  const crew = [["Organizatörler", people.organizers], ["Eğitmenler", people.instructors], ["Yardımcı eğitmenler", people.assistants], ["Jüri", people.jury]].filter(([, v]) => v!.length) as [string, string[]][];
  const videos = a.videos.map((v) => ({ ...v, embed: youtubeEmbed(v.url) })).filter((v) => v.embed);
  const nav = [
    a.awards.length && ["kazananlar", "Kazananlar"], a.games.length && ["oyunlar", "Oyunlar"], a.teams.length && ["takimlar", "Takımlar"], a.trainings.length && ["egitimler", "Eğitim programı"],
    (a.photos.length || videos.length) && ["medya", "Fotoğraf ve video"], crew.length && ["kadro", "Kadro"], ["sayilar", "Sayılarla"],
  ].filter(Boolean) as [string, string][];
  const max = Math.max(1, ...s.departments.map((d) => d.n));

  return (
    <EventThemeScope theme={e.activeTheme}>
      {story.enabled ? (
        <StoryHome
          town={story.town} {...PHASE_SCENE.COMPLETED}
          lines={splitBoxes(renderTemplate(story.texts.phaseCOMPLETED, { town: story.town, eventName: e.name, programmers: s.programmers, designers: s.designers, deadline: formatDate(e.applicationEnd) }))}
          links={a.games.length ? [{ href: "#oyunlar", label: "Oyunlara bak" }] : [{ href: "/arsiv", label: "Arşive dön" }]}
        >
          <h1>{e.name}</h1>
          <Badge tone="highlight">{e.year}</Badge>
        </StoryHome>
      ) : (
        <header className="mx-auto max-w-6xl px-5 pt-14"><p className="font-bold text-muted">{e.year}</p><h1 className="mt-1 text-5xl sm:text-6xl">{e.name}</h1></header>
      )}

      <div className="mx-auto max-w-6xl px-5 py-10">
        <Link href="/arsiv" className="text-sm underline">← Bütün arşiv</Link>
        <div className="mt-5 grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div>
            <p className="max-w-[68ch] whitespace-pre-line text-lg leading-relaxed">{e.description}</p>
            {a.jamTheme && (
              <div className="mt-6 border-l-8 border-accent bg-card px-5 py-4">
                <p className="text-sm text-ink-soft">Jam teması</p>
                <p className="font-heading text-4xl leading-none">{a.jamTheme.title}</p>
                {a.jamTheme.description && <p className="mt-2 max-w-[60ch] whitespace-pre-line text-ink-soft">{a.jamTheme.description}</p>}
              </div>
            )}
          </div>
          <dl className="h-fit divide-y-2 divide-line border-y-2 border-ink">
            {dates.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 py-2.5"><dt className="text-ink-soft">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>
        </div>
        <nav aria-label="Sayfa içi" className="mt-8 flex flex-wrap gap-2">
          {nav.map(([id, t]) => <a key={id} href={`#${id}`} className="border-2 border-ink bg-card px-3 py-1.5 text-sm font-semibold hover:bg-highlight hover:text-[#1b2c25]">{t}</a>)}
        </nav>
      </div>

      {a.awards.length > 0 && (
        <Section id="kazananlar" title="Kazananlar" band>
          <div className="grid gap-8 md:grid-cols-2">
            {a.awards.map((c) => (
              <div key={c.id}>
                <h3 className="text-2xl">{c.name}</h3>
                <ol className="mt-3 divide-y-2 divide-line border-y-2 border-ink">
                  {c.awards.map((w) => (
                    <li key={w.place} className="flex items-center gap-4 py-3">
                      <span className={`flex size-11 shrink-0 items-center justify-center border-2 border-ink font-heading text-2xl ${w.place === 1 ? "bg-highlight text-[#1b2c25]" : "bg-paper"}`}>{w.place}<span className="sr-only">. sıra</span></span>
                      <span className="min-w-0"><Link href={`/oyun/${w.game.slug}`} className="font-bold underline">{w.game.title}</Link><span className="block text-sm text-ink-soft">{w.game.team.name}</span></span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </Section>
      )}

      {a.games.length > 0 && (
        <Section id="oyunlar" title="Oyunlar">
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {a.games.map((g) => (
              <li key={g.id}>
                <Link href={`/oyun/${g.slug}`} className="block h-full border-2 border-ink bg-card transition-transform hover:-translate-y-0.5 hover:shadow-hard">
                  {g.coverUrl ? <img src={g.coverUrl} alt="" loading="lazy" className="aspect-video w-full border-b-2 border-ink object-cover" /> : <span aria-hidden="true" className="flex aspect-video items-center justify-center border-b-2 border-ink bg-highlight font-heading text-5xl text-[#1b2c25]">{g.title.slice(0, 2)}</span>}
                  <span className="block p-4">
                    <strong className="block text-lg">{g.title}</strong>
                    <span className="text-sm text-muted">{g.team.name}</span>
                    <span className="mt-2 line-clamp-2 text-sm text-ink-soft">{g.description}</span>
                    <span className="mt-3 flex flex-wrap gap-1.5">{g.genre && <Badge>{g.genre}</Badge>}{g.finalSubmission?.isHtml5 && <Badge tone="pine">Tarayıcıda oynanır</Badge>}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {a.teams.length > 0 && (
        <Section id="takimlar" title="Takımlar" band>
          <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {a.teams.map((t) => (
              <li key={t.id} className="border-t-2 border-ink pt-3">
                <h3 className="text-2xl">{t.name}</h3>
                {t.description && <p className="mt-1 text-sm text-ink-soft">{t.description}</p>}
                <ul className="mt-2 space-y-1">{t.members.map((m) => <li key={m.id} className="flex justify-between gap-3"><span>{m.name}</span><span className="text-sm text-muted">{m.category === "PROGRAMMER" ? "Programcı" : "Tasarımcı"}</span></li>)}</ul>
                {t.game && <p className="mt-2 text-sm">Oyunu: <Link href={`/oyun/${t.game.slug}`} className="font-semibold underline">{t.game.title}</Link></p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {a.trainings.length > 0 && (
        <Section id="egitimler" title="Eğitim programı">
          <ol className="divide-y-2 divide-line border-y-2 border-ink">
            {a.trainings.map((t) => (
              <li key={t.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[150px_minmax(0,1fr)_auto]">
                <span className="text-sm text-muted">{formatDate(t.startsAt)}</span>
                <span><strong className="block">{t.title}</strong>{t.description && <span className="block max-w-[68ch] text-sm text-ink-soft">{t.description}</span>}{t.staff.length > 0 && <span className="block text-sm">{t.staff.join(", ")}</span>}</span>
                <span className="text-sm font-semibold">{hours(t.minutes)}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {(a.photos.length > 0 || videos.length > 0) && (
        <Section id="medya" title="Fotoğraf ve video" band>
          {a.photos.length > 0 && <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">{a.photos.map((p) => <li key={p.id}><figure><img src={p.url} alt={p.caption ?? "Etkinlikten fotoğraf"} loading="lazy" className="aspect-[4/3] w-full border-2 border-ink object-cover" />{p.caption && <figcaption className="mt-1 text-sm text-ink-soft">{p.caption}</figcaption>}</figure></li>)}</ul>}
          {videos.length > 0 && <ul className="mt-6 grid gap-6 md:grid-cols-2">{videos.map((v) => <li key={v.id}><iframe src={v.embed!} title={v.title} loading="lazy" allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full border-2 border-ink" /><p className="mt-1 text-sm">{v.title}</p></li>)}</ul>}
        </Section>
      )}

      {crew.length > 0 && (
        <Section id="kadro" title="Kadro">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">{crew.map(([t, list]) => <div key={t}><h3 className="text-2xl">{t}</h3><ul className="mt-2 space-y-1">{list.map((n, i) => <li key={i}>{n}</li>)}</ul></div>)}</div>
        </Section>
      )}

      <Section id="sayilar" title="Sayılarla" band>
        <div className="grid gap-10 lg:grid-cols-2">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
            {([["Başvuru", s.applied], ["Kabul", s.accepted], ["Katılımcı", s.participants], ["Programcı", s.programmers], ["Tasarımcı", s.designers], ["Takım", s.teams], ["Oyun", s.games], ["Eğitim saati", s.trainingHours.toLocaleString("tr-TR")], ["Halk oyu", s.votes]] as const).map(([k, v]) => (
              <div key={k} className="flex flex-col-reverse"><dt className="text-sm text-ink-soft">{k}</dt><dd className="font-heading text-4xl leading-none">{v}</dd></div>
            ))}
          </dl>
          {s.departments.length > 0 && (
            <div>
              <h3 className="text-2xl">Başvuruların bölümleri</h3>
              <ul className="mt-3 space-y-3">
                {s.departments.map((d) => <li key={d.label}><span className="flex justify-between gap-3 text-sm"><span>{d.label}</span><strong>{d.n}</strong></span><span aria-hidden="true" className="mt-1 block h-3 border-2 border-ink bg-paper"><span className="block h-full bg-accent" style={{ width: `${(d.n / max) * 100}%` }} /></span></li>)}
              </ul>
            </div>
          )}
        </div>
      </Section>

      {e.sponsors.length > 0 && (
        <Section id="destekciler" title="Destekçiler">
          <ul className="flex flex-wrap gap-x-10 gap-y-6">
            {e.sponsors.map((x) => <li key={x.id} className="flex flex-col gap-1">{x.logoUrl ? <img src={x.logoUrl} alt={x.name} loading="lazy" className="h-12 w-auto self-start" /> : <strong className="font-heading text-2xl font-normal">{x.name}</strong>}<span className="text-sm text-muted">{SPONSOR_LABEL[x.category]}</span>{x.url && /^https?:\/\//.test(x.url) && <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm underline">Sitesi</a>}</li>)}
          </ul>
        </Section>
      )}
    </EventThemeScope>
  );
}
