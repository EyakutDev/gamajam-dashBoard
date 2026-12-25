import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, notFound, rule } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { requireEventRole, requireOrganizer } from "@/modules/authz/policy";
import { readSettings } from "@/modules/events/settings";
import { revokeStaleAwards } from "@/modules/certificates/awards";
import { notify } from "@/modules/notify/notifications";
import { html5Url } from "./games";
import { assertTeamMember } from "./teams";
import { rankGames, weightedTotal, type CriterionLike, type Ranked } from "./logic";

/**
 * Jüri değerlendirmesi ve ödüller (PDF madde 13).
 * - Her jüri yalnızca KENDİ değerlendirmesini yazar: değerlendirme kimliği istemciden alınmaz, (oyun, oturumdaki jüri)
 *   çiftinden bulunur. Başka jürinin puanı değiştirilemez (kabul testi 14).
 * - Onaylanan (SUBMITTED) değerlendirme kilitlidir; yalnızca organizatör gerekçeyle yeniden açabilir.
 * - Kriter ağırlıkları kaydedilirken toplam 1 olmalı (kabul testi 15, review.saveCriteria).
 * - Ödüller yayımlandıktan sonra değerlendirmeler değişmez; görünürlük Event.resultsAt ile planlanır.
 */

const toCrit = (c: { id: string; weight: Prisma.Decimal; minScore: number; maxScore: number; order: number }): CriterionLike => ({
  id: c.id, weight: Number(c.weight), minScore: c.minScore, maxScore: c.maxScore, order: c.order,
});

async function juryCriteria(eventId: string) {
  return db.criterion.findMany({ where: { eventId, scope: "JURY", isActive: true }, orderBy: { order: "asc" } });
}

async function resultsLocked(eventId: string) {
  return (await db.award.count({ where: { category: { eventId } } })) > 0;
}

/** Jürinin değerlendireceği oyunlar: kesinleştirilmiş teslimi olanlar. Jüri kendi takımının oyununu görmez. */
export async function jurorGames(eventId: string) {
  const me = await requireEventRole(eventId, ["JURY"]);
  const games = await db.game.findMany({
    where: { eventId, finalSubmissionId: { not: null }, team: { members: { none: { userId: me.id } } } },
    orderBy: { title: "asc" },
    select: {
      id: true, title: true, slug: true, genre: true, finalizedAt: true,
      team: { select: { name: true } },
      finalSubmission: { select: { isHtml5: true } },
      evaluations: { where: { juryId: me.id }, select: { status: true, total: true, updatedAt: true } },
    },
  });
  const rows = games.map((g) => ({ ...g, mine: g.evaluations[0] ?? null }));
  return { rows, done: rows.filter((r) => r.mine?.status === "SUBMITTED").length, total: rows.length };
}

async function loadGameForJury(eventId: string, gameId: string, userId: string) {
  const game = await db.game.findFirst({
    where: { id: gameId, eventId },
    include: {
      team: { select: { name: true, members: { select: { userId: true } } } },
      finalSubmission: { select: { id: true, version: true, isHtml5: true, html5Prefix: true, buildFileId: true, createdAt: true, notes: true } },
    },
  });
  if (!game) throw notFound("Oyun bulunamadı.");
  if (game.team.members.some((m) => m.userId === userId)) throw forbidden("Kendi takımınızın oyununu değerlendiremezsiniz.");
  if (!game.finalSubmission) throw rule("Bu oyunun kesinleşmiş teslimi yok; henüz değerlendirilemez.");
  return game;
}

export async function evaluationForm(eventId: string, gameId: string) {
  const me = await requireEventRole(eventId, ["JURY"]);
  const game = await loadGameForJury(eventId, gameId, me.id);
  const [criteria, mine, locked] = await Promise.all([
    juryCriteria(eventId),
    db.juryEvaluation.findUnique({ where: { gameId_juryId: { gameId, juryId: me.id } }, include: { scores: true } }),
    resultsLocked(eventId),
  ]);
  const fs = game.finalSubmission!;
  return {
    game, criteria, locked,
    evaluation: mine,
    scores: Object.fromEntries((mine?.scores ?? []).map((s) => [s.criterionId, s.score])),
    playUrl: fs.isHtml5 && fs.html5Prefix ? html5Url(fs.html5Prefix) : null,
  };
}

