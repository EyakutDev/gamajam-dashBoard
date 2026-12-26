import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/modules/auth/session";
import { hasEventRole } from "@/modules/authz/policy";
import { SPONSOR_LABEL } from "@/modules/events/labels";
import { HOME_SECTIONS, publicCrew } from "@/modules/events/service";
import { formatDate } from "@/lib/utils";
import { EventThemeScope } from "@/components/event-theme";
import { PublicPhotos } from "@/components/media/public-photos";
import { publicMedia } from "@/modules/media/service";
import { PixelBits } from "@/components/story/pixel-art";
import { Countdown } from "@/components/sketch/countdown";
import { Journey, PHASE_LABEL } from "@/components/journey";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardTitle, Eyebrow, StickyNote } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const getEvent = cache(async (slug: string, preview = false) =>
  db.event.findFirst({
    where: { slug, ...(preview ? {} : { status: { in: ["PUBLISHED", "ARCHIVED"] as const } }) },
    include: {
      activeTheme: true,
      faqs: { orderBy: { order: "asc" } },
      sponsors: { orderBy: [{ category: "asc" }, { order: "asc" }] },
      games: { where: { isPublished: true }, take: 6, orderBy: { createdAt: "desc" }, select: { slug: true, title: true, description: true } },
      // Yalnızca "herkese açık" işaretli ve yayın anı gelmiş (gönderilmiş) duyurular
      announcements: { where: { isPublic: true, dispatchedAt: { not: null } }, orderBy: [{ pinned: "desc" }, { publishAt: "desc" }], take: 4, select: { id: true, title: true, body: true, publishAt: true, pinned: true } },
    },
  }),
);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = await getEvent((await params).slug);
  return e ? { title: e.name, description: e.description.slice(0, 160) } : { title: "Etkinlik bulunamadı" };
}

const DEFAULT_LAYOUT: string[] = [...HOME_SECTIONS];

