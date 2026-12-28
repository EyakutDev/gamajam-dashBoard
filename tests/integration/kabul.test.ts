/**
 * Kritik kabul testleri (şartname 26). Numaralar şartnamedekiyle aynıdır; 08–15, 22 ve 24 ilgili akış testlerindedir:
 *   npm run test:kabul
 * Oturum, token, posta kuyruğu ve dosya denetimi gerçektir; yalnızca Next.js'in çerez/başlık nesneleri taklit edilir.
 */
import { createServer, type Server } from "node:net";
import { NextRequest } from "next/server";
import { zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
const h = vi.hoisted(() => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(port), GITHUB_TOKEN: "" });
  for (const k of ["RESEND_API_KEY", "SMTP_USER", "S3_ENDPOINT"]) delete process.env[k];
  return { port, jar: new Map<string, string>(), ip: `10.${Math.floor(Math.random() * 250)}.${Date.now() % 250}.7` };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { name: k, value: h.jar.get(k) } : undefined), set: (k: string, v: string) => void h.jar.set(k, v), delete: (k: string) => void h.jar.delete(k) }),
  headers: async () => new Headers({ "x-forwarded-for": h.ip, "user-agent": "vitest" }),
}));

/** Tek bağlantılık en küçük SMTP sunucusu: gelen iletinin gövdesini saklar. */
function smtpServer(inbox: string[]) {
  return new Promise<Server>((ok) => {
    const s = createServer((c) => {
      let data = false, buf = "";
      c.write("220 test\r\n");
      c.on("error", () => undefined);
      c.on("data", (d) => {
        buf += d.toString("utf8");
        if (data) { if (buf.endsWith("\r\n.\r\n")) { inbox.push(buf); buf = ""; data = false; c.write("250 ok\r\n"); } return; }
        const line = buf; buf = "";
        if (/^DATA/i.test(line)) { data = true; c.write("354 gonder\r\n"); }
        else if (/^QUIT/i.test(line)) c.end("221 bye\r\n");
        else c.write("250 ok\r\n");
      });
    }).listen(h.port, "127.0.0.1", () => ok(s));
  });
}