export const evaluationSchema = z.object({
  scores: z.record(z.string(), z.coerce.number().int("Puan tam sayı olmalı.")),
  feedback: z.string().trim().max(4000).optional(),
  submit: z.boolean().default(false),
});

/** Taslak kaydet veya onayla. Onaylı değerlendirme değiştirilemez; yarış durumunda koşullu güncelleme kazanır. */
export async function saveEvaluation(eventId: string, gameId: string, input: z.infer<typeof evaluationSchema>) {
  const me = await requireEventRole(eventId, ["JURY"]);
  await loadGameForJury(eventId, gameId, me.id);
  if (await resultsLocked(eventId)) throw rule("Sonuçlar yayımlandı; değerlendirmeler artık değiştirilemez.");
  const criteria = await juryCriteria(eventId);
  if (!criteria.length) throw rule("Organizatör henüz jüri kriterlerini tanımlamadı.");

  const scores: Record<string, number> = {};
  for (const [k, v] of Object.entries(input.scores)) {
    const c = criteria.find((x) => x.id === k);
    if (!c) throw rule("Geçersiz kriter.");
    if (v < c.minScore || v > c.maxScore) throw rule(`“${c.name}” puanı ${c.minScore}–${c.maxScore} arasında olmalı.`);
    scores[k] = v;
  }
  let total: number | null = null;
  if (input.submit) {
    const missing = criteria.find((c) => scores[c.id] === undefined);
    if (missing) throw rule(`“${missing.name}” için puan verin.`);
    if (!input.feedback || input.feedback.length < 20) throw rule("Onaylamadan önce takıma en az 20 karakterlik yazılı geri bildirim bırakın.");
    total = weightedTotal(criteria.map(toCrit), scores);
  } else if (criteria.every((c) => scores[c.id] !== undefined)) {
    total = weightedTotal(criteria.map(toCrit), scores);
  }

  const evaluation = await db.$transaction(async (tx) => {
    const data = {
      feedback: input.feedback ?? null,
      total: total === null ? null : new Prisma.Decimal(total),
      status: input.submit ? ("SUBMITTED" as const) : ("DRAFT" as const),
      submittedAt: input.submit ? new Date() : null,
    };
    let ev = await tx.juryEvaluation.findUnique({ where: { gameId_juryId: { gameId, juryId: me.id } } });
    if (!ev) {
      try {
        ev = await tx.juryEvaluation.create({ data: { gameId, juryId: me.id, ...data } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw rule("Değerlendirme aynı anda başka bir sekmeden kaydedildi; sayfayı yenileyin.");
        throw e;
      }
    } else {
      // Yalnızca taslak güncellenir: iki sekmeden eşzamanlı onayda ikincisi reddedilir
      const r = await tx.juryEvaluation.updateMany({ where: { id: ev.id, juryId: me.id, status: "DRAFT" }, data });
      if (r.count === 0) throw rule("Bu değerlendirme onaylandı ve kilitlendi. Değişiklik için organizatörden yeniden açmasını isteyin.");
    }
    await tx.juryScore.deleteMany({ where: { evaluationId: ev.id } });
    if (Object.keys(scores).length)
      await tx.juryScore.createMany({ data: Object.entries(scores).map(([criterionId, score]) => ({ evaluationId: ev!.id, criterionId, score })) });
    return ev;
  });
  await audit({
    actorId: me.id, eventId, action: input.submit ? "jury.submit" : "jury.draft", entityType: "JuryEvaluation", entityId: evaluation.id,
    after: { gameId, total },
  });
  return { total };
}

// ───────────────────────── Organizatör ─────────────────────────

/** Jüri × oyun ilerleme matrisi; eksik değerlendirme takibi. */
export async function juryProgress(eventId: string) {
  await requireOrganizer(eventId);
  const [jurors, games, evals, criteria, locked] = await Promise.all([
    db.eventRoleAssignment.findMany({
      where: { eventId, role: "JURY", revokedAt: null },
      select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.game.findMany({
      where: { eventId, finalSubmissionId: { not: null } },
      select: { id: true, title: true, slug: true, team: { select: { name: true, members: { select: { userId: true } } } } },
      orderBy: { title: "asc" },
    }),
    db.juryEvaluation.findMany({
      where: { game: { eventId } },
      select: { id: true, gameId: true, juryId: true, status: true, total: true, submittedAt: true, feedback: true },
    }),
    juryCriteria(eventId),
    resultsLocked(eventId),
  ]);
  const key = (g: string, j: string) => `${g}:${j}`;
  const map = new Map(evals.map((e) => [key(e.gameId, e.juryId), e]));
  const cells = games.map((g) => ({
    game: g,
    cells: jurors.map(({ user }) => {
      const conflict = g.team.members.some((m) => m.userId === user.id);
      return { juryId: user.id, conflict, evaluation: conflict ? null : (map.get(key(g.id, user.id)) ?? null) };
    }),
  }));
  const missing = jurors.map(({ user }) => ({
    user,
    missing: cells.filter((r) => r.cells.some((c) => c.juryId === user.id && !c.conflict && c.evaluation?.status !== "SUBMITTED")).length,
  }));
  const weightSum = criteria.reduce((a, c) => a + Number(c.weight), 0);
  return { jurors: jurors.map((j) => j.user), rows: cells, missing, criteria, weightOk: Math.abs(weightSum - 1) < 1e-6, locked };
}

export async function reopenEvaluation(eventId: string, evaluationId: string, reason: string) {
  const me = await requireOrganizer(eventId);
  if (reason.trim().length < 5) throw rule("Yeniden açma gerekçesi en az 5 karakter olmalı.");
  if (await resultsLocked(eventId)) throw rule("Sonuçlar yayımlandı; önce sonuçları geri çekin.");
  const ev = await db.juryEvaluation.findFirst({ where: { id: evaluationId, game: { eventId } }, include: { game: { select: { title: true } } } });
  if (!ev) throw notFound();
  const r = await db.juryEvaluation.updateMany({ where: { id: ev.id, status: "SUBMITTED" }, data: { status: "DRAFT", submittedAt: null } });
  if (!r.count) throw rule("Değerlendirme zaten taslak durumunda.");
  await notify([ev.juryId], {
    type: "jury.reopened", title: "Değerlendirmeniz yeniden açıldı",
    body: `“${ev.game.title}” değerlendirmeniz düzenlemeye açıldı. Gerekçe: ${reason.trim()}`,
    link: `/panel/e/${eventId}/juri-paneli/${ev.gameId}`,
  });
  await audit({ actorId: me.id, eventId, action: "jury.reopen", entityType: "JuryEvaluation", entityId: ev.id, before: { status: "SUBMITTED", total: Number(ev.total) }, after: { status: "DRAFT", reason: reason.trim() } });
}

/** Eksik değerlendirmesi olan jüri üyelerine hatırlatma (günde bir kez tekilleştirilir). */
export async function remindJurors(eventId: string) {
  const me = await requireOrganizer(eventId);
  const p = await juryProgress(eventId);
  const targets = p.missing.filter((m) => m.missing > 0);
  const day = new Date().toISOString().slice(0, 10);
  for (const t of targets)
    await notify([t.user.id], {
      type: "jury.reminder", title: "Eksik jüri değerlendirmesi",
      body: `${t.missing} oyunun değerlendirmesi henüz onaylanmadı.`,
      link: `/panel/e/${eventId}/juri-paneli`, dedupeKey: `jury.reminder:${eventId}:${t.user.id}:${day}`,
    });
  await audit({ actorId: me.id, eventId, action: "jury.remind", entityType: "Event", entityId: eventId, after: { count: targets.length } });
  return targets.length;
}

// Ödül kategorileri

export const categorySchema = z
  .object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional(),
    source: z.enum(["JURY", "PUBLIC_VOTE", "MANUAL"]),
    criterionId: z.string().optional(),
    places: z.coerce.number().int().min(1, "En az 1 derece.").max(10),
    order: z.coerce.number().int().min(0).max(100).default(0),
  })
  .refine((v) => v.source === "JURY" || !v.criterionId, { path: ["criterionId"], message: "Kriter yalnızca jüri kategorilerinde seçilebilir." });

export async function saveCategory(eventId: string, input: z.infer<typeof categorySchema>) {
  const me = await requireOrganizer(eventId);
  if (await resultsLocked(eventId)) throw rule("Sonuçlar yayımlandı; kategoriler değiştirilemez.");
  if (input.criterionId && !(await db.criterion.findFirst({ where: { id: input.criterionId, eventId, scope: "JURY", isActive: true } })))
    throw rule("Geçersiz kriter.");
  const data = { name: input.name, description: input.description ?? null, source: input.source, criterionId: input.criterionId ?? null, places: input.places, order: input.order };
  if (input.id && !(await db.awardCategory.findFirst({ where: { id: input.id, eventId } }))) throw notFound();
  const saved = input.id
    ? await db.awardCategory.update({ where: { id: input.id }, data })
    : await db.awardCategory.create({ data: { ...data, eventId } });
  await audit({ actorId: me.id, eventId, action: input.id ? "award.category.update" : "award.category.create", entityType: "AwardCategory", entityId: saved.id, after: data });
}

export async function deleteCategory(eventId: string, id: string) {
  const me = await requireOrganizer(eventId);
  if (await resultsLocked(eventId)) throw rule("Sonuçlar yayımlandı; kategoriler silinemez.");
  const r = await db.awardCategory.deleteMany({ where: { id, eventId } });
  if (!r.count) throw notFound();
  await audit({ actorId: me.id, eventId, action: "award.category.delete", entityType: "AwardCategory", entityId: id });
}

export async function listCategories(eventId: string) {
  await requireOrganizer(eventId);
  return db.awardCategory.findMany({ where: { eventId }, orderBy: [{ order: "asc" }, { name: "asc" }], include: { criterion: { select: { name: true } } } });
}

// Sonuç hesaplama

type CategoryResult = {
  category: { id: string; name: string; source: "JURY" | "PUBLIC_VOTE" | "MANUAL"; places: number; criterionName: string | null };
  ranked: (Ranked & { title: string; team: string; evaluations: number })[];
  /** Ödül sırası içinde eşitlik bozulamadıysa yayın engellenir */
  unresolvedTie: boolean;
};

/** Onaylı değerlendirmelerden ve oylardan sıralamayı hesaplar (yan etkisiz önizleme). */
export async function computeResults(eventId: string) {
  await requireOrganizer(eventId);
  const [event, categories, games, criteria, evals, votes] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true, resultsAt: true } }),
    db.awardCategory.findMany({ where: { eventId }, orderBy: [{ order: "asc" }, { name: "asc" }], include: { criterion: { select: { id: true, name: true, minScore: true, maxScore: true } } } }),
    db.game.findMany({ where: { eventId, finalSubmissionId: { not: null } }, select: { id: true, title: true, finalizedAt: true, team: { select: { name: true } } } }),
    juryCriteria(eventId),
    db.juryEvaluation.findMany({ where: { game: { eventId }, status: "SUBMITTED" }, select: { gameId: true, total: true, scores: { select: { criterionId: true, score: true } } } }),
    db.publicVote.groupBy({ by: ["gameId"], where: { eventId }, _count: { _all: true } }),
  ]);
  const tieBreak = readSettings(event.settings).jury.tieBreak;
  const voteMap = new Map(votes.map((v) => [v.gameId, v._count._all]));
  const first = criteria[0];
  const norm = (score: number, c: { minScore: number; maxScore: number }) => ((score - c.minScore) / (c.maxScore - c.minScore)) * 100;
  const byGame = new Map(games.map((g) => [g.id, g]));
  const evalsFor = (gid: string) => evals.filter((e) => e.gameId === gid);

  const out: CategoryResult[] = categories.map((cat) => {
    let ranked: Ranked[] = [];
    if (cat.source === "JURY") {
      ranked = rankGames(
        games.map((g) => {
          const es = evalsFor(g.id);
          const totals = cat.criterion
            ? es.flatMap((e) => e.scores.filter((s) => s.criterionId === cat.criterion!.id).map((s) => Math.round(norm(s.score, cat.criterion!) * 1000) / 1000))
            : es.map((e) => Number(e.total));
          const firstScores = first ? es.flatMap((e) => e.scores.filter((s) => s.criterionId === first.id).map((s) => s.score)) : [];
          return {
            gameId: g.id, totals,
            firstCriterionAvg: firstScores.length ? firstScores.reduce((a, b) => a + b, 0) / firstScores.length : 0,
            votes: voteMap.get(g.id) ?? 0, finalizedAt: g.finalizedAt?.getTime() ?? null,
          };
        }),
        tieBreak,
      );
    } else if (cat.source === "PUBLIC_VOTE") {
      ranked = rankGames(
        games.filter((g) => (voteMap.get(g.id) ?? 0) > 0).map((g) => ({ gameId: g.id, totals: [voteMap.get(g.id)!], firstCriterionAvg: 0, votes: voteMap.get(g.id)!, finalizedAt: g.finalizedAt?.getTime() ?? null })),
        "EARLIEST_FINAL",
      );
    }
    const rows = ranked.map((r) => ({ ...r, title: byGame.get(r.gameId)!.title, team: byGame.get(r.gameId)!.team.name, evaluations: evalsFor(r.gameId).length }));
    return {
      category: { id: cat.id, name: cat.name, source: cat.source, places: cat.places, criterionName: cat.criterion?.name ?? null },
      ranked: rows,
      unresolvedTie: rows.some((r) => r.tie && r.place <= cat.places),
    };
  });
  const pendingEvals = await db.juryEvaluation.count({ where: { game: { eventId }, status: "DRAFT" } });
  const published = await db.award.findMany({ where: { category: { eventId } }, include: { category: { select: { name: true } }, game: { select: { title: true } } }, orderBy: [{ categoryId: "asc" }, { place: "asc" }] });
  return { categories: out, tieBreak, pendingEvals, resultsAt: event.resultsAt, published };
}

