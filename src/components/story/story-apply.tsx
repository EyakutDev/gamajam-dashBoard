"use client";

import { parseGithubUrl } from "@/lib/github";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ActionResult } from "@/lib/action";
import { renderTemplate } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { ActionForm, FieldErrors, SubmitButton, useFormResult } from "@/components/ui/form";
import { CategoryField, CustomFields, IdentityFields, KvkkField, MotivationField, SchoolFields, WorkFields, type Core, type Custom, type Faculty } from "@/components/application-fields";
import { splitBoxes, type Speaker, type StopId, type Story, type StoryTextKey } from "@/modules/story/content";
import { Dialogue, useTalk } from "./dialogue";
import { Stage } from "./stage";
import { STOP_ORDER, type World } from "./world";

type Errors = Record<string, string[] | undefined>;
type StepId = Exclude<StopId, "istasyon">;
type Step = { id: StepId; name: string; plain: string; who: Speaker; ask: StoryTextKey; fields: string[]; body: ReactNode };

/**
 * Yeni başvuru. Hikâye ve klasik görünüm AYNI formdur: tüm alanlar hep sayfadadır, hikâyede yalnızca bulunulan
 * durağınkiler görünür. Bu yüzden görünüm değişince yazılanlar kaybolmaz. Durak geçişinde alanlar sunucuda,
 * gönderimdeki şemayla denetlenir; başvuru ancak mühür basılınca tek seferde kaydedilir.
 */
