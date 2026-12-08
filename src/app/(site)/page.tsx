import Link from "next/link";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { Intro } from "@/components/sketch/intro";
import { Doodle, Doodles } from "@/components/sketch/doodles";
import { Countdown } from "@/components/sketch/countdown";
import { Journey, PHASE_LABEL } from "@/components/journey";
import { ButtonLink } from "@/components/ui/button";
import { Card, Eyebrow, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const revalidate = 60;

async function getHome() {
  const events = await db.event.findMany({
    where: { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    take: 12,
    include: { _count: { select: { games: { where: { isPublished: true } } } } },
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

  return (
    <>
      <Intro />
      <div className="grid-paper relative">
        <Doodles seed="home-hero" count={8} />
        <section className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-12 px-5 pb-14 pt-16">
          <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-6">
            {featured && (
              <span className="self-start rounded-md border-2 border-dashed border-ink px-2.5 py-1 font-mono text-xs font-bold tracking-[0.08em]">
                {featured.name.toLocaleUpperCase("tr-TR")} · {PHASE_LABEL[featured.phase].toLocaleUpperCase("tr-TR")}
              </span>
            )}
            <h1 className="text-5xl font-extrabold leading-[0.98] sm:text-7xl">
              Fikrini getir,
              <br />
              <span className="marker">oyununla</span> dön.
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-ink-soft">
              Balıkesir Üniversitesi’nin oyun geliştirme kampı ve Game Jam’i. Programcılar ve tasarımcılar aynı masada:
              eğitimlerle başla, takımını kur, 48 saatte oyununu çıkar ve yayınla.
            </p>
            <div className="flex flex-wrap gap-3">
              {featured?.phase === "APPLICATION" ? (
                <ButtonLink href={`/etkinlik/${featured.slug}/basvuru`} variant="accent" size="lg">Başvuru formunu doldur</ButtonLink>
              ) : featured ? (
                <ButtonLink href={`/etkinlik/${featured.slug}`} variant="accent" size="lg">Etkinliği incele</ButtonLink>
              ) : null}
              <ButtonLink href="/arsiv" variant="outline" size="lg">Geçmiş yıllar</ButtonLink>
            </div>
            <p className="font-hand text-2xl text-pine">→ Yalnızca BAÜN öğrencileri · kontenjanlı · ücretsiz</p>
          </div>

          {featured && (
            <div className="relative min-w-0 flex-[1_1_360px] p-4">
              <div className="flex -rotate-[1.5deg] overflow-hidden rounded-[14px] border-2 border-ink bg-card shadow-hard">
                <div className="flex flex-1 flex-col gap-3 p-6">
                  <Eyebrow>{milestone ? milestone[1] : "Etkinlik tamamlandı"}</Eyebrow>
                  {milestone ? <Countdown target={milestone[0]!.toISOString()} serverNow={now} /> : <p className="font-heading text-2xl font-bold">Sonuçlar açıklandı</p>}
                  <div className="border-t-2 border-dashed border-line-strong pt-3 text-sm leading-relaxed text-ink-soft">
                    Başvuru: <strong className="text-ink">{formatDate(featured.applicationStart)} – {formatDate(featured.applicationEnd)}</strong>
                    <br />
                    Game Jam: <strong className="text-ink">{formatDate(featured.jamStart, true)}</strong>
                  </div>
                </div>
                <div className="flex w-14 items-center justify-center border-l-2 border-dashed border-ink bg-highlight">
                  <span className="font-mono text-xs font-bold tracking-[0.15em] text-[#22211f] [writing-mode:vertical-rl]">ADMIT ONE · {featured.year}</span>
                </div>
              </div>
              <StickyNote className="absolute -bottom-10 right-0 w-44" tilt={4}>Tema jam başında açılacak. Zarf mühürlü!</StickyNote>
            </div>
          )}
        </section>
      </div>

      {/* Kısa tanıtım */}
      <section aria-labelledby="tanitim" className="relative border-y-2 border-ink bg-card">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Kısaca</Eyebrow>
              <h2 id="tanitim" className="mt-1 text-4xl font-extrabold">Bu platform ne işe yarar?</h2>
            </div>
            <Doodle name="arrow" seed={42} color="var(--accent)" className="hidden sm:block" />
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              { n: "bulb", t: "Başvur ve seçil", d: "Üniversite e-postanla başvur, transkriptini yükle. Organizatörler başvurunu, GitHub ve portfolyonu bağımsız puanlar; sonucu buradan takip edersin." },
              { n: "pencil", t: "Öğren: eğitim kampı", d: "Programını takvimde gör, QR ile yoklama ver, materyallere eriş ve eğitmenlere soru sor. Jam Pasaportun devamını gösterir." },
              { n: "gamepad", t: "Üret: Game Jam", d: "Kurallara göre dengeli takımlar kurulur, tema açıklanır, oyununu sürüm sürüm teslim edersin. Jüri puanlar, herkes tarayıcıda oynar." },
            ].map((c, i) => (
              <Card key={c.t} className="flex flex-col gap-3">
                <Doodle name={c.n} seed={i * 7 + 3} color={["var(--kraft)", "var(--pine)", "var(--accent)"][i]} size={0.8} />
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
          {featured && <span className="font-hand text-2xl text-accent">{featured.name} şu an burada ↓</span>}
        </div>
        <div className="mt-6">
          <Journey phase={featured?.phase ?? null} />
        </div>
      </section>

      <section className="grid-paper relative border-t-2 border-ink">
        <Doodles seed="home-events" count={4} />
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