export const publishSchema = z.object({
  /** MANUAL kategoriler: kategori kimliği → sıralı oyun kimlikleri */
  manual: z.record(z.string(), z.array(z.string()).max(10)).default({}),
  resultsAt: z.date().optional(),
});

/**
 * Ödülleri kaydeder. Görünürlük Event.resultsAt'e bağlıdır; bu andan önce ödüller hiçbir genel sayfada
 * gösterilmez (planlanmış açıklama). Bozulamayan eşitlik varsa yayın reddedilir.
 */
export async function publishResults(eventId: string, input: z.infer<typeof publishSchema>) {
  const me = await requireOrganizer(eventId);
  const r = await computeResults(eventId);
  if (r.pendingEvals) throw rule(`${r.pendingEvals} taslak jüri değerlendirmesi var; önce tamamlanmalı veya silinmeli.`);
  const tied = r.categories.find((c) => c.unresolvedTie);
  if (tied) throw rule(`“${tied.category.name}” kategorisinde eşitlik bozulamadı. Eşitlik kuralını ayarlardan değiştirin veya kategoriyi “elle” belirleyin.`);
  const resultsAt = input.resultsAt ?? (await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { resultsAt: true } })).resultsAt;
  if (!resultsAt) throw rule("Sonuçların açıklanacağı zamanı belirleyin.");

  const gameIds = new Set((await db.game.findMany({ where: { eventId, finalSubmissionId: { not: null } }, select: { id: true } })).map((g) => g.id));
  const rows: { categoryId: string; gameId: string; place: number; score: Prisma.Decimal | null }[] = [];
  for (const c of r.categories) {
    if (c.category.source === "MANUAL") {
      const picks = input.manual[c.category.id] ?? [];
      if (new Set(picks).size !== picks.length) throw rule(`“${c.category.name}”: aynı oyun iki kez seçilemez.`);
      if (picks.length > c.category.places) throw rule(`“${c.category.name}” en fazla ${c.category.places} derece verir.`);
      picks.forEach((gid, i) => {
        if (!gameIds.has(gid)) throw rule("Geçersiz oyun seçimi.");
        rows.push({ categoryId: c.category.id, gameId: gid, place: i + 1, score: null });
      });
    } else {
      for (const x of c.ranked.filter((x) => x.place <= c.category.places))
        rows.push({ categoryId: c.category.id, gameId: x.gameId, place: x.place, score: new Prisma.Decimal(x.score) });
    }
  }
  if (!rows.length) throw rule("Verilecek ödül yok: onaylı değerlendirme, oy veya elle seçim bulunamadı.");

  await db.$transaction(async (tx) => {
    await tx.award.deleteMany({ where: { category: { eventId } } });
    await tx.award.createMany({ data: rows });
    await tx.event.update({ where: { id: eventId }, data: { resultsAt } });
    await revokeStaleAwards(eventId, tx);
  });
  await audit({ actorId: me.id, eventId, action: "results.publish", entityType: "Event", entityId: eventId, after: { awards: rows.length, resultsAt } });
  return { count: rows.length, resultsAt, visibleNow: resultsAt <= new Date(), when: formatDate(resultsAt, true) };
}

