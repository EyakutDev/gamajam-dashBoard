import { describe, expect, it } from "vitest";
import { defaultStory, PHASE_SCENE, readStory, splitBoxes, STORY_KEYS, STORY_TEXTS, storySchema } from "@/modules/story/content";
import { renderTemplate } from "@/lib/utils";

describe("hikâye metinleri", () => {
  it("varsayılan metinler kendi kurallarına uyar", () => {
    expect(storySchema.safeParse(defaultStory()).error?.issues ?? []).toEqual([]);
  });
  it("her aşamanın sahnesi ve metni var", () => {
    for (const p of Object.keys(PHASE_SCENE)) expect(STORY_KEYS).toContain(`phase${p}`);
  });
  it("bozuk ya da eksik kayıt sayfayı kırmaz, geçerli alanlar korunur", () => {
    for (const raw of [null, {}, "x", { texts: 5 }, { town: "" }]) expect(readStory(raw)).toEqual(defaultStory());
    const r = readStory({ enabled: false, town: "Kodova", texts: { fix: "Tamam.", bug: "{{sifre}}", defterAsk: 3 } });
    expect([r.enabled, r.town, r.texts.fix]).toEqual([false, "Kodova", "Tamam."]);
    expect(r.texts.bug).toBe(STORY_TEXTS.bug.def);
  });
  it("uzun kutu, fazla kutu, boş metin ve bilinmeyen değişken reddedilir", () => {
    const t = storySchema.shape.texts.shape;
    expect(t.fix.safeParse("a".repeat(191)).success).toBe(false);
    expect(t.fix.safeParse("bir\niki").success).toBe(false);
    expect(t.end.safeParse("1\n2\n3\n4").success).toBe(false);
    expect(t.end.safeParse("  ").success).toBe(false);
    expect(t.end.safeParse("{{password}}").success).toBe(false);
  });
  it("değişkenler gerçek değerlerle dolar", () => {
    const s = splitBoxes(renderTemplate(defaultStory().texts.phaseAPPLICATION, { town: "Pikselköy", programmers: 16, designers: 8, deadline: "15 Oca" }));
    expect(s).toHaveLength(3);
    expect(s.join(" ")).toContain("16 programcı, 8 tasarımcı");
    expect(s.join(" ")).not.toContain("{{");
  });
});