/** Taslak etkinlik yalnızca organizatöre ön izleme olarak gösterilir. */
async function load(slug: string) {
  const e = await getEvent(slug);
  if (e) return { e, preview: false };
  const user = await getCurrentUser();
  if (!user) return null;
  const draft = await getEvent(slug, true);
  if (!draft || !(await hasEventRole(user, draft.id, ["ORGANIZER"]))) return null;
  return { e: draft, preview: true };
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const loaded = await load((await params).slug);
  if (!loaded) notFound();
  const { e, preview } = loaded;
  if (e.status === "ARCHIVED") redirect(`/arsiv/${e.slug}`);
  const now = new Date();
  const photos = preview ? { items: [] } : await publicMedia(e.id, 6, "photo");
  const open = e.status === "PUBLISHED" && e.phase === "APPLICATION" && (!e.applicationStart || e.applicationStart <= now) && (!e.applicationEnd || e.applicationEnd > now);
  const saved = (Array.isArray(e.activeTheme?.homeLayout) ? (e.activeTheme!.homeLayout as { key?: string; visible?: boolean }[]) : []).filter((x) => DEFAULT_LAYOUT.includes(x?.key ?? ""));
  // Tema kaydedildikten sonra siteye eklenen bölümler de görünür
  const added = DEFAULT_LAYOUT.filter((k) => !saved.some((x) => x.key === k));
  const layout = saved.length ? [...saved.filter((x) => x.visible).map((x) => x.key!), ...added] : DEFAULT_LAYOUT;
  const crew = layout.includes("crew") ? await publicCrew(e.id) : [];

  const timeline: [string, Date | null, Date | null][] = [
    ["Başvuru", e.applicationStart, e.applicationEnd],
    ["Eğitim kampı", e.trainingStart, e.trainingEnd],
    ["Game Jam", e.jamStart, e.jamEnd],
    ["Sonuçlar", e.resultsAt, null],
  ];

  const sections: Record<string, React.ReactNode> = {
    hero: (
      <section key="hero" className="relative border-b-2 border-ink" style={e.activeTheme?.coverUrl ? { backgroundImage: `linear-gradient(color-mix(in srgb, var(--paper) 82%, transparent), color-mix(in srgb, var(--paper) 82%, transparent)), url("${encodeURI(e.activeTheme.coverUrl)}")`, backgroundSize: "cover" } : undefined}>
        <PixelBits seed={`event-${e.slug}`} count={6} />
        <div className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-10 px-5 py-14">
          <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-5">
            {e.activeTheme?.logoUrl && <img src={e.activeTheme.logoUrl} alt="" className="h-16 w-auto self-start" />}
            <div className="flex flex-wrap gap-2">
              <Badge tone="pine">{PHASE_LABEL[e.phase]}</Badge>
              {e.location && <Badge tone="kraft">{e.location}</Badge>}
            </div>
            <h1 className="text-5xl font-extrabold leading-[1] sm:text-6xl">{e.name}</h1>
            <p className="max-w-2xl whitespace-pre-line text-lg leading-relaxed text-ink-soft">{e.description}</p>
            <div className="flex flex-wrap gap-3">
              {open ? (
                <ButtonLink href={`/etkinlik/${e.slug}/basvuru`} variant="accent" size="lg">Başvur</ButtonLink>
              ) : (
                <span className="rounded-lg border-2 border-dashed border-ink px-4 py-2 font-mono text-sm font-bold">Başvurular {e.applicationStart && e.applicationStart > now ? `${formatDate(e.applicationStart, true)} tarihinde açılıyor` : "kapalı"}</span>
              )}
              <ButtonLink href={`/etkinlik/${e.slug}/basvuru#yonet`} variant="outline" size="lg">Başvurumu yönet</ButtonLink>
            </div>
          </div>
          <div className="min-w-0 flex-[1_1_300px]">
            <Card raised className="-rotate-1">
              <Eyebrow>Kontenjan</Eyebrow>
              <div className="mt-3 grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border-2 border-ink p-3"><div className="font-heading text-4xl font-extrabold">{e.quotaProgrammer}</div><div className="text-sm text-muted">programcı</div></div>
                <div className="rounded-xl border-2 border-ink p-3"><div className="font-heading text-4xl font-extrabold">{e.quotaDesigner}</div><div className="text-sm text-muted">tasarımcı</div></div>
              </div>
              {open && e.applicationEnd && (
                <div className="mt-4 border-t-2 border-dashed border-line-strong pt-3">
                  <p className="text-sm text-ink-soft">Başvuru kapanışına</p>
                  <Countdown target={e.applicationEnd.toISOString()} serverNow={now.toISOString()} compact />
                </div>
              )}
            </Card>
          </div>
        </div>
      </section>
    ),
    timeline: (
      <section key="timeline" className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="text-3xl font-extrabold">Takvim</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {timeline.map(([t, a, b]) => (
            <li key={t} className="rounded-[14px] border-2 border-ink bg-card p-4">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-muted">{t}</p>
              <p className="mt-1 font-semibold">{a ? formatDate(a, true) : "Duyurulacak"}</p>
              {b && <p className="text-sm text-ink-soft">→ {formatDate(b, true)}</p>}
            </li>
          ))}
        </ol>
        <div className="mt-8"><Journey phase={e.phase} /></div>
      </section>
    ),
    about: (
      <section key="about" className="border-y-2 border-ink bg-card">
        <div className="mx-auto grid max-w-6xl gap-6 px-5 py-12 md:grid-cols-3">
          {[
            ["Kimler başvurabilir?", "Balıkesir Üniversitesi’nin kayıtlı öğrencileri. Üniversite e-postanla başvurursun; öğrencilik durumun transkript ve organizatör kontrolüyle doğrulanır."],
            ["Nasıl seçiliyor?", "Her başvuru en az bir organizatör tarafından, yayımlanmış kriterlere göre bağımsız puanlanır. Öncelikli sınıflar ve geçen yıl yer alamayanlar ek puan alır."],
            ["Kabul edilirsem?", "Hesabın otomatik açılır, e-posta ile giriş bilgilerin gelir. Katılımını onayladıktan sonra eğitim programı, QR yoklama ve Jam Pasaportu seni bekler."],
          ].map(([q, a]) => (
            <div key={q}><h3 className="text-xl font-extrabold">{q}</h3><p className="mt-2 text-sm leading-relaxed text-ink-soft">{a}</p></div>
          ))}
        </div>
      </section>
    ),
    rules: e.rules ? (
      <section key="rules" className="mx-auto max-w-6xl px-5 py-12">
        <div className="relative">
          <h2 className="text-3xl font-extrabold">Kurallar</h2>
          <div className="mt-4 max-w-3xl whitespace-pre-line rounded-[14px] border-2 border-ink bg-card p-6 leading-relaxed">{e.rules}</div>
          <StickyNote className="absolute -top-4 right-0 hidden w-48 lg:block" tilt={3}>Jam teması etkinlik başında açıklanır — önceden hazırlanmış oyun kabul edilmez.</StickyNote>
        </div>
      </section>
    ) : null,
    faq: e.faqs.length ? (
      <section key="faq" className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="text-3xl font-extrabold">Sık sorulan sorular</h2>
        <div className="mt-5 flex max-w-3xl flex-col gap-3">
          {e.faqs.map((f) => (
            <details key={f.id} className="group rounded-[14px] border-2 border-ink bg-card p-4 open:shadow-hard">
              <summary className="cursor-pointer list-none font-semibold after:float-right after:content-['+'] group-open:after:content-['−']">{f.question}</summary>
              <p className="mt-3 whitespace-pre-line text-ink-soft">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>
    ) : null,
    sponsors: e.sponsors.length ? (
      <section key="sponsors" className="border-t-2 border-ink bg-card">
        <div className="mx-auto max-w-6xl px-5 py-12">
          <h2 className="text-3xl font-extrabold">Destekçilerimiz</h2>
          <ul className="mt-6 flex flex-wrap gap-4">
            {e.sponsors.map((s) => (
              <li key={s.id} className="flex min-w-40 flex-col items-center gap-2 rounded-[14px] border-2 border-ink bg-bg p-4 text-center">
                {s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="h-12 w-auto" /> : <span className="font-heading text-xl font-extrabold">{s.name}</span>}
                <span className="font-mono text-[11px] uppercase text-muted">{SPONSOR_LABEL[s.category]}</span>
                {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm underline">Site ↗</a>}
              </li>
            ))}
          </ul>
        </div>
      </section>
    ) : null,
    crew: crew.length ? (
      <section key="crew" className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="text-3xl font-extrabold">Ekip</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {crew.map(([title, people]) => (
            <div key={title} className="rounded-[14px] border-2 border-ink bg-card p-5">
              <h3 className="text-xl font-extrabold">{title}</h3>
              <ul className="mt-3 flex flex-col gap-2">
                {people.map((p) => <li key={p.id}><strong>{p.name}</strong>{p.topics.length > 0 && <span className="block text-sm text-ink-soft">{p.topics.join(", ")}</span>}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>
    ) : null,
    announcements: e.announcements.length ? (
      <section key="announcements" aria-labelledby="duyurular" className="mx-auto max-w-6xl px-5 pt-12">
        <h2 id="duyurular" className="text-3xl font-extrabold">Duyurular</h2>
        <ul className="mt-5 grid gap-4 md:grid-cols-2">
          {e.announcements.map((a, i) => (
            <li key={a.id} className={`rounded-[14px] border-2 border-ink bg-sticky p-4 shadow-hard ${i % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]"}`}>
              <p className="font-mono text-xs text-muted">{formatDate(a.publishAt, true)}{a.pinned && " · önemli"}</p>
              <p className="mt-1 font-heading text-xl font-extrabold">{a.title}</p>
              <p className="mt-2 line-clamp-5 whitespace-pre-line text-sm">{a.body}</p>
            </li>
          ))}
        </ul>
      </section>
    ) : null,
    games: e.games.length ? (
      <section key="games" className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="text-3xl font-extrabold">Bu etkinlikte yapılan oyunlar</h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {e.games.map((g) => (
            <li key={g.slug}><Link href={`/oyun/${g.slug}`} className="block rounded-[14px] border-2 border-ink bg-card p-4 hover:shadow-hard"><strong>{g.title}</strong><p className="mt-1 line-clamp-2 text-sm text-ink-soft">{g.description}</p></Link></li>
          ))}
        </ul>
      </section>
    ) : null,
  };

  return (
    <EventThemeScope theme={e.activeTheme}>
      {preview && <p role="status" className="bg-highlight px-5 py-2 text-center font-mono text-sm font-bold text-[#1b2c25]">ÖN İZLEME · Bu etkinlik taslak; yalnızca organizatörler görebilir.</p>}
      {(layout.includes("hero") ? layout.flatMap((k) => (k === "hero" ? ["hero", "announcements"] : [k])) : ["announcements", ...layout]).map((k) => sections[k])}
      {photos.items.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 py-12">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-3xl font-extrabold">Etkinlikten kareler</h2><Link href={`/etkinlik/${e.slug}/galeri`} className="font-semibold underline">Tüm galeriyi aç</Link></div>
          <PublicPhotos items={photos.items} />
        </section>
      )}
      {(e.contactEmail || e.contactPhone) && (
        <section className="mx-auto max-w-6xl px-5 pb-12">
          <Card><CardTitle as="h2">İletişim</CardTitle><p className="mt-2 text-ink-soft">{e.contactEmail && <a className="underline" href={`mailto:${e.contactEmail}`}>{e.contactEmail}</a>} {e.contactPhone && <span className="ml-3">{e.contactPhone}</span>}</p></Card>
        </section>
      )}
    </EventThemeScope>
  );
}
