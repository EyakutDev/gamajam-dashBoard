/**
 * Etkinlikler arası sınır (IDOR/BOLA): B etkinliğinin organizatörü, kendi etkinliğinin kimliğiyle A etkinliğinin
 * kayıt kimliklerini gönderir. Her işlemden sonra A'nın bütün satırları karşılaştırılır: hiçbiri değişmemeli, silinmemeli,
 * A'ya yeni satır eklenmemeli ve dönen yanıtta A'ya ait veri bulunmamalı.
 */
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ISLEMLER, argumanlar, kur, type Kurulum } from "./yetki-ortak";

const h = vi.hoisted(() => {
  for (const k of ["RESEND_API_KEY", "SMTP_HOST", "S3_ENDPOINT", "GITHUB_TOKEN"]) delete process.env[k];
  return { jar: new Map<string, string>() };
});
vi.mock("next/headers", async () => (await import("./yetki-taklit")).basliklar(h.jar));
vi.mock("next/cache", async () => (await import("./yetki-taklit")).onbellek);
vi.mock("@/lib/rate-limit", async () => (await import("./yetki-taklit")).hizSiniri);
vi.mock("@/lib/action", async (asil) => (await import("./yetki-taklit")).eylem(await asil()));

describe.skipIf(!/_test(\?|$)/.test(process.env.DATABASE_URL ?? ""))("etkinlikler arası sınır", () => {
  let db: PrismaClient, k: Kurulum, sorgu = "";
  type Satir = { t: string; id: string; h: string; ev: string | null };
  const oku = async () => new Map((await db.$queryRawUnsafe<Satir[]>(sorgu)).map((s) => [`${s.t}:${s.id}`, s]));

  beforeAll(async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("ağ kapalı"); });
    for (const m of ["error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
    ({ db } = await import("@/lib/db"));
    k = await kur(db, `ys${Date.now().toString(36)}`);
    const { disOrg, ...kisiler } = k.u;
    expect(disOrg).toBeTruthy();
    const kimlik = [...Object.entries(k.ids).filter(([a]) => a !== "digerEventId").map(([, v]) => v), ...Object.values(kisiler)].join("|");
    // Kişiye giden ileti ve denetim kaydı A'nın verisi değildir; oturum satırı okunurken yenilenebilir
    const tablolar = await db.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'id' AND table_name NOT IN ('AuditLog', 'Session', 'Notification', 'EmailMessage', 'AuthToken')`;
    sorgu = tablolar.map(({ t }) => `SELECT '${t}' t, x.id, md5(x::text) h, to_jsonb(x)->>'eventId' ev FROM "${t}" x WHERE x::text ~ '${kimlik}'`).join(" UNION ALL ");
  }, 60_000);
  afterAll(async () => { await k?.temizle(); await db?.$disconnect(); });

  it(`başka etkinliğin organizatörü ${ISLEMLER.length} işlemin hiçbiriyle bu etkinliğin verisine dokunamaz`, async () => {
    const ilk = await oku(), ihlal: string[] = [];
    expect(ilk.size).toBeGreaterThan(50);
    for (const i of ISLEMLER.filter((x) => !["logoutAction", "castVoteAction"].includes(x.ad)) /* oylama herkese açıktır */) {
      const m = await import(`../../src/modules/${i.modul}/actions.ts`);
      h.jar.set("gj_session", k.oturum.disOrg!);
      const r = await Promise.resolve(m[i.ad](...argumanlar(i, k, k.ids.digerEventId))).catch(() => undefined);
      if (JSON.stringify(r?.data ?? "").includes(k.tag)) ihlal.push(`${i.anahtar}: yanıtta başka etkinliğin verisi var`);
      const son = await oku();
      for (const [a, s] of ilk) if (son.get(a)?.h !== s.h) ihlal.push(`${i.anahtar}: ${a} ${son.has(a) ? "değişti" : "silindi"}`);
      for (const [a, s] of son) if (!ilk.has(a) && s.ev !== k.ids.digerEventId) ihlal.push(`${i.anahtar}: ${a} eklendi`);
      if (ihlal.length) { ilk.clear(); son.forEach((s, a) => ilk.set(a, s)); }
    }
    expect(ihlal).toEqual([]);
  }, 90_000);

  it("organizatör, başka etkinlikte kaydı olan birinin hesap etkinleştirme bağlantısını ele geçiremez", async () => {
    const { buildInstructorTeamsMessage, assignStaff } = await import("@/modules/staff/service");
    const B = k.ids.digerEventId, kurban = await db.user.findUniqueOrThrow({ where: { id: k.u.katilimci } }); // kabul edilmiş, henüz şifre belirlememiş
    h.jar.set("gj_session", k.oturum.disOrg!);
    await expect(buildInstructorTeamsMessage(B, kurban.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await assignStaff(B, { email: kurban.email, role: "INSTRUCTOR" }); // kendi etkinliğine eğitmen atasa bile
    expect((await buildInstructorTeamsMessage(B, kurban.id)).text).not.toContain("token=");
    const { userId } = await assignStaff(B, { email: `yeni-egitmen.${k.tag}@example.com`, firstName: "Yeni", lastName: "Eğitmen", role: "INSTRUCTOR" });
    expect((await buildInstructorTeamsMessage(B, userId)).text).toContain("/hesap/aktivasyon?token=");
  });
});