/** Yayımlanmış ödülleri geri çeker (ör. itiraz sonrası düzeltme); değerlendirmeler yeniden açılabilir hale gelir. */
export async function withdrawResults(eventId: string, reason: string) {
  const me = await requireOrganizer(eventId);
  if (reason.trim().length < 5) throw rule("Gerekçe en az 5 karakter olmalı.");
  const n = await db.$transaction(async (tx) => {
    const r = await tx.award.deleteMany({ where: { category: { eventId } } });
    await revokeStaleAwards(eventId, tx); // geri çekilen ödülün belgesi de geçerli kalmaz
    return r;
  });
  await audit({ actorId: me.id, eventId, action: "results.withdraw", entityType: "Event", entityId: eventId, after: { removed: n.count, reason: reason.trim() } });
}

/** Cron: sonuç açıklama anı geldiğinde katılımcılara bildirim (tekilleştirilmiş). */
export async function announceResults() {
  const now = new Date();
  const events = await db.event.findMany({
    where: { resultsAt: { lte: now, gte: new Date(now.getTime() - 3 * 864e5) }, awardCategories: { some: { awards: { some: {} } } } },
    select: { id: true, name: true, slug: true, roles: { where: { revokedAt: null, role: { in: ["PARTICIPANT", "JURY", "ORGANIZER"] } }, select: { userId: true } } },
  });
  for (const e of events)
    await notify([...new Set(e.roles.map((r) => r.userId))], {
      type: "results", title: "Sonuçlar açıklandı", body: `${e.name} ödülleri yayında.`, link: `/oyunlar?etkinlik=${e.slug}`,
      dedupeKey: `results:${e.id}`,
    });
  return { events: events.length };
}

/** Takımın aldığı jüri geri bildirimleri: yalnızca sonuçlar açıklandıktan sonra ve jüri adı gizli. */
export async function teamFeedback(teamId: string) {
  const { team } = await assertTeamMember(teamId);
  const ev = await db.event.findUniqueOrThrow({ where: { id: team.eventId }, select: { resultsAt: true } });
  if (!ev.resultsAt || ev.resultsAt > new Date()) return null;
  const game = await db.game.findUnique({ where: { teamId }, select: { evaluations: { where: { status: "SUBMITTED" }, select: { feedback: true, total: true } } } });
  return game?.evaluations.map((e) => ({ feedback: e.feedback, total: Number(e.total) })) ?? [];
}
