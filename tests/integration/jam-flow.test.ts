/**
 * Game Jam akışı (servis katmanı + gerçek PostgreSQL). Kapsanan kritik kabul testleri:
 *  10 yetersiz tasarımcıda tutarsız takım üretilmez · 11 tema erken okunamaz · 12 ayrılan üyenin yetkisi düşer
 *  13 süre sonrası teslim engellenir · 14 başka jürinin puanı değiştirilemez · 15 hatalı ağırlık reddedilir
 *  24 eşzamanlı oylar tutarlı kalır
 * Yalnızca adı "_test" ile biten veritabanında çalışır; oturum ve istek başlıkları taklit edilir.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL ?? "";
const enabled = /_test(\?|$)/.test(url);

type Cur = { id: string; email: string; firstName: string; lastName: string; systemRole: "USER" | "ADMIN"; isActive: boolean; mustChangePassword: boolean; githubUsername: null; avatarFileId: null };
let current: Cur | null = null;

vi.mock("@/modules/auth/session", () => ({
  getCurrentUser: async () => current,
  requireUser: async () => {
    if (!current) throw Object.assign(new Error("Giriş gerekli"), { code: "UNAUTHENTICATED" });
    return current;
  },
}));
// Her koşu kendi IP'sinden gelir; aksi hâlde art arda koşular saatlik oy sınırını doldurur
vi.mock("@/lib/request", () => { const ip = `10.${Date.now() % 250}.${Math.floor(Math.random() * 250)}.1`; return { requestMeta: async () => ({ ip, userAgent: "vitest" }) }; });

describe.skipIf(!enabled)("jam akışı (entegrasyon)", () => {
  type Db = typeof import("@/lib/db")["db"];
  let db: Db;
  let teams: typeof import("@/modules/jam/teams");
  let control: typeof import("@/modules/jam/control");
  let games: typeof import("@/modules/jam/games");
  let ws: typeof import("@/modules/jam/workspace");
  let jury: typeof import("@/modules/jam/jury");
  let votes: typeof import("@/modules/jam/votes");
  let review: typeof import("@/modules/applications/review");
  const tag = `jm${Date.now().toString(36)}`;
  const ids: Record<string, string> = {};
  const people: { key: string; cat: "PROGRAMMER" | "DESIGNER"; score: number }[] = [
    { key: "p1", cat: "PROGRAMMER", score: 90 }, { key: "p2", cat: "PROGRAMMER", score: 80 },
    { key: "p3", cat: "PROGRAMMER", score: 70 }, { key: "p4", cat: "PROGRAMMER", score: 60 },
    { key: "d1", cat: "DESIGNER", score: 85 },
  ];
  const as = async (key: string) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: ids[key] } });
    current = { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, systemRole: u.systemRole, isActive: true, mustChangePassword: false, githubUsername: null, avatarFileId: null };
  };
  const mkUser = async (key: string, verified = true) =>
    (ids[key] = (await db.user.create({ data: { email: `${key}.${tag}@ogr.balikesir.edu.tr`, firstName: key.toUpperCase(), lastName: "Test", emailVerifiedAt: verified ? new Date() : null } })).id);
  let fac = "";
  let dep = "";
  const addApplicant = async (key: string, cat: "PROGRAMMER" | "DESIGNER", score: number, n: number) => {
    await mkUser(key);
    await db.application.create({
      data: {
        eventId: ids.event, email: `${key}.${tag}@ogr.balikesir.edu.tr`, firstName: key, lastName: "Test", studentNo: `${tag}${n}`.slice(-12), phone: "5550000000",
        facultyId: fac, departmentId: dep, classYear: 2, gpa: 3, category: cat, status: "ACCEPTED", finalScore: score, userId: ids[key],
      },
    });
    await db.eventRoleAssignment.create({ data: { eventId: ids.event, userId: ids[key], role: "PARTICIPANT" } });
  };

  beforeAll(async () => {
    ({ db } = await import("@/lib/db"));
    teams = await import("@/modules/jam/teams");
    control = await import("@/modules/jam/control");
    games = await import("@/modules/jam/games");
    ws = await import("@/modules/jam/workspace");
    jury = await import("@/modules/jam/jury");
    votes = await import("@/modules/jam/votes");
    review = await import("@/modules/applications/review");
    const settings = { teams: { teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1 }, voting: { enabled: true } };
    ids.event = (await db.event.create({ data: { slug: tag, name: "Entegrasyon Jam", year: 2099, description: "test", status: "PUBLISHED", settings } })).id;
    fac = (await db.faculty.create({ data: { name: `Fak ${tag}` } })).id;
    dep = (await db.department.create({ data: { facultyId: fac, name: "Bilgisayar" } })).id;
    for (const k of ["org", "j1", "j2", "voter", "voter2"]) await mkUser(k);
    await mkUser("unverified", false);
    await db.eventRoleAssignment.createMany({
      data: [
        { eventId: ids.event, userId: ids.org, role: "ORGANIZER" },
        { eventId: ids.event, userId: ids.j1, role: "JURY" },
        { eventId: ids.event, userId: ids.j2, role: "JURY" },
      ],
    });
    for (const [i, p] of people.entries()) await addApplicant(p.key, p.cat, p.score, i);
  });

  afterAll(async () => {
    if (!db) return;
    await db.event.deleteMany({ where: { id: ids.event } });
    await db.user.deleteMany({ where: { email: { endsWith: `.${tag}@ogr.balikesir.edu.tr` } } });
    await db.faculty.deleteMany({ where: { id: fac } });
    await db.$disconnect();
  });

  it("KT-10: yetersiz tasarımcıda takım üretilmez; eksik giderilince dengeli takımlar kurulur", async () => {
    await as("org");
    await expect(teams.previewTeams(ids.event)).rejects.toThrow(/tasarımcı.*1 eksik/);
    expect(await db.teamGeneration.count({ where: { eventId: ids.event } })).toBe(0);
    await addApplicant("d2", "DESIGNER", 75, 9);
    const gen = await teams.previewTeams(ids.event);
    expect(await db.team.count({ where: { eventId: ids.event } })).toBe(0); // ön izleme takım oluşturmaz
    expect(await teams.applyTeams(ids.event, gen.id)).toBe(2);
    const made = await db.team.findMany({ where: { eventId: ids.event }, include: { members: true } });
    for (const t of made) {
      expect(t.members.filter((m) => m.category === "PROGRAMMER")).toHaveLength(2);
      expect(t.members.filter((m) => m.category === "DESIGNER")).toHaveLength(1);
    }
    // Aynı ön izleme ikinci kez uygulanamaz
    await expect(teams.applyTeams(ids.event, gen.id)).rejects.toThrow();
    ids.teamA = (await db.teamMember.findFirstOrThrow({ where: { eventId: ids.event, userId: ids.p1 } })).teamId;
    ids.teamB = made.find((t) => t.id !== ids.teamA)!.id;
  });

  it("KT-11: tema açıklama anından önce katılımcıya hiçbir biçimde gitmez", async () => {
    await as("org");
    await control.saveTheme(ids.event, { title: "GİZLİ-TEMA-ÇİÇEK", description: "açıklama", revealAt: new Date(Date.now() + 3600e3) });
    await as("p1");
    const v = await control.readTheme(ids.event);
    expect(v.state).toBe("HIDDEN");
    expect(JSON.stringify(v)).not.toContain("ÇİÇEK");
    const w = await ws.getWorkspace(ids.teamA);
    expect(JSON.stringify(w)).not.toContain("ÇİÇEK");
    const logs = await db.auditLog.findMany({ where: { eventId: ids.event, action: "jam.theme" } });
    expect(JSON.stringify(logs)).not.toContain("ÇİÇEK");
    await as("org");
    expect((await control.readTheme(ids.event)).state).toBe("REVEALED");
    await control.saveTheme(ids.event, { title: "GİZLİ-TEMA-ÇİÇEK", revealAt: new Date(Date.now() - 1000) });
    await as("p1");
    expect(await control.readTheme(ids.event)).toMatchObject({ state: "REVEALED", title: "GİZLİ-TEMA-ÇİÇEK" });
  });

  it("KT-13: teslim yalnızca jam penceresinde; süre bitince üye yazamaz, organizatör yazabilir", async () => {
    await as("org");
    await control.setJamWindow(ids.event, { jamStart: new Date(Date.now() - 3600e3), jamEnd: new Date(Date.now() + 3600e3) });
    for (const [key, team, title] of [["p1", ids.teamA, "Gölge Postacısı"], [null, ids.teamB, "Zaman Bahçesi"]] as const) {
      const member = key ?? (await db.teamMember.findFirstOrThrow({ where: { teamId: team } })).userId;
      current = null;
      if (key) await as(key);
      else { ids.memberB = member; const u = await db.user.findUniqueOrThrow({ where: { id: member } }); ids.bKey = u.email.split(".")[0]; await as(ids.bKey); }
      await games.saveGame(team, { title, description: "Kısa ama yeterince uzun bir oyun açıklaması.", downloadUrl: "https://example.org/build.zip" });
      const sub = await games.submitVersion(team, { html5: false });
      expect(sub.version).toBe(1);
      await games.finalizeSubmission(team, sub.id);
    }
    await as("p1");
    const v2 = await games.submitVersion(ids.teamA, { notes: "ikinci", html5: false });
    expect(v2.version).toBe(2);
    // Süre biter
    await as("org");
    await control.setJamWindow(ids.event, { jamStart: new Date(Date.now() - 7200e3), jamEnd: new Date(Date.now() - 1000) });
    await as("p1");
    await expect(games.submitVersion(ids.teamA, { html5: false })).rejects.toThrow(/süresi doldu/i);
    await expect(games.saveGame(ids.teamA, { title: "Değişti", description: "Kısa ama yeterince uzun bir oyun açıklaması." })).rejects.toThrow(/süresi doldu/i);
    await expect(games.finalizeSubmission(ids.teamA, v2.id)).rejects.toThrow();
    expect(await db.gameSubmission.count({ where: { game: { teamId: ids.teamA } } })).toBe(2);
    await as("org");
    await games.saveGame(ids.teamA, { title: "Gölge Postacısı", description: "Organizatör düzeltmesi: açıklama güncellendi.", downloadUrl: "https://example.org/build.zip" });
    expect(await db.auditLog.count({ where: { eventId: ids.event, action: "game.save", actorId: ids.org } })).toBe(1);
  });

  it("KT-15: jüri kriter ağırlıkları toplamı 1 değilse reddedilir", async () => {
    await as("org");
    await expect(review.saveCriteria(ids.event, "JURY", [
      { name: "Eğlence", weight: 0.5, minScore: 1, maxScore: 10, order: 0 },
      { name: "Görsel", weight: 0.4, minScore: 1, maxScore: 10, order: 1 },
    ] as never)).rejects.toThrow();
    await review.saveCriteria(ids.event, "JURY", [
      { name: "Eğlence", weight: 0.6, minScore: 1, maxScore: 10, order: 0 },
      { name: "Görsel", weight: 0.4, minScore: 1, maxScore: 10, order: 1 },
    ] as never);
    expect(await db.criterion.count({ where: { eventId: ids.event, scope: "JURY", isActive: true } })).toBe(2);
  });

  it("KT-14: jüri yalnızca kendi değerlendirmesini yazar; onaylı değerlendirme kilitlidir", async () => {
    const crit = await db.criterion.findMany({ where: { eventId: ids.event, scope: "JURY", isActive: true }, orderBy: { order: "asc" } });
    const gameA = await db.game.findUniqueOrThrow({ where: { teamId: ids.teamA } });
    const gameB = await db.game.findUniqueOrThrow({ where: { teamId: ids.teamB } });
    ids.gameA = gameA.id; ids.gameB = gameB.id;
    const fb = "Mekanik çok yaratıcı, ses tasarımı biraz eksik kalmış.";
    await as("p1");
    await expect(jury.saveEvaluation(ids.event, gameA.id, { scores: {}, submit: false })).rejects.toThrow(); // jüri değil
    await as("j1");
    const r1 = await jury.saveEvaluation(ids.event, gameA.id, { scores: { [crit[0].id]: 10, [crit[1].id]: 5 }, feedback: fb, submit: true });
    expect(r1.total).toBeCloseTo(60 + 0.4 * (4 / 9) * 100, 2);
    await expect(jury.saveEvaluation(ids.event, gameA.id, { scores: { [crit[0].id]: 1, [crit[1].id]: 1 }, feedback: fb, submit: true })).rejects.toThrow(/kilitlendi/);
    // Aralık dışı ve eksik puan reddedilir
    await expect(jury.saveEvaluation(ids.event, gameB.id, { scores: { [crit[0].id]: 11 }, submit: false })).rejects.toThrow(/arasında/);
    await expect(jury.saveEvaluation(ids.event, gameB.id, { scores: { [crit[0].id]: 7 }, feedback: fb, submit: true })).rejects.toThrow(/puan verin/);
    await jury.saveEvaluation(ids.event, gameB.id, { scores: { [crit[0].id]: 6, [crit[1].id]: 6 }, feedback: fb, submit: true });
    // İkinci jüri aynı oyunu değerlendirir: kendi kaydı oluşur, j1'inki değişmez
    await as("j2");
    await jury.saveEvaluation(ids.event, gameA.id, { scores: { [crit[0].id]: 2, [crit[1].id]: 2 }, feedback: fb, submit: false });
    const evs = await db.juryEvaluation.findMany({ where: { gameId: gameA.id }, include: { scores: true } });
    expect(evs).toHaveLength(2);
    const j1 = evs.find((e) => e.juryId === ids.j1)!;
    expect(j1.status).toBe("SUBMITTED");
    expect(j1.scores.find((s) => s.criterionId === crit[0].id)!.score).toBe(10);
    // Taslak varken sonuç yayımlanamaz
    await as("org");
    await db.awardCategory.create({ data: { eventId: ids.event, name: "Genel", source: "JURY", places: 2 } });
    await db.awardCategory.create({ data: { eventId: ids.event, name: "Halkın Favorisi", source: "PUBLIC_VOTE", places: 1 } });
    await expect(jury.publishResults(ids.event, { manual: {}, resultsAt: new Date(Date.now() + 3600e3) })).rejects.toThrow(/taslak/);
    await as("j2");
    await jury.saveEvaluation(ids.event, gameA.id, { scores: { [crit[0].id]: 9, [crit[1].id]: 9 }, feedback: fb, submit: true });
    await jury.saveEvaluation(ids.event, gameB.id, { scores: { [crit[0].id]: 5, [crit[1].id]: 5 }, feedback: fb, submit: true });
  });

  it("KT-24: aynı kullanıcının eşzamanlı oyları tek oy olarak kalır; kural dışı oylar reddedilir", async () => {
    await as("org");
    await games.setPublished(ids.event, ids.gameA, true);
    await games.setPublished(ids.event, ids.gameB, true);
    await as("voter");
    const results = await Promise.allSettled([votes.castVote(ids.gameA), votes.castVote(ids.gameB), votes.castVote(ids.gameA), votes.castVote(ids.gameB)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.publicVote.count({ where: { eventId: ids.event, userId: ids.voter } })).toBe(1);
    await as("p1");
    await expect(votes.castVote(ids.gameA)).rejects.toThrow(/Kendi takımınızın/);
    await as("unverified");
    await expect(votes.castVote(ids.gameA)).rejects.toThrow(/doğrulayın/);
    await as("voter2");
    await votes.castVote(ids.gameB);
    await as("p1");
    await votes.castVote(ids.gameB);
    expect(await db.publicVote.count({ where: { eventId: ids.event } })).toBe(3);
  });

  it("sonuçlar planlanan zamana kadar gizlidir; yayından sonra değerlendirmeler değişmez", async () => {
    await as("org");
    const r = await jury.publishResults(ids.event, { manual: {}, resultsAt: new Date(Date.now() + 3600e3) });
    expect(r.visibleNow).toBe(false);
    const awards = await db.award.findMany({ where: { category: { eventId: ids.event } }, include: { category: true }, orderBy: { place: "asc" } });
    const genel = awards.filter((a) => a.category.name === "Genel");
    expect(genel.map((a) => a.gameId)).toEqual([ids.gameA, ids.gameB]);
    const fav = awards.find((a) => a.category.name === "Halkın Favorisi");
    expect(fav?.gameId).toBe(ids.gameB);
    current = null;
    const slug = (await db.game.findUniqueOrThrow({ where: { id: ids.gameA } })).slug;
    expect((await games.publicGame(slug)).game.awards).toHaveLength(0);
    expect((await games.publicGames({ event: tag })).items.every((g) => g.awards.length === 0)).toBe(true);
    await as("j1");
    const crit = await db.criterion.findMany({ where: { eventId: ids.event, scope: "JURY", isActive: true } });
    await expect(jury.saveEvaluation(ids.event, ids.gameA, { scores: Object.fromEntries(crit.map((c) => [c.id, 1])), submit: false })).rejects.toThrow(/yayımlandı/);
    await db.event.update({ where: { id: ids.event }, data: { resultsAt: new Date(Date.now() - 1000) } });
    current = null;
    expect((await games.publicGame(slug)).game.awards.length).toBeGreaterThan(0);
  });

  it("KT-12: takımdan ayrılan üye çalışma alanına erişemez, görevleri boşa düşer", async () => {
    await as("p1");
    const task = await ws.createTask(ids.teamA, { title: "Menü", assigneeId: ids.p1 });
    await as("org");
    await teams.moveMember(ids.event, { userId: ids.p1, reason: "Sağlık nedeniyle ayrıldı" });
    await as("p1");
    await expect(ws.getWorkspace(ids.teamA)).rejects.toThrow();
    expect((await db.teamTask.findUniqueOrThrow({ where: { id: task.id } })).assigneeId).toBeNull();
    expect(await db.teamChange.count({ where: { teamId: ids.teamA, userId: ids.p1, action: "removed" } })).toBe(1);
    // Rolü kaldırılan katılımcı da (takımda olsa bile) erişemez
    const other = await db.teamMember.findFirstOrThrow({ where: { teamId: ids.teamA } });
    await db.eventRoleAssignment.updateMany({ where: { eventId: ids.event, userId: other.userId, role: "PARTICIPANT" }, data: { revokedAt: new Date() } });
    const u = await db.user.findUniqueOrThrow({ where: { id: other.userId } });
    current = { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, systemRole: "USER", isActive: true, mustChangePassword: false, githubUsername: null, avatarFileId: null };
    await expect(ws.getWorkspace(ids.teamA)).rejects.toThrow();
  });
});