export function StoryApply({ story, vars, initialView, action, check, core, custom, faculties, domains, eventId, eventHref }: {
  story: Story; vars: Record<string, string | number>; initialView: "story" | "classic";
  action: (p: ActionResult, fd: FormData) => Promise<ActionResult<{ email: string }>>;
  check: (fields: string[], fd: FormData) => Promise<ActionResult<Record<string, string[]>>>;
  core: Core; custom: Custom[]; faculties: Faculty[]; domains: string[]; eventId: string; eventHref: string;
}) {
  const extras = custom.filter((c) => c.isActive);
  const work = (["githubUsername", "portfolioUrl", "experience", "technologies"] as const).filter((k) => core[k].visible);
  const steps: Step[] = [
    { id: "defter", name: "Kayıt defteri", plain: "Kişisel bilgiler", who: "kahya", ask: "defterAsk", fields: ["firstName", "lastName", "email", "studentNo", "phone", "kvkk"], body: <><IdentityFields mode="create" domains={domains} /><KvkkField /></> },
    { id: "yol", name: "İki yol", plain: "Kategori", who: "kahya", ask: "yolAsk", fields: ["category"], body: <CategoryField /> },
    { id: "postane", name: "Postane", plain: "Okul bilgileri", who: "kahya", ask: "postaneAsk", fields: ["facultyId", "departmentId", "classYear", "gpa", "transcriptFileId"], body: <SchoolFields mode="create" faculties={faculties} eventId={eventId} /> },
    ...(work.length ? [{ id: "atolye", name: "Ustanın atölyesi", plain: "Deneyim", who: "usta", ask: "atolyeAsk", fields: [...work], body: <WorkFields core={core} /> } satisfies Step] : []),
    ...(core.motivation.visible || extras.length
      ? [{ id: "ates", name: "Ateş başı", plain: "Motivasyon", who: "kahya", ask: "atesAsk", fields: [...(core.motivation.visible ? ["motivation"] : []), ...extras.map((c) => `extra.${c.key}`)], body: <><MotivationField core={core} /><CustomFields custom={custom} /></> } satisfies Step]
      : []),
    { id: "meydan", name: "Meydan", plain: "", who: "kahya", ask: "meydanAsk", fields: [], body: null },
  ];
  const last = steps.length - 1;

  const [view, setViewState] = useState(initialView);
  const [at, setAt] = useState(0);
  const [phase, setPhase] = useState<"ask" | "ok" | "end">("ask");
  const [box, setBox] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [summary, setSummary] = useState<[string, string, number][]>([]);
  const root = useRef<HTMLElement>(null);
  const world = useRef<World | null>(null);
  const reached = useRef(0);

  const form = () => root.current?.querySelector("form") ?? null;
  const val = (k: string) => String((form() && new FormData(form()!).get(k)) ?? "").trim();
  const fill = (t: string, extra: Record<string, string> = {}) => renderTemplate(t, { ...vars, firstName: val("firstName"), github: parseGithubUrl(val("githubUsername")) ?? "", ...extra });
  const text = (k: StoryTextKey, extra?: Record<string, string>) => fill(story.texts[k], extra);
  const talk = useTalk({ who: "kahya", text: renderTemplate(story.texts.defterAsk, vars) });
  const step = steps[at];
  const playing = view === "story";
  const endBoxes = sent ? splitBoxes(text("end", { email: sent })) : [];

  const onWorld = useCallback((w: World | null) => { world.current = w; }, []);
  // İstasyondan ilk durağa yürüyüş; görünüm değişip sahne yeniden kurulduğunda bulunulan durak korunur
  useEffect(() => { if (playing) world.current?.goTo(sent ? "meydan" : step.id); }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  function setView(v: "story" | "classic") {
    setViewState(v);
    document.cookie = `gj_view=${v}; path=/; max-age=31536000; samesite=lax`;
  }

  /** Telefonda uzun formdan sonra sahne ekran dışında kalmasın */
  const showStage = () => {
    const top = root.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) root.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const focusFirst = (sel: string, scroll = true) =>
    requestAnimationFrame(() => {
      const el = [...(root.current?.querySelectorAll<HTMLElement>(sel) ?? [])].find((x) => x.offsetParent);
      el?.focus({ preventScroll: true });
      if (scroll) el?.scrollIntoView({ block: "nearest" });
    });

  function summarize() {
    const f = form();
    if (!f) return;
    const picked = (n: string) => (f.elements.namedItem(n) as HTMLSelectElement | null)?.selectedOptions?.[0]?.text ?? "";
    const i = (id: StepId) => steps.findIndex((s) => s.id === id);
    const rows: [string, string, number][] = [
      ["Ad soyad", `${val("firstName")} ${val("lastName")}`, i("defter")],
      ["E-posta", val("email"), i("defter")],
      ["Kategori", val("category") === "DESIGNER" ? "Tasarımcı" : "Programcı", i("yol")],
      ["Bölüm", `${picked("departmentId")}, ${picked("classYear")}`, i("postane")],
      ["Not ortalaması", val("gpa"), i("postane")],
    ];
    if (work.length) rows.push(core.githubUsername.visible ? ["GitHub", parseGithubUrl(val("githubUsername")) ?? "yok", i("atolye")] : ["Deneyim", "yazıldı", i("atolye")]);
    if (core.motivation.visible) { const m = val("motivation"); rows.push(["Katılma nedeni", m ? (m.length > 40 ? `${m.slice(0, 40)}…` : m) : "yok", i("ates")]); }
    setSummary(rows);
  }

  function goTo(i: number, say?: string) {
    reached.current = Math.max(reached.current, i);
    if (i === last) summarize();
    setAt(i);
    setPhase("ask");
    world.current?.goTo(steps[i].id);
    showStage();
    talk.talk(steps[i].who, say ?? text(steps[i].ask));
    if (matchMedia("(hover: hover)").matches) focusFirst(i === last ? "form button[type=submit]" : "[data-step]:not([hidden]) input:not([type=hidden]), [data-step]:not([hidden]) select, [data-step]:not([hidden]) textarea");
  }

  function fail(errs: Errors, message?: string) {
    setErrors(errs);
    world.current?.showBug();
    const lines = splitBoxes(story.texts.bug);
    talk.talk("bug", message ?? fill(lines[Math.floor(Math.random() * lines.length)]));
    focusFirst('[aria-invalid="true"], [data-step]:not([hidden]) input[type=file]');
  }

  async function advance() {
    const f = form();
    if (!f || busy) return;
    setBusy(true);
    const r = await check(step.fields, new FormData(f)).catch(() => ({ ok: false as const, code: "INTERNAL" as const, error: "Bağlantı kurulamadı. Yazdıkların duruyor, yeniden dene." }));
    setBusy(false);
    if (!r.ok) return fail({}, r.error);
    if (Object.keys(r.data ?? {}).length) return fail(r.data!);
    setErrors({});
    world.current?.cheer();
    world.current?.color(STOP_ORDER.indexOf(step.id) + 1);
    if (back) { setBack(false); return goTo(last); }
    const ok: Record<StepId, StoryTextKey> = {
      defter: "defterOk", yol: val("category") === "DESIGNER" ? "yolOkDesigner" : "yolOkProgrammer", postane: "postaneOk",
      atolye: val("githubUsername") ? "atolyeOk" : "atolyeOkEmpty", ates: "atesOk", meydan: "meydanAsk",
    };
    setPhase("ok");
    showStage();
    talk.talk(step.who, text(ok[step.id]));
    focusFirst("[data-next]", false);
  }

  /** Sunucunun gönderim yanıtı (iki görünüm için ortak) */
  const onResult = (r: ActionResult) => {
    if (r.ok) {
      const email = (r.data as { email?: string } | undefined)?.email ?? val("email");
      setSent(email);
      if (!playing) { scrollTo({ top: 0 }); return; }
      showStage();
      const first = splitBoxes(text("end", { email }))[0];
      world.current?.stamp(() => { setPhase("end"); setBox(0); talk.talk("kahya", first); focusFirst("[data-next]", false); });
      return;
    }
    const errs = r.fieldErrors ?? {};
    setErrors(errs);
    if (!playing) return focusFirst('[aria-invalid="true"]');
    const i = steps.findIndex((s) => s.fields.some((k) => errs[k]));
    if (i >= 0) { setBack(true); setAt(i); world.current?.goTo(steps[i].id); fail(errs); }
    else fail({}, r.error);
  };

  const quiet = playing && !(step.id === "meydan" && phase === "ask");
  if (sent && !playing) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        <div role="status" className="border-2 border-pine bg-card p-6">
          <h1 className="text-3xl font-extrabold">Neredeyse bitti</h1>
          <p className="mt-2 leading-relaxed"><strong>{sent}</strong> adresine bir doğrulama bağlantısı gönderdik. Başvurun, bu bağlantıya {vars.hours} saat içinde tıkladığında değerlendirmeye alınır. E-posta gelmediyse gereksiz klasörüne bak.</p>
        </div>
      </div>
    );
  }

  return (
    <section ref={root} data-story={playing || undefined} className={playing ? "story" : "story-classic mx-auto max-w-4xl px-5 py-10"} aria-label="Başvuru">
      {playing ? (
        <Stage key="stage" town={story.town} stop={at || sent ? step.id : "istasyon"} colored={sent ? 7 : reached.current ? STOP_ORDER.indexOf(steps[reached.current].id) : 0} onWorld={onWorld}>
          <h1>{sent ? "Renkler döndü" : step.name}</h1>
          <ol aria-label="Başvuru adımları">
            {steps.map((s, i) => <li key={s.id} data-state={sent || i < at ? "on" : i === at ? "now" : undefined} aria-current={i === at ? "step" : undefined}><span className="sr-only">{s.name}</span></li>)}
          </ol>
          {story.enabled && <button type="button" onClick={() => setView("classic")} className={buttonClass("outline", "sm")}>Klasik görünüm</button>}
        </Stage>
      ) : (
        <header key="head" className="mb-8">
          <h1 className="text-4xl font-extrabold sm:text-5xl">Başvuru formu</h1>
          <p className="mt-3 max-w-2xl text-ink-soft">Gönderince üniversite e-postana bir doğrulama bağlantısı gelir. Başvurun ancak doğrulandığında değerlendirmeye alınır. Son başvuru: <strong className="text-ink">{vars.deadline}</strong>.</p>
          {story.enabled && <button type="button" onClick={() => setView("story")} className={buttonClass("outline", "sm", "mt-4")}>Hikâyeye geç</button>}
        </header>
      )}
      <div key="panel" className={playing ? "story-panel" : undefined}>
        {playing && <Dialogue key="talk" {...talk} />}
        <div
          key="act"
          className={playing ? "story-act" : undefined}
          onInput={(e) => {
            const t = e.target as HTMLInputElement;
            const k = t.name?.startsWith("f_") ? `extra.${t.name}` : t.name;
            if (k && errors[k]) setErrors(({ [k]: _, ...rest }) => rest);
            if (t.name === "motivation") world.current?.setFire(0.25 + t.value.length / 200);
          }}
          onKeyDown={(e) => {
            // Metin kutusunda Enter, sıradaki durağa geçirir (yarım formu göndermez)
            if (playing && phase === "ask" && at < last && e.key === "Enter" && e.target instanceof HTMLInputElement && !["checkbox", "file"].includes(e.target.type)) { e.preventDefault(); void advance(); }
          }}
        >
          <ActionForm action={action} className={quiet ? "story-form quiet" : "story-form"}>
            <ResultWatcher onResult={onResult} />
            <FieldErrors errors={errors}>
              {steps.slice(0, last).map((s, i) => (
                <fieldset key={s.id} data-step={s.id} hidden={playing && !(phase === "ask" && i === at)} className={`grid items-start gap-4 sm:grid-cols-2 ${playing ? "" : "mt-10"}`}>
                  <legend className={playing ? "sr-only" : "mb-3 font-heading text-2xl font-extrabold"}>{s.plain}</legend>
                  {s.body}
                </fieldset>
              ))}
            </FieldErrors>
            {playing && step.id === "meydan" && phase === "ask" && (
              <dl className="story-sum">
                {summary.map(([k, v, i]) => (
                  <div key={k}><dt>{k}</dt><dd>{v} <button type="button" aria-label={`${k}: değiştir`} onClick={() => { setBack(true); goTo(i, text("fix")); }}>Değiştir</button></dd></div>
                ))}
              </dl>
            )}
            {(!playing || (step.id === "meydan" && phase === "ask")) && (
              <SubmitButton variant="accent" className="mt-5" pendingText="Gönderiliyor…">{playing ? "Mührü bas ve gönder" : "Başvurumu gönder"}</SubmitButton>
            )}
          </ActionForm>
          {playing && phase === "ask" && at < last && (
            <button type="button" onClick={advance} disabled={busy} aria-busy={busy} className={buttonClass("accent", "md", "mt-4")}>{busy ? "Bakılıyor…" : back ? "Kaydet ve meydana dön" : "Tamam, devam"}</button>
          )}
          {playing && phase === "ok" && <button type="button" data-next onClick={() => (talk.typing ? talk.finish() : goTo(at + 1))} className={buttonClass("accent", "md")}>Yola devam</button>}
          {playing && phase === "end" && (
            <div className="flex flex-wrap gap-3">
              {box < endBoxes.length - 1 ? (
                <button type="button" data-next onClick={() => { if (talk.typing) return talk.finish(); talk.talk("kahya", endBoxes[box + 1]); setBox(box + 1); }} className={buttonClass("accent", "md")}>Devam</button>
              ) : (
                <>
                  <Link href={eventHref} className={buttonClass("accent", "md")}>Etkinlik sayfası</Link>
                  <button type="button" onClick={() => world.current?.wander()} className={buttonClass("outline", "md")}>Kasabada gez</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Form sonucunu her yanıtta bir kez üst bileşene iletir. */
function ResultWatcher({ onResult }: { onResult: (r: ActionResult) => void }) {
  const r = useFormResult();
  const cb = useRef(onResult);
  cb.current = onResult;
  useEffect(() => {
    if (!r.ok || r.message) cb.current(r);
  }, [r]);
  return null;
}
