/** Medya (gerçek PostgreSQL + depo): görünürlük, üst veri temizliği, etkileşim ve moderasyon kuralları. */
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toSafeError } from "@/lib/errors";

const enabled = /_test(\?|$)/.test(process.env.DATABASE_URL ?? "");
let current: Record<string, unknown> | null = null;
vi.mock("@/modules/auth/session", () => ({ getCurrentUser: async () => current, requireUser: async () => current, requireAdmin: async () => current }));
vi.mock("@/lib/request", () => ({ requestMeta: async () => ({ ip: "10.8.7.9", userAgent: "vitest" }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

describe.skipIf(!enabled)("medya ve galeri (entegrasyon)", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let svc: typeof import("@/modules/media/service");
  let files: typeof import("@/modules/files/service");
  let storage: typeof import("@/modules/files/storage");
  let ret: typeof import("@/modules/privacy/retention");
  const tag = `md${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  const as = (k: string | null) => { current = k ? { id: ids[k], systemRole: k === "admin" ? "ADMIN" : "USER", firstName: k, lastName: "Soy" } : null; };
  const fails = async (p: Promise<unknown>, code: string) => expect(await p.then(() => "OK", (e) => toSafeError(e).code)).toBe(code);
  const photo = () => sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#d08040" } }).withExif({ IFD0: { Make: "GizliKamera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "39/1 38/1 0/1" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const upload = async (body: Uint8Array, contentType = "image/jpeg") => {
    const slot = await files.requestUpload({ purpose: "MEDIA", name: `${tag}.jpg`, size: body.byteLength, contentType, eventId: ids.event });
    const f = await db.fileObject.findUniqueOrThrow({ where: { id: slot.fileId } });
    await storage.putObject("PRIVATE", f.key, body, contentType);
    return files.finalizeUpload(slot.fileId);
  };
  const base = { fileIds: [] as string[], visibility: "EVENT" as const, tagUsers: [] as string[], tagTeams: [] as string[] };
  const share = async (extra = {}) => (await svc.createMedia(ids.event, { ...base, fileIds: [(await upload(await photo())).id], ...extra }))[0];

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    svc = await import("@/modules/media/service");
    files = await import("@/modules/files/service");
    storage = await import("@/modules/files/storage");
    ret = await import("@/modules/privacy/retention");
    for (const k of ["admin", "org", "ali", "ayse", "can", "disardan"]) ids[k] = (await db.user.create({ data: { email: `${k}.${tag}@example.com`, firstName: k, lastName: "Soy", ...(k === "admin" && { systemRole: "ADMIN" }) } })).id;
    const mk = (slug: string, roles: [string, "ORGANIZER" | "PARTICIPANT"][]) => db.event.create({ data: { slug, name: slug, year: 2092, description: "Sentetik", status: "PUBLISHED", phase: "JAM", roles: { create: roles.map(([u, role]) => ({ userId: ids[u], role })) } } });
    ids.event = (await mk(tag, [["org", "ORGANIZER"], ["ali", "PARTICIPANT"], ["ayse", "PARTICIPANT"], ["can", "PARTICIPANT"]])).id;
    ids.other = (await mk(`${tag}-2`, [["disardan", "ORGANIZER"]])).id;
    ids.team = (await db.team.create({ data: { eventId: ids.event, name: "Takım", slug: "t" } })).id;
    ids.foreignTeam = (await db.team.create({ data: { eventId: ids.other, name: "Yabancı", slug: "y" } })).id;
  });
  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: { in: [ids.event, ids.other] } } });
    for (const f of await db.fileObject.findMany({ where: { originalName: { contains: tag } } })) await storage.deleteObject(f.visibility, f.key);
    await db.fileObject.deleteMany({ where: { originalName: { contains: tag } } });
    await db.user.deleteMany({ where: { id: { in: ["admin", "org", "ali", "ayse", "can", "disardan"].map((k) => ids[k]) } } });
    await db.$disconnect();
  });

  it("fotoğraf küçültülür, yönü düzeltilir, konum ve cihaz bilgisi silinir, özgün dosya kalmaz", async () => {
    as("ali");
    const raw = await photo();
    expect(raw.includes("GizliKamera")).toBe(true);
    const slot = await files.requestUpload({ purpose: "MEDIA", name: `${tag}.jpg`, size: raw.byteLength, contentType: "image/jpeg", eventId: ids.event });
    const before = await db.fileObject.findUniqueOrThrow({ where: { id: slot.fileId } });
    await storage.putObject("PRIVATE", before.key, raw, "image/jpeg");
    const f = await files.finalizeUpload(slot.fileId);
    expect(f).toMatchObject({ mimeType: "image/webp", width: 960, height: 1920 });
    for (const [key, max] of [[f.key, 1920], [storage.thumbKey(f.key), 640]] as const) {
      const out = Buffer.from(await storage.readAll("PRIVATE", key));
      const meta = await sharp(out).metadata();
      expect(meta.exif).toBeUndefined();
      expect(out.includes("GizliKamera")).toBe(false);
      expect(Math.max(meta.width!, meta.height!)).toBe(max);
    }
    await expect(storage.readAll("PRIVATE", before.key)).rejects.toThrow();
  });
  it("görsel gibi görünen bozuk dosya reddedilir", async () => {
    as("ali");
    await fails(upload(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(400).fill(7)])), "BUSINESS_RULE");
  });

  it("etkinliğe özel içerik dışarıya, gizlenen içerik diğer katılımcılara kapalıdır", async () => {
    as("ali");
    const priv = await share({ caption: "özel" });
    const pub = await share({ visibility: "PUBLIC", caption: "açık" });
    ids.priv = priv; ids.pub = pub;
    for (const who of [null, "disardan"]) {
      as(who);
      await fails(svc.mediaFileUrl(priv, "k"), "NOT_FOUND");
      expect(await svc.mediaFileUrl(pub, "k")).toBeTruthy();
    }
    as("ayse");
    expect(await svc.mediaFileUrl(priv, "b")).toBeTruthy();
    await fails(svc.mediaDetail(ids.other, priv), "NOT_FOUND");
    const g = (await svc.publicGallery(tag, {}))!;
    expect(g.items.map((i) => i.id)).toEqual([pub]);
    expect(JSON.stringify(g.items)).not.toMatch(/ali|özel|uploader/);
    as("org");
    await svc.setHidden(pub, true);
    for (const who of [null, "ayse"]) { as(who); await fails(svc.mediaFileUrl(pub, "b"), "NOT_FOUND"); }
    expect((await svc.publicGallery(tag, {}))!.total).toBe(0);
    expect((await svc.wallItems(ids.event)).some((x) => x.id === pub)).toBe(false);
    as("ali");
    expect(await svc.mediaFileUrl(pub, "b")).toBeTruthy();
    as("org");
    await svc.setHidden(pub, false);
    await db.event.update({ where: { id: ids.event }, data: { status: "DRAFT" } });
    as(null);
    await fails(svc.mediaFileUrl(pub, "b"), "NOT_FOUND");
    await db.event.update({ where: { id: ids.event }, data: { status: "PUBLISHED" } });
  });

  it("etkinlik dışından paylaşım, beğeni ve yorum yapılamaz; başkasının dosyası kullanılamaz", async () => {
    as("ali");
    const f = await upload(await photo());
    as("ayse");
    await fails(svc.createMedia(ids.event, { ...base, fileIds: [f.id] }), "FORBIDDEN");
    as("disardan");
    await fails(svc.createMedia(ids.event, { ...base, videoUrl: "https://youtu.be/dQw4w9WgXcQ" }), "FORBIDDEN");
    await fails(svc.setLike(ids.pub, true), "FORBIDDEN");
    await fails(svc.addComment(ids.pub, "selam"), "FORBIDDEN");
    await fails(svc.gallery(ids.event, {}), "FORBIDDEN");
    await fails(svc.listReports(ids.event), "FORBIDDEN");
  });

  it("düzenleme ve silme yalnızca yükleyene ve organizatöre açıktır; organizatör özel içeriği herkese açamaz", async () => {
    as("ayse");
    await fails(svc.deleteMedia(ids.priv), "FORBIDDEN");
    await fails(svc.editMedia(ids.priv, { ...base, caption: "x" }), "FORBIDDEN");
    as("org");
    await fails(svc.editMedia(ids.priv, { ...base, visibility: "PUBLIC", consent: "1" }), "BUSINESS_RULE");
    as("ali");
    await fails(svc.editMedia(ids.priv, { ...base, visibility: "PUBLIC" }), "BUSINESS_RULE");
    expect(svc.createSchema.safeParse({ videoUrl: "https://youtu.be/dQw4w9WgXcQ", visibility: "PUBLIC" }).success).toBe(false);
    expect(svc.createSchema.safeParse({ videoUrl: "https://kotu.example/dQw4w9WgXcQ" }).success).toBe(false);
  });

  it("yalnızca aynı etkinliğin kişisi ve takımı etiketlenir; kişi etiketini kaldırabilir", async () => {
    as("ali");
    await fails(share({ tagUsers: [ids.disardan] }), "BUSINESS_RULE");
    await fails(share({ tagTeams: [ids.foreignTeam] }), "BUSINESS_RULE");
    const id = await share({ tagUsers: [ids.ayse], tagTeams: [ids.team] });
    expect(await db.notification.count({ where: { userId: ids.ayse, type: "media" } })).toBe(1);
    as("ayse");
    expect((await svc.gallery(ids.event, { view: "etiket" })).items.map((i) => i.id)).toEqual([id]);
    await svc.untagMe(id);
    expect((await db.mediaTag.findMany({ where: { mediaId: id } })).map((t) => t.teamId)).toEqual([ids.team]);
  });

  it("beğeni kişi başına tektir", async () => {
    as("ayse");
    await Promise.all([svc.setLike(ids.priv, true), svc.setLike(ids.priv, true)]);
    expect(await svc.setLike(ids.priv, true)).toBe(1);
    expect(await svc.setLike(ids.priv, false)).toBe(0);
  });

  it("şikâyet tekildir, üç şikâyet içeriği gizler, organizatör geri açabilir", async () => {
    as("ali");
    await fails(svc.report(ids.priv, { reason: "kendi içeriğim" }), "BUSINESS_RULE");
    for (const k of ["ayse", "can"]) { as(k); await svc.report(ids.priv, { reason: "uygunsuz içerik" }); }
    await fails(svc.report(ids.priv, { reason: "tekrar bildirim" }), "BUSINESS_RULE");
    expect((await db.mediaItem.findUniqueOrThrow({ where: { id: ids.priv } })).status).toBe("VISIBLE");
    as("org");
    await svc.report(ids.priv, { reason: "ben de bildirdim" });
    expect((await db.mediaItem.findUniqueOrThrow({ where: { id: ids.priv } })).status).toBe("HIDDEN");
    const key = `m:${ids.priv}`;
    expect((await svc.listReports(ids.event))[0]).toMatchObject({ key, rows: { length: 3 } });
    as("ayse");
    await fails(svc.resolveReports(ids.event, key, "KEEP"), "FORBIDDEN");
    as("disardan"); // başka etkinliğin organizatörü
    await fails(svc.resolveReports(ids.other, key, "KEEP"), "NOT_FOUND");
    as("org");
    await svc.resolveReports(ids.event, key, "KEEP");
    expect((await db.mediaItem.findUniqueOrThrow({ where: { id: ids.priv } })).status).toBe("VISIBLE");
    expect(await svc.listReports(ids.event)).toHaveLength(0);
  });

  it("gizlenen yorumu yazan ve organizatör dışında kimse görmez", async () => {
    as("ayse");
    await svc.addComment(ids.priv, "kaba yorum");
    const c = await db.mediaComment.findFirstOrThrow({ where: { mediaId: ids.priv } });
    as("can");
    await fails(svc.deleteComment(c.id), "FORBIDDEN");
    await svc.report(ids.priv, { reason: "hakaret içeriyor", commentId: c.id });
    as("org");
    await svc.resolveReports(ids.event, `c:${c.id}`, "HIDE");
    const seen = async (k: string) => { as(k); return (await svc.mediaDetail(ids.event, ids.priv)).comments.length; };
    expect([await seen("can"), await seen("ayse"), await seen("org")]).toEqual([0, 1, 1]);
  });

  it("albüm başka etkinlikten seçilemez; arşivde yeni paylaşım kapalı, gizleme açıktır", async () => {
    as("disardan");
    await svc.saveAlbum(ids.other, "Yabancı albüm");
    const alb = await db.mediaAlbum.findFirstOrThrow({ where: { eventId: ids.other } });
    as("ali");
    await fails(svc.saveAlbum(ids.event, "Yetkisiz"), "FORBIDDEN");
    await fails(share({ albumId: alb.id }), "BUSINESS_RULE");
    const f = await upload(await photo());
    await db.event.update({ where: { id: ids.event }, data: { status: "ARCHIVED" } });
    await fails(svc.createMedia(ids.event, { ...base, fileIds: [f.id] }), "BUSINESS_RULE");
    as("org");
    await svc.setHidden(ids.pub, true);
    await svc.setHidden(ids.pub, false);
    await db.event.update({ where: { id: ids.event }, data: { status: "PUBLISHED" } });
  });

  it("silinen paylaşımın ve silinen kişinin dosyaları depodan da gider; bağlanmamış yükleme temizlenir", async () => {
    as("ali");
    const id = await share();
    const f = (await db.mediaItem.findUniqueOrThrow({ where: { id }, include: { file: true } })).file!;
    await svc.deleteMedia(id);
    for (const k of [f.key, storage.thumbKey(f.key)]) await expect(storage.readAll("PRIVATE", k)).rejects.toThrow();
    expect(await db.fileObject.count({ where: { id: f.id } })).toBe(0);

    const loose = await upload(await photo());
    await db.fileObject.update({ where: { id: loose.id }, data: { createdAt: new Date(Date.now() - 3 * 864e5) } });
    // İş her seferinde sınırlı sayıda dosya siler; önceki koşulardan kalanlar bitene kadar yinelenir
    for (let i = 0; i < 20; i++) { const r = await ret.runRetention(); if (!r.orphans && !r.transcripts) break; }
    expect(await db.fileObject.count({ where: { id: loose.id } })).toBe(0);
    expect(await db.mediaItem.count({ where: { id: ids.priv } })).toBe(1);

    const own = (await db.mediaItem.findUniqueOrThrow({ where: { id: ids.priv }, include: { file: true } })).file!;
    as("admin");
    await ret.eraseUser(ids.ali, "talep");
    expect(await db.mediaItem.count({ where: { uploaderId: ids.ali } })).toBe(0);
    await expect(storage.readAll("PRIVATE", own.key)).rejects.toThrow();
  });
});
