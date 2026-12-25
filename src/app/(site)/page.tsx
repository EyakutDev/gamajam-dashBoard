import Link from "next/link";
import { db } from "@/lib/db";
import { formatDate, renderTemplate } from "@/lib/utils";
import { EventThemeScope } from "@/components/event-theme";
import { StoryHome } from "@/components/story/story-home";
import { PHASE_SCENE, readStory, splitBoxes } from "@/modules/story/content";
import { PixelArt, PixelBits } from "@/components/story/pixel-art";
import { Countdown } from "@/components/sketch/countdown";
import { Journey, PHASE_LABEL } from "@/components/journey";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const revalidate = 60;

async function getHome() {
  const events = await db.event.findMany({
    where: { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    take: 12,
    include: { activeTheme: true, _count: { select: { games: { where: { isPublished: true } } } } },
  });
  const featured = events.find((e) => e.status === "PUBLISHED" && e.phase !== "COMPLETED") ?? events[0] ?? null;
  return { events, featured };
}

function nextMilestone(e: NonNullable<Awaited<ReturnType<typeof getHome>>["featured"]>) {
  const now = Date.now();
  const steps: [Date | null, string][] = [
    [e.applicationEnd, "Başvuru kapanışına"],
    [e.trainingStart, "Kampın başlamasına"],
    [e.jamStart, "Game Jam'in başlamasına"],
    [e.jamEnd, "Teslim saatine"],
    [e.resultsAt, "Sonuçların açıklanmasına"],
  ];
  return steps.find(([d]) => d && d.getTime() > now) ?? null;
}

export default async function HomePage() {
  const { events, featured } = await getHome();
  const milestone = featured ? nextMilestone(featured) : null;
  const now = new Date().toISOString();
  const story = featured ? readStory(featured.activeTheme?.story) : null;
  const vars = featured && story ? { town: story.town, eventName: featured.name, programmers: featured.quotaProgrammer, designers: featured.quotaDesigner, deadline: featured.applicationEnd ? formatDate(featured.applicationEnd, true) : "duyurulacak" } : {};
  const links = featured
    ? [
        ...(featured.phase === "APPLICATION" ? [{ href: `/etkinlik/${featured.slug}/basvuru`, label: "Başvuruya başla" }] : []),
        ...(featured.phase === "JUDGING" || featured.phase === "COMPLETED" ? [{ href: "/oyunlar", label: "Oyunları oyna" }] : []),
        { href: `/etkinlik/${featured.slug}`, label: "Etkinliği incele" },
      ]
    : [{ href: "/oyunlar", label: "Oyunlar" }];

  return (
    <>
      {featured && story?.enabled ? (
        <EventThemeScope theme={featured.activeTheme}>
          <StoryHome town={story.town} {...PHASE_SCENE[featured.phase]} lines={splitBoxes(renderTemplate(story.texts[`phase${featured.phase}`], vars))} links={links}>
            <h1>{featured.name}</h1>
            <Badge tone="highlight">{PHASE_LABEL[featured.phase]}</Badge>
          </StoryHome>
        </EventThemeScope>
      ) : (
        <section className="mx-auto max-w-6xl px-5 pb-12 pt-16">
          <h1 className="text-5xl font-extrabold sm:text-6xl">{featured?.name ?? "BAÜN Oyun Geliştirme Kampı ve Game Jam"}</h1>
          <p className="mt-4 max-w-2xl text-lg text-ink-soft">{featured?.description ?? "Yeni etkinlik duyurulduğunda burada olacak."}</p>
          <div className="mt-6 flex flex-wrap gap-3">{links.map((l, i) => <ButtonLink key={l.href} href={l.href} variant={i ? "outline" : "accent"} size="lg">{l.label}</ButtonLink>)}</div>
        </section>
      )}

      {featured && (
        <section aria-label="Tarihler" className="story-dates border-b-2">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-12 gap-y-5 px-5 py-6">
            {milestone && <div><p className="mb-2 font-semibold">{milestone[1]}</p><Countdown target={milestone[0]!.toISOString()} serverNow={now} /></div>}
            <dl className="grid flex-1 gap-x-10 gap-y-3 sm:grid-cols-3">
              {([["Başvuru", `${formatDate(featured.applicationStart)} – ${formatDate(featured.applicationEnd)}`], ["Game Jam", formatDate(featured.jamStart, true)], ["Kontenjan", `${featured.quotaProgrammer} programcı, ${featured.quotaDesigner} tasarımcı`]] as const).map(([k, v]) => (
                <div key={k}><dt className="text-sm">{k}</dt><dd className="font-bold">{v}</dd></div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* Kısa tanıtım */}
      <section aria-labelledby="tanitim" className="relative border-y-2 border-ink bg-card">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="tanitim" className="mt-1 text-4xl font-extrabold">Bu platform ne işe yarar?</h2>
            </div>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              { n: "letter", t: "Başvur ve seçil", d: "Üniversite e-postanla başvur, transkriptini yükle. Organizatörler başvurunu, GitHub ve portfolyonu bağımsız puanlar; sonucu buradan takip edersin." },
              { n: "hammer", t: "Öğren: eğitim kampı", d: "Programını takvimde gör, QR ile yoklama ver, materyallere eriş ve eğitmenlere soru sor. Jam Pasaportun devamını gösterir." },
              { n: "gamepad", t: "Üret: Game Jam", d: "Kurallara göre dengeli takımlar kurulur, tema açıklanır, oyununu sürüm sürüm teslim edersin. Jüri puanlar, herkes tarayıcıda oynar." },
            ].map((c) => (
              <Card key={c.t} className="flex flex-col gap-3">
                <PixelArt name={c.n} size={5} />
                <h3 className="text-xl font-extrabold">{c.t}</h3>
                <p className="text-sm leading-relaxed text-ink-soft">{c.d}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-5 py-14">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-4xl font-extrabold">Yolculuk haritası</h2>
        </div>
        <div className="mt-6">
          <Journey phase={featured?.phase ?? null} />
        </div>
      </section>

      <section className="relative border-t-2 border-ink">
        <PixelBits seed="home-events" count={5} />
        <div className="relative mx-auto max-w-6xl px-5 py-14">
          <h2 className="text-4xl font-extrabold">Etkinlikler</h2>
          {events.length === 0 ? (
            <p className="mt-4 text-ink-soft">Henüz yayınlanmış etkinlik yok.</p>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Link href={e.status === "ARCHIVED" ? `/arsiv/${e.slug}` : `/etkinlik/${e.slug}`} className="group block h-full rounded-[14px] border-2 border-ink bg-card p-5 transition-transform hover:-translate-y-0.5 hover:shadow-hard">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-muted">{e.year}</span>
                      <Badge tone={e.status === "ARCHIVED" ? "neutral" : e.phase === "APPLICATION" ? "pine" : "info"}>
                        {e.status === "ARCHIVED" ? "Arşiv" : PHASE_LABEL[e.phase]}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-2xl font-extrabold group-hover:text-accent">{e.name}</h3>
                    <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{e.description}</p>
                    <p className="mt-3 text-xs text-muted">{e._count.games} yayınlanmış oyun</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
