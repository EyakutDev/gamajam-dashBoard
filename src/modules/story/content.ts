import { z } from "zod";
import type { EventPhase } from "@prisma/client";

/**
 * Hikâyeli arayüzün (Pikselköy) metinleri. Etkinliğin tema sürümünde (EventTheme.story) TAM olarak saklanır:
 * buradaki varsayılanlar ileride değişse bile geçmiş etkinlikler kendi metinleriyle görünür.
 * "Kutu" bir diyalog adımıdır; düzenleme ekranında her satır bir kutudur.
 */
export type Speaker = "kahya" | "usta" | "bug";
export type StopId = "istasyon" | "defter" | "yol" | "postane" | "atolye" | "ates" | "meydan";

type TextDef = { label: string; group: string; def: string; boxes: number };
const PUBLIC_VARS = ["town", "eventName", "programmers", "designers", "deadline"] as const;
const USER_VARS = ["firstName", "github", "email", "hours"] as const;
export const STORY_VARS = [...PUBLIC_VARS, ...USER_VARS];

export const STORY_TEXTS = {
  phaseAPPLICATION: { group: "Ana sayfa (aşamaya göre)", label: "Başvuru", boxes: 3, def: "Dur bakalım Yolcu, son trenden inen sensin demek. Kasaba biraz… gri, kusura bakma.\nBuranın rengi ancak 48 saatte yapılan yeni oyunlarla geri geliyor. {{programmers}} programcı, {{designers}} tasarımcı arıyoruz.\nSon başvuru: {{deadline}}. Altı durak, beş dakika sürer. Geliyor musun?" },
  phaseSELECTION: { group: "Ana sayfa (aşamaya göre)", label: "Seçim", boxes: 3, def: "Başvurular kapandı, zarflar postanede.\nOrganizatörler hepsini tek tek okuyor. Sonuç e-postana gelecek." },
  phaseTRAINING: { group: "Ana sayfa (aşamaya göre)", label: "Eğitim kampı", boxes: 3, def: "Kolay gelsin. Atölyede eğitim var, içerisi biraz gürültülü.\nEkipten biriysen programın ve yoklaman panelinde." },
  phaseJAM: { group: "Ana sayfa (aşamaya göre)", label: "Game Jam", boxes: 3, def: "Şu an kimse uyumuyor. Takımlar ateşin başında oyun yapıyor.\nBitince hepsini burada oynayacaksın." },
  phaseJUDGING: { group: "Ana sayfa (aşamaya göre)", label: "Değerlendirme", boxes: 3, def: "Oyunlar teslim edildi, jüri meydanda.\nKasabanın çoğu renklendi bile. Beklerken bir oyun dene." },
  phaseCOMPLETED: { group: "Ana sayfa (aşamaya göre)", label: "Sonuçlar", boxes: 3, def: "Şuna bak, {{town}} yeniden renkli! Bunu buraya gelenler yaptı.\nOyunların hepsi açık, istediğini oyna." },
  defterAsk: { group: "Başvuru durakları", label: "Kayıt defteri: soru", boxes: 1, def: "Önce deftere adını yazalım. E-postan okuldan olsun; sonucu oraya yollarız." },
  defterOk: { group: "Başvuru durakları", label: "Kayıt defteri: tamam", boxes: 1, def: "Memnun oldum {{firstName}}. Bak, defterin mürekkebi renklendi." },
  yolAsk: { group: "Başvuru durakları", label: "İki yol: soru", boxes: 1, def: "Yol burada ikiye ayrılıyor. Kod mu yazarsın, çizer misin? Kontenjanlar ayrı: {{programmers}} programcı, {{designers}} tasarımcı." },
  yolOkProgrammer: { group: "Başvuru durakları", label: "İki yol: programcı seçilince", boxes: 1, def: "Programcı. Demek noktalı virgülün nereye gittiğini bilen biri geldi sonunda." },
  yolOkDesigner: { group: "Başvuru durakları", label: "İki yol: tasarımcı seçilince", boxes: 1, def: "Tasarımcı. Güzel; geçen yılki kahraman bir kareydi, kimse söyleyemedi." },
  postaneAsk: { group: "Başvuru durakları", label: "Postane: soru", boxes: 1, def: "Okul bilgilerin bu zarfa. Transkript PDF olsun; 10 MB’ı aşan zarfa sığmıyor." },
  postaneOk: { group: "Başvuru durakları", label: "Postane: tamam", boxes: 1, def: "Mühürlendi. Transkriptini yalnızca seçimi yapan organizatörler görür." },
  atolyeAsk: { group: "Başvuru durakları", label: "Atölye: soru", boxes: 1, def: "Kolay gelsin. Göster bakalım neler yaptın. Yarım kalmış projelerden korkma, bende on yedi tane var." },
  atolyeOk: { group: "Başvuru durakları", label: "Atölye: GitHub yazınca", boxes: 1, def: "“{{github}}” deftere geçti. Bizim makinede çalıştıysa sorun yok." },
  atolyeOkEmpty: { group: "Başvuru durakları", label: "Atölye: GitHub boşsa", boxes: 1, def: "GitHub yok mu? Olsun. Herkes bir yerden başlıyor." },
  atesAsk: { group: "Başvuru durakları", label: "Ateş başı: soru", boxes: 1, def: "Biraz ısınalım. Son durak bu: neden buradasın? Sen yazdıkça ateş büyüyor." },
  atesOk: { group: "Başvuru durakları", label: "Ateş başı: tamam", boxes: 1, def: "İşte bunu duymak istiyordum." },
  meydanAsk: { group: "Başvuru durakları", label: "Meydan: özet", boxes: 1, def: "Geldik. Mührü basınca başvurun yola çıkar. Önce bir göz at." },
  fix: { group: "Başvuru durakları", label: "Bir alanı değiştirirken", boxes: 1, def: "Hay hay, düzeltelim." },
  bug: { group: "Başvuru durakları", label: "Bug: eksik ya da hatalı alan (rastgele biri)", boxes: 6, def: "Hehe, orası yanlış!\nBug değil bu, özellik!\nBir daha dene, izliyorum.\nMm, eksik alan. En sevdiğim." },
  end: { group: "Bitiş", label: "Başvuru gönderilince", boxes: 3, def: "Şuna bak! Kasaba seni sevdi.\n{{email}} adresine bir güvercin yolladım. Getirdiği bağlantıya {{hours}} saat içinde tıkla, yoksa başvurun değerlendirmeye alınmaz.\nGerisi kurulda. Sonuç günü görüşürüz {{firstName}}." },
} satisfies Record<string, TextDef>;