describe.skipIf(!enabled)("kritik kabul testleri", () => {
  let db: typeof import("@/lib/db")["db"];
  let session: typeof import("@/modules/auth/session");
  let auth: typeof import("@/modules/auth/service");
  let pub: typeof import("@/modules/applications/public");
  let sel: typeof import("@/modules/applications/selection");
  let review: typeof import("@/modules/applications/review");
  let files: typeof import("@/modules/files/service");
  let local: typeof import("@/app/api/files/local/route");
  let ev: typeof import("@/modules/events/service");
  let pay: typeof import("@/modules/camp/payouts");
  let github: typeof import("@/modules/github/service");

  const tag = `kt${Date.now().toString(36)}`, DOMAIN = "ogr.balikesir.edu.tr";
  const base = String(Date.now()).slice(-7);
  let fac = "", dep = "", n = 0;
  const events: string[] = [], u: Record<string, string> = {};
  const day = 864e5;

  const mkEvent = async (key: string, settings: object = {}, quota = 5) => {
    const e = await db.event.create({ data: { slug: `${tag}-${key}`, name: `Kabul ${key}`, year: 2099, description: "test", status: "PUBLISHED", phase: "APPLICATION", applicationStart: new Date(Date.now() - day), applicationEnd: new Date(Date.now() + day), quotaProgrammer: quota, quotaDesigner: quota, settings } });
    events.push(e.id);
    return e;
  };
  const mkUser = async (key: string, data: object = {}) => (u[key] = (await db.user.create({ data: { email: `${key}.${tag}@${DOMAIN}`, firstName: key, lastName: "Test", emailVerifiedAt: new Date(), ...data } })).id);
  const role = (eventId: string, userId: string, r: "ORGANIZER" | "INSTRUCTOR" | "PARTICIPANT" | "JURY") => db.eventRoleAssignment.create({ data: { eventId, userId, role: r } });
  const as = async (key: string | null) => { h.jar.clear(); if (key) await session.createSession(u[key]); };
  const mkApp = async (eventId: string, data: object = {}) => {
    const no = `${base}${String(++n).padStart(3, "0")}`;
    return db.application.create({ data: { eventId, email: `${no}@${DOMAIN}`, studentNo: no, firstName: "Aday", lastName: `No${n}`, phone: "05550000000", facultyId: fac, departmentId: dep, classYear: 2, gpa: 3, category: "PROGRAMMER", status: "SUBMITTED", emailVerifiedAt: new Date(), submittedAt: new Date(), ...data } });
  };
  const upload = async (purpose: "TRANSCRIPT" | "GAME_BUILD" | "MEDIA" | "GAME_COVER", name: string, contentType: string, body: Uint8Array) => {
    const r = await files.requestUpload({ purpose, name, contentType, size: body.byteLength });
    const res = await local.PUT(new NextRequest(`http://localhost:3000${r.url}`, { method: "PUT", body: Buffer.from(body) }));
    expect(res.status).toBe(200);
    return r.fileId;
  };
  const pdf = async () => { const d = await PDFDocument.create(); d.addPage(); return d.save(); };
  const transcript = async () => { const id = await upload("TRANSCRIPT", "t.pdf", "application/pdf", await pdf()); await files.finalizeUpload(id); return id; };
  const form = (o: Record<string, unknown>) => ({ firstName: "Yeni", lastName: "Aday", phone: "0555 000 00 00", facultyId: fac, departmentId: dep, classYear: "2", gpa: "3,20", category: "PROGRAMMER", motivation: "Oyun yapmayı bir ekiple öğrenmek istiyorum.", experience: "Küçük denemeler", technologies: "C#", kvkk: "on", extra: {}, ...o });

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    [session, auth, pub, sel, review, files, local, ev, pay, github] = await Promise.all([import("@/modules/auth/session"), import("@/modules/auth/service"), import("@/modules/applications/public"), import("@/modules/applications/selection"), import("@/modules/applications/review"), import("@/modules/files/service"), import("@/app/api/files/local/route"), import("@/modules/events/service"), import("@/modules/camp/payouts"), import("@/modules/github/service")]);
    fac = (await db.faculty.create({ data: { name: `Fak ${tag}` } })).id;
    dep = (await db.department.create({ data: { facultyId: fac, name: "Bilgisayar" } })).id;
    for (const k of ["org", "digerOrg", "egitmen", "egitmen2", "katilimci"]) await mkUser(k);
    await mkUser("admin", { systemRole: "ADMIN" });
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    if (!db) return;
    await db.event.updateMany({ where: { slug: { contains: tag }, status: "ARCHIVED" }, data: { status: "PUBLISHED" } });
    await db.event.deleteMany({ where: { OR: [{ id: { in: events } }, { slug: { contains: tag } }] } });
    await db.user.deleteMany({ where: { OR: [{ email: { endsWith: `.${tag}@${DOMAIN}` } }, { studentNo: { startsWith: base } }, { email: { startsWith: base } }] } });
    await db.faculty.delete({ where: { id: fac } });
    await db.$disconnect();
  });

  it("KT-01: mükerrer başvuru engellenir (art arda, farklı e-postayla ve aynı anda)", async () => {
    const e = await mkEvent("basvuru"), no = `${base}901`;
    await as(null);
    const id = await transcript();
    await pub.submitApplication(e.slug, form({ email: `${no}@${DOMAIN}`, studentNo: no, transcriptFileId: id }));
    await expect(pub.submitApplication(e.slug, form({ email: `${no}@${DOMAIN}`, studentNo: `${base}902`, transcriptFileId: id }))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(pub.submitApplication(e.slug, form({ email: `${base}902@${DOMAIN}`, studentNo: no, transcriptFileId: id }))).rejects.toMatchObject({ code: "CONFLICT" });
    const no2 = `${base}903`;
    const ids = await Promise.all([transcript(), transcript()]);
    const r = await Promise.allSettled(ids.map((t, i) => pub.submitApplication(e.slug, form({ email: `${base}90${4 + i}@${DOMAIN}`, studentNo: no2, transcriptFileId: t }))));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "CONFLICT" });
    expect(await db.application.count({ where: { eventId: e.id } })).toBe(2);
  });

  it("KT-02: son kontenjan için aynı anda yapılan kabullerden yalnızca biri geçer", async () => {
    const e = await mkEvent("kontenjan", {}, 1);
    await role(e.id, u.org, "ORGANIZER");
    await as("org");
    const apps = [];
    for (let i = 0; i < 4; i++) apps.push(await mkApp(e.id));
    const r = await Promise.allSettled(apps.map((a) => sel.acceptApplication(e.id, a.id)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(String(x.reason.message)).toMatch(/kontenjanı dolu/);
    expect(await db.application.count({ where: { eventId: e.id, status: "ACCEPTED" } })).toBe(1);
    expect(await db.eventRoleAssignment.count({ where: { eventId: e.id, role: "PARTICIPANT" } })).toBe(1);
  });

  it("vazgeçen katılımcının yerine sıradaki yedek, kalanlar henüz sonuçlandırılmamış olsa da çağrılır", async () => {
    const e = await mkEvent("yedek", {}, 1);
    await role(e.id, u.org, "ORGANIZER");
    const [asil, yedek, disi] = [await mkApp(e.id, { selectionList: "PRINCIPAL", rank: 1 }), await mkApp(e.id, { selectionList: "RESERVE", rank: 2 }), await mkApp(e.id, { selectionList: "NONE", rank: 3 })];
    await as("org");
    await sel.acceptPrincipals(e.id);
    const { userId } = await db.participationInvite.findFirstOrThrow({ where: { applicationId: asil.id } });
    h.jar.clear(); await session.createSession(userId);
    await sel.respondInvite(e.id, false);
    const durum = async (id: string) => (await db.application.findUniqueOrThrow({ where: { id } })).status;
    expect(await Promise.all([asil, yedek, disi].map((x) => durum(x.id)))).toEqual(["WITHDRAWN", "ACCEPTED", "SUBMITTED"]);
    expect(await db.participationInvite.findFirstOrThrow({ where: { applicationId: yedek.id } })).toMatchObject({ status: "PENDING", fromReserve: true });
  });

  it("KT-03: önceki etkinlikte reddedilen aday tanınır ve puanına eklenir; kabul edilmiş aday tanınmaz", async () => {
    const eski = await mkEvent("onceki"), yeni = await mkEvent("sonraki");
    await role(yeni.id, u.org, "ORGANIZER");
    const [ret, kabul] = [await mkApp(eski.id, { status: "REJECTED" }), await mkApp(eski.id, { status: "ACCEPTED" })];
    await as(null);
    for (const a of [ret, kabul]) await pub.submitApplication(yeni.slug, form({ email: a.email, studentNo: a.studentNo, transcriptFileId: await transcript() }));
    const [r1, r2] = await Promise.all([ret, kabul].map((a) => db.application.findFirstOrThrow({ where: { eventId: yeni.id, studentNo: a.studentNo } })));
    expect([r1.previouslyRejected, r2.previouslyRejected]).toEqual([true, false]);
    // Aynı puanı alan iki adaydan önceden reddedilen öne geçer
    const k = await db.criterion.create({ data: { eventId: yeni.id, scope: "APPLICATION", name: "Motivasyon", weight: 1, maxScore: 10 } });
    await db.application.updateMany({ where: { eventId: yeni.id }, data: { status: "SUBMITTED", emailVerifiedAt: new Date(), submittedAt: new Date() } });
    await as("org");
    for (const a of [r1, r2]) await review.saveReview(yeni.id, a.id, { scores: { [k.id]: 6 }, submit: true });
    const s = await Promise.all([r1, r2].map((a) => db.application.findUniqueOrThrow({ where: { id: a.id } })));
    expect(Number(s[0].finalScore)).toBeGreaterThan(Number(s[1].finalScore));
  });

  it("KT-04: posta sunucusu kapalıyken kabul geçerli kalır; sunucu dönünce aynı ileti yeniden gönderilir", async () => {
    const e = await mkEvent("posta");
    await role(e.id, u.org, "ORGANIZER");
    await as("org");
    const [a, b] = [await mkApp(e.id), await mkApp(e.id)];
    for (const x of [a, b]) await sel.acceptApplication(e.id, x.id);
    const after = await db.application.findUniqueOrThrow({ where: { id: a.id }, include: { invite: true } });
    expect(after.status).toBe("ACCEPTED");
    expect(after.invite?.status).toBe("PENDING");
    const mail = (id: string) => db.emailMessage.findFirstOrThrow({ where: { relatedId: id, templateKey: "application.accepted" } });
    expect(await mail(a.id)).toMatchObject({ status: "FAILED", attempts: 1 });
    expect((await mail(a.id)).lastError).toBeTruthy();

    const inbox: string[] = [], srv = await smtpServer(inbox);
    try {
      expect(await sel.resendAcceptance(e.id, a.id)).toBe(true);
      // Organizatör hiçbir şey yapmasa da zamanlanmış iş gönderir
      await db.emailMessage.updateMany({ where: { relatedId: b.id }, data: { nextAttemptAt: new Date(0) } });
      const { processEmailQueue } = await import("@/modules/notify/email");
      await processEmailQueue(1);
    } finally { srv.close(); }
    expect((await mail(a.id)).status).toBe("SENT");
    expect((await mail(b.id)).status).toBe("SENT");
    expect(inbox.filter((m) => m.includes(a.email))).toHaveLength(1);
    expect(await db.application.count({ where: { eventId: e.id, status: "ACCEPTED" } })).toBe(2);
  });

  it("KT-05: geçici şifre ve aktivasyon bağlantısı ikinci kez kullanılamaz", async () => {
    const e = await mkEvent("gecici", { selection: { acceptanceMethod: "TEMP_PASSWORD" } }), e2 = await mkEvent("baglanti", { selection: { acceptanceMethod: "ACTIVATION_LINK" } });
    for (const x of [e, e2]) await role(x.id, u.org, "ORGANIZER");
    await as("org");
    const a = await mkApp(e.id), b = await mkApp(e2.id);
    await sel.acceptApplication(e.id, a.id);
    await sel.acceptApplication(e2.id, b.id);
    const text = async (id: string) => (await db.emailMessage.findFirstOrThrow({ where: { relatedId: id, templateKey: "application.accepted" } })).text;
    const password = /geçici şifre: (\S+)/.exec(await text(a.id))![1];

    h.jar.clear();
    const r = await Promise.allSettled([1, 2, 3].map(() => auth.login({ email: a.email, password })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    // İlk giriş yalnızca şifre değiştirmeye yarar
    await expect(session.requireUser()).rejects.toThrow(/şifrenizi değiştirmelisiniz/);
    await expect(auth.login({ email: a.email, password })).rejects.toThrow(/daha önce kullanılmış/);
    await auth.changePassword({ current: password, next: "Yepyeni12345!", confirm: "Yepyeni12345!" });
    await expect(auth.login({ email: a.email, password })).rejects.toThrow(/hatalı/);
    await expect(auth.login({ email: a.email, password: "Yepyeni12345!" })).resolves.toMatchObject({ mustChangePassword: false });

    const token = /aktivasyon\?token=([\w-]+)/.exec(await text(b.id))![1];
    await auth.activateAccount(token, "Yepyeni12345!");
    await expect(auth.activateAccount(token, "Baskasi12345!")).rejects.toThrow(/daha önce kullanılmış/);
  });

  it("KT-06: transkripti yalnızca o etkinliğin organizatörü açar; bağlantı oynanamaz, erişim kayda geçer", async () => {
    const e = await mkEvent("transkript"), baska = await mkEvent("baska-etkinlik");
    await role(e.id, u.org, "ORGANIZER"); await role(baska.id, u.digerOrg, "ORGANIZER");
    await role(e.id, u.katilimci, "PARTICIPANT"); await role(e.id, u.egitmen, "INSTRUCTOR");
    await as(null);
    const no = `${base}910`, fileId = await transcript();
    await pub.submitApplication(e.slug, form({ email: `${no}@${DOMAIN}`, studentNo: no, transcriptFileId: fileId }));
    const app = await db.application.findFirstOrThrow({ where: { eventId: e.id } });
    for (const who of [null, "katilimci", "egitmen", "digerOrg"]) { await as(who); await expect(review.transcriptUrl(e.id, app.id), String(who)).rejects.toThrow(); }
    // Kendi etkinliğinin numarasıyla başkasının başvurusunu istemek
    await as("digerOrg");
    await expect(review.transcriptUrl(baska.id, app.id)).rejects.toThrow();
    // Başkasının yüklediği dosyayı kendi başvurusuna bağlamak
    await as(null);
    await expect(pub.submitApplication(baska.slug, form({ email: `${base}911@${DOMAIN}`, studentNo: `${base}911`, transcriptFileId: fileId }))).rejects.toMatchObject({ code: "FORBIDDEN" });

    await as("org");
    const link = `http://localhost:3000${await review.transcriptUrl(e.id, app.id)}`;
    expect((await local.GET(new NextRequest(link))).status).toBe(200);
    const other = new URL(link); other.searchParams.set("key", "transcript/2099/baska/t.pdf");
    const later = new URL(link); later.searchParams.set("exp", String(Date.now() + 1e9));
    for (const x of [other, later]) expect((await local.GET(new NextRequest(x))).status).toBe(403);
    expect(await db.auditLog.count({ where: { eventId: e.id, action: "file.transcript_view", actorId: u.org } })).toBe(1);
  });

  it("KT-07: görevi olmadığı etkinliğe erişim engellenir, varlığı da sızmaz; rol kalkınca erişim biter", async () => {
    const { getPanelEvent, requirePanelRole } = await import("@/modules/panel/context");
    const e = await mkEvent("yetkisiz");
    await role(e.id, u.org, "ORGANIZER"); await role(e.id, u.katilimci, "PARTICIPANT");
    const app = await mkApp(e.id);
    const yok = /404/;
    await as("digerOrg");
    await expect(getPanelEvent(e.id)).rejects.toThrow(yok);
    await expect(getPanelEvent("olmayan-etkinlik")).rejects.toThrow(yok);
    await expect(review.getApplicationDetail(e.id, app.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sel.acceptApplication(e.id, app.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ev.updateEventSettings(e.id, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as("katilimci");
    await expect(getPanelEvent(e.id)).resolves.toMatchObject({ roles: ["PARTICIPANT"] });
    await expect(requirePanelRole(e.id, "ORGANIZER")).rejects.toThrow(yok);
    await db.eventRoleAssignment.updateMany({ where: { eventId: e.id, userId: u.katilimci }, data: { revokedAt: new Date() } });
    await expect(getPanelEvent(e.id)).rejects.toThrow(yok);
  });

  const mkPayout = async (eventId: string, data: object = {}) => {
    const t = await db.training.create({ data: { eventId, title: "Ders", startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() - day + 36e5), plannedMinutes: 60, actualMinutes: 60, status: "COMPLETED", staff: { create: { userId: u.egitmen, role: "INSTRUCTOR" } } } });
    return db.payout.create({ data: { eventId, trainingId: t.id, userId: u.egitmen, role: "INSTRUCTOR", approvedMinutes: 60, hourlyRate: 1000, amount: 1000, ...data } });
  };

  it("KT-16 ve KT-17: iki organizatör aynı anda işlem yaparsa onaylı ya da ödenmiş hakediş ezilmez", async () => {
    const e = await mkEvent("hakedis");
    await role(e.id, u.org, "ORGANIZER");
    await as("org");
    await db.rateCard.create({ data: { eventId: e.id, role: "INSTRUCTOR", hourlyRate: 1000 } });
    // Diğer organizatörün işlemi: satırı kilitler, onaylar; bizimki okuduktan SONRA tamamlanır
    const arada = async (id: string, data: object, bizimki: () => Promise<unknown>) => {
      let p!: Promise<PromiseSettledResult<unknown>[]>;
      await db.$transaction(async (tx) => {
        await tx.payout.update({ where: { id }, data });
        p = Promise.allSettled([bizimki()]);
        await new Promise((r) => setTimeout(r, 400));
      });
      return (await p)[0];
    };
    const bekleyen = await mkPayout(e.id);
    const r1 = await arada(bekleyen.id, { status: "APPROVED", approvedAt: new Date() }, () => pay.approveDuration(bekleyen.trainingId, { actualMinutes: 30, reason: "Erken bitti" }));
    expect(r1).toMatchObject({ status: "fulfilled", value: { updated: [], locked: [expect.any(String)] } });
    expect(await db.payout.findUniqueOrThrow({ where: { id: bekleyen.id } })).toMatchObject({ status: "APPROVED", approvedMinutes: 60 });

    const onayli = await mkPayout(e.id, { status: "APPROVED", approvedAt: new Date() });
    const r2 = await arada(onayli.id, { status: "PAID", paidAt: new Date() }, () => pay.adjustPayout(e.id, onayli.id, 30, "Erken bitti"));
    expect(r2.status).toBe("rejected");
    expect(await db.payout.findUniqueOrThrow({ where: { id: onayli.id } })).toMatchObject({ status: "PAID", approvedMinutes: 60 });
    expect(await db.payoutAdjustment.count({ where: { payoutId: { in: [bekleyen.id, onayli.id] } } })).toBe(0);
  });

  it("KT-17: süre düzeltmesi gerekçesiz yapılamaz, eski ve yeni değeriyle denetim kaydına yazılır", async () => {
    const e = await mkEvent("duzeltme");
    await role(e.id, u.org, "ORGANIZER");
    await as("org");
    const p = await mkPayout(e.id);
    await expect(pay.adjustPayout(e.id, p.id, 45, " ")).rejects.toThrow(/gerekçe/);
    await pay.adjustPayout(e.id, p.id, 45, "Ders erken bitti");
    const log = await db.auditLog.findFirstOrThrow({ where: { eventId: e.id, action: "payout.adjust" } });
    expect(log).toMatchObject({ actorId: u.org, entityId: p.id, reason: "Ders erken bitti", before: { minutes: 60, amount: "1000" }, after: { minutes: 45, amount: "750" } });
  });

  it("KT-18: eğitmen yalnızca kendi ücretini görür; liste, tarife ve dosya başkasına kapalıdır", async () => {
    const e = await mkEvent("ucret");
    await role(e.id, u.org, "ORGANIZER"); await role(e.id, u.egitmen, "INSTRUCTOR"); await role(e.id, u.egitmen2, "INSTRUCTOR"); await role(e.id, u.katilimci, "PARTICIPANT");
    await mkPayout(e.id);
    await as("egitmen2");
    const mine = await pay.myPayouts(e.id);
    expect(JSON.stringify(mine)).not.toContain("1000");
    const { GET } = await import("@/app/api/export/[kind]/route");
    for (const who of ["egitmen2", "katilimci", "digerOrg", null]) {
      await as(who);
      await expect(pay.listPayouts(e.id), String(who)).rejects.toThrow();
      await expect(pay.listRateCards(e.id), String(who)).rejects.toThrow();
      const res = await GET(new NextRequest(`http://localhost:3000/api/export/payouts?event=${e.id}`), { params: Promise.resolve({ kind: "payouts" }) });
      expect([401, 403, 404], String(who)).toContain(res.status);
    }
    await as("egitmen");
    expect(JSON.stringify(await pay.myPayouts(e.id))).toContain("1000");
  });

  it("KT-19: zararlı, uzantısı değiştirilmiş ya da izinsiz dosya reddedilir", async () => {
    await as("katilimci");
    const bytes = (s: string) => new TextEncoder().encode(s);
    const evilPdf = await PDFDocument.create(); evilPdf.addPage(); evilPdf.addJavaScript("x", "app.alert(1)");
    const bad: [string, Parameters<typeof upload>, RegExp][] = [
      ["exe → pdf", ["TRANSCRIPT", "t.pdf", "application/pdf", new Uint8Array([0x4d, 0x5a, 0x90, 0, ...new Array(200).fill(1)])], /içerik türü/],
      ["html → pdf", ["TRANSCRIPT", "t.pdf", "application/pdf", bytes("<html><script>alert(1)</script></html>")], /içerik türü/],
      ["betikli pdf", ["TRANSCRIPT", "t.pdf", "application/pdf", await evilPdf.save({ useObjectStreams: false })], /betik/],
      ["yol aşan zip", ["GAME_BUILD", "o.zip", "application/zip", zipSync({ "../../sunucu.js": bytes("x"), "index.html": bytes("x") })], /geçersiz yol/],
      ["zip bombası", ["GAME_BUILD", "o.zip", "application/zip", zipSync({ "index.html": new Uint8Array(60 * 1024 * 1024) })], /sıkıştırma/],
      ["zip → png", ["GAME_COVER", "k.png", "image/png", zipSync({ a: bytes("x") })], /içerik türü/],
    ];
    for (const [name, args, why] of bad) {
      const id = await upload(...args);
      await expect(files.finalizeUpload(id), name).rejects.toThrow(why);
      expect((await db.fileObject.findUniqueOrThrow({ where: { id } })).status, name).toBe("REJECTED");
      await expect(files.claimFile(id, args[0]), name).rejects.toThrow(/doğrulanmadı/);
    }
    // İzinsiz tür, büyük dosya, bildirilenden büyük içerik ve girişsiz yükleme daha yükleme başlamadan durur
    await expect(files.requestUpload({ purpose: "MEDIA", name: "x.svg", contentType: "image/svg+xml", size: 10 })).rejects.toThrow(/İzin verilen/);
    await expect(files.requestUpload({ purpose: "TRANSCRIPT", name: "x.pdf", contentType: "application/pdf", size: 11 * 1024 * 1024 })).rejects.toThrow(/en fazla/);
    const r = await files.requestUpload({ purpose: "TRANSCRIPT", name: "../../x.pdf", contentType: "application/pdf", size: 10 });
    expect(decodeURIComponent(r.url)).not.toContain("..");
    expect((await local.PUT(new NextRequest(`http://localhost:3000${r.url}`, { method: "PUT", body: "x".repeat(50) }))).status).toBe(400);
    await as(null);
    await expect(files.requestUpload({ purpose: "GAME_BUILD", name: "o.zip", contentType: "application/zip", size: 10 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Yükleme adresi tek kullanımlıktır: denetimden geçen dosya sonradan başkasıyla değiştirilemez
    const temiz = Buffer.from(await pdf()), yer = await files.requestUpload({ purpose: "TRANSCRIPT", name: "t.pdf", contentType: "application/pdf", size: temiz.byteLength });
    const koy = (body: Buffer) => local.PUT(new NextRequest(`http://localhost:3000${yer.url}`, { method: "PUT", body: new Uint8Array(body) }));
    expect((await koy(temiz)).status).toBe(200);
    await files.finalizeUpload(yer.fileId);
    expect((await koy(Buffer.alloc(temiz.byteLength, "x"))).status).toBe(412);
    const good = await transcript();
    expect((await db.fileObject.findUniqueOrThrow({ where: { id: good } })).status).toBe("READY");
  });

  it("KT-20: yeni yılın görsel teması geçmiş etkinliğin görünümünü değiştirmez", async () => {
    await as("admin");
    const basics = { name: `${tag} eski`, year: 2098, description: "Eski yılın etkinliği", quotaProgrammer: 4, quotaDesigner: 2 } as Parameters<typeof ev.createEvent>[0];
    const eski = await ev.createEvent(basics); events.push(eski.id);
    const theme = (id: string) => db.event.findUniqueOrThrow({ where: { id }, include: { activeTheme: true, themes: true } });
    const t0 = (await theme(eski.id)).activeTheme!;
    const input = { primaryColor: "#112233", accentColor: "#445566", backgroundColor: "#ffffff", textColor: "#111111", headingFont: t0.headingFont, bodyFont: t0.bodyFont, homeLayout: t0.homeLayout, story: t0.story } as unknown as Parameters<typeof ev.saveThemeVersion>[1];
    await ev.saveThemeVersion(eski.id, input);
    const before = (await theme(eski.id)).activeTheme!;
    await db.event.update({ where: { id: eski.id }, data: { status: "ARCHIVED", phase: "COMPLETED", archivedAt: new Date() } });
    const yeni = await ev.createEvent({ ...basics, name: `${tag} yeni`, year: 2099 }, eski.id); events.push(yeni.id);
    expect((await theme(yeni.id)).activeTheme).toMatchObject({ primaryColor: "#112233", version: 1 });
    await ev.saveThemeVersion(yeni.id, { ...input, primaryColor: "#aa0000" });
    expect((await theme(yeni.id)).activeTheme!.primaryColor).toBe("#aa0000");
    expect((await theme(eski.id)).activeTheme).toEqual(before);
    await expect(ev.saveThemeVersion(eski.id, { ...input, primaryColor: "#aa0000" })).rejects.toThrow();
    // Uygulama katmanı atlansa bile veritabanı arşivdeki temayı kilitler
    await expect(db.eventTheme.update({ where: { id: before.id }, data: { primaryColor: "#aa0000" } })).rejects.toThrow();
  });

  it("KT-21: GitHub kapalıyken başvuru, inceleme ve puanlama çalışır; varsa son bilgi gösterilir", async () => {
    const e = await mkEvent("github");
    await role(e.id, u.org, "ORGANIZER");
    const k = await db.criterion.create({ data: { eventId: e.id, scope: "APPLICATION", name: "Deneyim", weight: 1, maxScore: 10 } });
    const name = `${tag}-gh`.slice(0, 38), no = `${base}920`;
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ağ yok"); }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await as(null);
    await pub.submitApplication(e.slug, form({ email: `${no}@${DOMAIN}`, studentNo: no, transcriptFileId: await transcript(), githubUsername: `https://github.com/${name}` }));
    const app = await db.application.findFirstOrThrow({ where: { eventId: e.id } });
    expect(app.githubUsername?.toLowerCase()).toBe(name.toLowerCase());
    await db.application.update({ where: { id: app.id }, data: { status: "SUBMITTED", emailVerifiedAt: new Date() } });
    expect(await github.getGithubSummary(name)).toMatchObject({ status: "unavailable" });
    await as("org");
    await expect(review.getApplicationDetail(e.id, app.id)).resolves.toBeTruthy();
    await review.saveReview(e.id, app.id, { scores: { [k.id]: 8 }, submit: true });
    await sel.acceptApplication(e.id, app.id);
    // Daha önce alınmış bilgi varsa eski olduğu belirtilerek gösterilir
    await db.githubProfileCache.update({ where: { username: name.toLowerCase() }, data: { status: "ok", data: { username: name }, fetchedAt: new Date(Date.now() - 2 * day) } });
    expect(await github.getGithubSummary(name)).toMatchObject({ status: "stale", data: { username: name } });
    await db.githubProfileCache.delete({ where: { username: name.toLowerCase() } });
  });

  it("KT-23: oyun dosyaları ayrı kökenden ve korumalı alanda sunulur", async () => {
    const { env } = await import("@/lib/env");
    const storage = await import("@/modules/files/storage");
    expect(new URL(storage.gamesUrl("games/x/index.html")).origin).not.toBe(new URL(env.APP_URL).origin);
    const key = `games/${tag}/index.html`;
    await storage.putObject("PUBLIC", key, new TextEncoder().encode("<p>oyun"), "text/html");
    const { GET } = await import("@/app/api/files/public/[...key]/route");
    const res = await GET(new Request("http://localhost:3000"), { params: Promise.resolve({ key: key.split("/") }) });
    await storage.deleteObject("PUBLIC", key);
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toMatch(/^sandbox allow-scripts/);
    expect(csp).not.toMatch(/allow-same-origin|allow-top-navigation|allow-popups|allow-forms/);
    expect(csp).toContain("frame-ancestors");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