export type StoryTextKey = keyof typeof STORY_TEXTS;
export const STORY_KEYS = Object.keys(STORY_TEXTS) as StoryTextKey[];
/** Kutu başına üst sınır: telefonda en çok üç dört satır */
export const BOX_MAX = 190;

export const splitBoxes = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const unknownVars = (s: string) => [...s.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).filter((v) => !(STORY_VARS as string[]).includes(v));

const textSchema = (d: TextDef) =>
  z.string().trim().min(1, "Boş bırakılamaz.").superRefine((v, ctx) => {
    const boxes = splitBoxes(v);
    if (boxes.length > d.boxes) ctx.addIssue({ code: "custom", message: d.boxes === 1 ? "Tek satır olmalı." : `En fazla ${d.boxes} satır.` });
    if (boxes.some((b) => b.length > BOX_MAX)) ctx.addIssue({ code: "custom", message: `Her satır en fazla ${BOX_MAX} karakter.` });
    const bad = unknownVars(v);
    if (bad.length) ctx.addIssue({ code: "custom", message: `Bilinmeyen değişken: ${bad.join(", ")}` });
  });

const TOWN = "Pikselköy";
export const storySchema = z.object({
  enabled: z.boolean(),
  town: z.string().trim().min(2, "En az 2 karakter.").max(18, "Tabelaya sığmaz: en fazla 18 karakter."),
  texts: z.object(Object.fromEntries(STORY_KEYS.map((k) => [k, textSchema(STORY_TEXTS[k])])) as Record<StoryTextKey, ReturnType<typeof textSchema>>),
});
export type Story = z.infer<typeof storySchema>;

export const defaultStory = (): Story => ({ enabled: true, town: TOWN, texts: Object.fromEntries(STORY_KEYS.map((k) => [k, STORY_TEXTS[k].def])) as Story["texts"] });

/** Kayıtlı hikâyeyi okur; eksik ya da bozuk alan varsayılanla tamamlanır, sayfa hiçbir durumda kırılmaz. */
export function readStory(raw: unknown): Story {
  const d = defaultStory();
  const r = (raw && typeof raw === "object" ? raw : {}) as { enabled?: unknown; town?: unknown; texts?: Record<string, unknown> };
  const town = storySchema.shape.town.safeParse(r.town);
  for (const k of STORY_KEYS) {
    const v = storySchema.shape.texts.shape[k].safeParse(r.texts?.[k]);
    if (v.success) d.texts[k] = v.data;
  }
  return { enabled: typeof r.enabled === "boolean" ? r.enabled : true, town: town.success ? town.data : d.town, texts: d.texts };
}

/** Kasabanın ana sayfadaki hali etkinliğin gerçek aşamasını yansıtır. */
export const PHASE_SCENE: Record<EventPhase, { stop: StopId; colored: number; who: Speaker }> = {
  APPLICATION: { stop: "istasyon", colored: 0, who: "kahya" },
  SELECTION: { stop: "postane", colored: 3, who: "kahya" },
  TRAINING: { stop: "atolye", colored: 4, who: "usta" },
  JAM: { stop: "ates", colored: 5, who: "kahya" },
  JUDGING: { stop: "meydan", colored: 6, who: "kahya" },
  COMPLETED: { stop: "meydan", colored: 7, who: "kahya" },
};
