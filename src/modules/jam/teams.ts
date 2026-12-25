import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Category, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, notFound, rule } from "@/lib/errors";
import { requireOrganizer, requireTeamMember } from "@/modules/authz/policy";
import { readSettings } from "@/modules/events/settings";
import { notify } from "@/modules/notify/notifications";
import { compositionIssues, planTeams, rng, slugify, TEAM_NAMES, type Person } from "./logic";

type Tx = Prisma.TransactionClient;
export const CATEGORY_LABEL: Record<Category, string> = { PROGRAMMER: "Programcı", DESIGNER: "Tasarımcı" };

/** Takıma girebilecek kişiler: aktif katılımcı rolü + kabul edilmiş başvurudan gelen kategori ve puan. */
async function eligible(eventId: string) {
  const roles = await db.eventRoleAssignment.findMany({
    where: { eventId, role: "PARTICIPANT", revokedAt: null },
    select: { user: { select: { id: true, firstName: true, lastName: true } } },
  });
  const apps = await db.application.findMany({
    where: { eventId, userId: { in: roles.map((r) => r.user.id) } },
    select: { userId: true, category: true, finalScore: true },
  });
  const app = new Map(apps.map((a) => [a.userId!, a]));
  const people: (Person & { name: string })[] = [];
  const noCategory: string[] = [];
  for (const r of roles) {
    const a = app.get(r.user.id);
    const name = `${r.user.firstName} ${r.user.lastName}`;
    if (!a) noCategory.push(name);
    else people.push({ id: r.user.id, category: a.category, score: a.finalScore ? Number(a.finalScore) : null, name });
  }
  return { people, noCategory };
}

async function teamRule(eventId: string) {
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { settings: true } });
  return readSettings(ev.settings).teams;
}

/** Takımlarda iş başlamışsa (görev, devlog, oyun) yeniden oluşturma kayıp yaratır; engellenir. */
async function teamsHaveWork(eventId: string) {
  const [tasks, logs, games] = await Promise.all([
    db.teamTask.count({ where: { team: { eventId } } }),
    db.devlogPost.count({ where: { team: { eventId } } }),
    db.game.count({ where: { eventId } }),
  ]);
  return tasks + logs + games > 0;
}

export type GenResult = { teams: { name: string; members: { id: string; name: string; category: Category; score: number | null }[] }[]; warnings: string[] };

/** Ön izleme: kaydedilir ama takımlar oluşturulmaz. Aynı tohum uygulanınca birebir aynı sonuç çıkar. */
export async function previewTeams(eventId: string) {
  const me = await requireOrganizer(eventId);
  const [{ people, noCategory }, r] = await Promise.all([eligible(eventId), teamRule(eventId)]);
  const seed = randomBytes(8).toString("hex");
  const plan = planTeams(people, r, seed);
  if (!plan.ok) throw rule(plan.error);
  const rand = rng(`${seed}:names`);
  const names = [...TEAM_NAMES].sort(() => rand() - 0.5);
  const byId = new Map(people.map((p) => [p.id, p]));
  const result: GenResult = {
    teams: plan.teams.map((t, i) => ({
      name: `Takım ${names[i % names.length]}${i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : ""}`,
      members: t.members.map((m) => ({ id: m.id, name: byId.get(m.id)!.name, category: m.category, score: m.score ?? null })),
    })),
    warnings: [...plan.warnings, ...(noCategory.length ? [`Başvurusu bulunamayan ${noCategory.length} katılımcı dağıtıma alınmadı: ${noCategory.join(", ")}`] : [])],
  };
  await db.teamGeneration.updateMany({ where: { eventId, status: "PREVIEW" }, data: { status: "DISCARDED" } });
  const gen = await db.teamGeneration.create({ data: { eventId, seed, config: r, result, createdById: me.id } });
  await audit({ actorId: me.id, eventId, action: "teams.preview", entityType: "TeamGeneration", entityId: gen.id, after: { seed, config: r } });
  return gen;
}

export async function discardPreview(eventId: string, generationId: string) {
  const me = await requireOrganizer(eventId);
  const r = await db.teamGeneration.updateMany({ where: { id: generationId, eventId, status: "PREVIEW" }, data: { status: "DISCARDED" } });
  if (r.count) await audit({ actorId: me.id, eventId, action: "teams.discard", entityType: "TeamGeneration", entityId: generationId });
}

/** Ön izlemeyi uygular. Katılımcı listesi ön izlemeden sonra değiştiyse yeni ön izleme ister. */
export async function applyTeams(eventId: string, generationId: string) {
  const me = await requireOrganizer(eventId);
  const gen = await db.teamGeneration.findFirst({ where: { id: generationId, eventId } });
  if (!gen || gen.status !== "PREVIEW") throw rule("Ön izleme bulunamadı ya da zaten uygulanmış.");
  const result = gen.result as unknown as GenResult;
  const { people } = await eligible(eventId);
  const planned = new Set(result.teams.flatMap((t) => t.members.map((m) => m.id)));
  if (planned.size !== people.length || people.some((p) => !planned.has(p.id))) throw rule("Ön izlemeden sonra katılımcı listesi değişti. Yeni bir ön izleme oluşturun.");
  const existing = await db.team.count({ where: { eventId } });
  if (existing && (await teamsHaveWork(eventId))) throw rule("Takımlarda çalışma başladı (görev, devlog ya da oyun var). Yeniden oluşturmak yerine tek tek değişiklik yapın.");

  const teams = await db.$transaction(async (tx) => {
    // Eşzamanlı iki uygulamayı engelle
    const claimed = await tx.teamGeneration.updateMany({ where: { id: gen.id, status: "PREVIEW" }, data: { status: "APPLIED", appliedAt: new Date() } });
    if (!claimed.count) throw rule("Ön izleme başka bir oturumda uygulandı.");
    await tx.teamGeneration.updateMany({ where: { eventId, status: "APPLIED", id: { not: gen.id } }, data: { status: "DISCARDED" } });
    await tx.team.deleteMany({ where: { eventId } });
    const created = [];
    for (const [i, t] of result.teams.entries()) {
      const team = await tx.team.create({ data: { eventId, name: t.name, slug: `${slugify(t.name)}-${i + 1}` } });
      await tx.teamMember.createMany({ data: t.members.map((m) => ({ eventId, teamId: team.id, userId: m.id, category: m.category })) });
      await tx.teamChange.createMany({ data: t.members.map((m) => ({ teamId: team.id, userId: m.id, action: "generated", reason: `Otomatik oluşturma (tohum ${gen.seed})`, actorId: me.id })) });
      created.push({ team, members: t.members });
    }
    return created;
  });
  await audit({ actorId: me.id, eventId, action: "teams.apply", entityType: "TeamGeneration", entityId: gen.id, after: { teams: teams.length, replaced: existing } });
  for (const { team, members } of teams)
    await notify(members.map((m) => m.id), { type: "team", title: `Takımın belli oldu: ${team.name}`, body: members.map((m) => m.name).join(", "), link: `/panel/e/${eventId}/takim`, dedupeKey: `team:${team.id}:created` });
  return teams.length;
}

/* ── Elle değişiklik ── */
export const moveSchema = z.object({
  userId: z.string().min(1),
  toTeamId: z.string().optional(),
  reason: z.string().trim().min(5, "Gerekçe en az 5 karakter.").max(300),
});

/** Üyeyi başka takıma taşır, takımsız bırakır ya da takımsız kişiyi takıma ekler. Kural ihlali uyarı olarak döner. */
export async function moveMember(eventId: string, input: z.infer<typeof moveSchema>) {
  const me = await requireOrganizer(eventId);
  const { userId, toTeamId, reason } = moveSchema.parse(input);
  const current = await db.teamMember.findUnique({ where: { eventId_userId: { eventId, userId } } });
  if (toTeamId && current?.teamId === toTeamId) throw rule("Kişi zaten bu takımda.");
  const target = toTeamId ? await db.team.findFirst({ where: { id: toTeamId, eventId } }) : null;
  if (toTeamId && !target) throw notFound("Takım bulunamadı.");
  let category = current?.category;
  if (!category) {
    const role = await db.eventRoleAssignment.findFirst({ where: { eventId, userId, role: "PARTICIPANT", revokedAt: null } });
    const app = await db.application.findFirst({ where: { eventId, userId }, select: { category: true } });
    if (!role || !app) throw rule("Kişi bu etkinlikte aktif katılımcı değil.");
    category = app.category;
  }
  await db.$transaction(async (tx) => {
    if (current) {
      await tx.teamMember.delete({ where: { id: current.id } });
      await tx.teamChange.create({ data: { teamId: current.teamId, userId, action: target ? "moved_out" : "removed", reason, actorId: me.id } });
      await tx.teamTask.updateMany({ where: { teamId: current.teamId, assigneeId: userId }, data: { assigneeId: null } });
    }
    if (target) {
      await tx.teamMember.create({ data: { eventId, teamId: target.id, userId, category: category! } });
      await tx.teamChange.create({ data: { teamId: target.id, userId, action: current ? "moved_in" : "added", reason, actorId: me.id } });
    }
  });
  await audit({ actorId: me.id, eventId, action: "teams.move", entityType: "TeamMember", entityId: userId, before: { teamId: current?.teamId ?? null }, after: { teamId: target?.id ?? null }, reason });
  await notify([userId], { type: "team", title: target ? `Takımın değişti: ${target.name}` : "Takımından çıkarıldın", body: reason, link: `/panel/e/${eventId}/takim` });
  const r = await teamRule(eventId);
  const warnings: string[] = [];
  for (const id of [current?.teamId, target?.id].filter(Boolean) as string[]) {
    const t = await db.team.findUniqueOrThrow({ where: { id }, include: { members: { select: { category: true } } } });
    const issues = compositionIssues(t.members, r);
    if (issues.length) warnings.push(`${t.name}: ${issues.join(", ")}`);
  }
  return warnings;
}

/**
 * Katılımcı ayrıldığında (davet reddi, rol geri alma): takım üyeliği kaldırılır, görevleri boşa düşer,
 * takım ve organizatörler bilgilendirilir. Çalışma alanı erişimi üyelikle birlikte kalkar (kabul testi 12).
 */
export async function onParticipantLeft(eventId: string, userId: string, reason: string, actorId: string | null, tx: Tx = db) {
  const m = await tx.teamMember.findUnique({ where: { eventId_userId: { eventId, userId } }, include: { team: true, user: { select: { firstName: true, lastName: true } } } });
  if (!m) return null;
  await tx.teamMember.delete({ where: { id: m.id } });
  await tx.teamTask.updateMany({ where: { teamId: m.teamId, assigneeId: userId }, data: { assigneeId: null } });
  await tx.teamChange.create({ data: { teamId: m.teamId, userId, action: "left", reason, actorId: actorId ?? userId } });
  await audit({ actorId, eventId, action: "teams.left", entityType: "TeamMember", entityId: userId, before: { teamId: m.teamId }, reason }, tx);
  const [rest, orgs] = await Promise.all([
    tx.teamMember.findMany({ where: { teamId: m.teamId }, select: { userId: true } }),
    tx.eventRoleAssignment.findMany({ where: { eventId, role: "ORGANIZER", revokedAt: null }, select: { userId: true } }),
  ]);
  const name = `${m.user.firstName} ${m.user.lastName}`;
  await notify(rest.map((r) => r.userId), { type: "team", title: `${name} takımdan ayrıldı`, body: "Organizatör takımı yeniden düzenleyebilir.", link: `/panel/e/${eventId}/takim` }, tx);
  await notify(orgs.map((o) => o.userId), { type: "team", title: `${m.team.name}: ${name} ayrıldı`, body: reason, link: `/panel/e/${eventId}/takimlar` }, tx);
  return m.teamId;
}

/* ── Organizatör görünümü ── */
export async function teamsOverview(eventId: string) {
  await requireOrganizer(eventId);
  const [r, teams, { people, noCategory }, gens, changes] = await Promise.all([
    teamRule(eventId),
    db.team.findMany({ where: { eventId }, orderBy: { name: "asc" }, include: { members: { include: { user: { select: { id: true, firstName: true, lastName: true, githubUsername: true } } } } } }),
    eligible(eventId),
    db.teamGeneration.findMany({ where: { eventId }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.teamChange.findMany({ where: { team: { eventId } }, orderBy: { createdAt: "desc" }, take: 40, include: { team: { select: { name: true } }, user: { select: { firstName: true, lastName: true } } } }),
  ]);
  const assigned = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)));
  const actorIds = [...new Set(changes.map((c) => c.actorId))];
  const actors = new Map((await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, firstName: true, lastName: true } })).map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
  return {
    rule: r,
    teams: teams.map((t) => ({ ...t, issues: compositionIssues(t.members, r) })),
    unassigned: people.filter((p) => !assigned.has(p.id)),
    noCategory,
    counts: { PROGRAMMER: people.filter((p) => p.category === "PROGRAMMER").length, DESIGNER: people.filter((p) => p.category === "DESIGNER").length },
    preview: gens.find((g) => g.status === "PREVIEW") ?? null,
    generations: gens,
    changes: changes.map((c) => ({ ...c, actor: actors.get(c.actorId) ?? "—" })),
    locked: teams.length > 0 && (await teamsHaveWork(eventId)),
  };
}

/* ── Takım profili (üyeler düzenler) ── */
export const profileSchema = z.object({
  name: z.string().trim().min(3, "En az 3 karakter.").max(40),
  description: z.string().trim().max(500).optional(),
  logoFileId: z.string().optional(),
});

export async function updateTeamProfile(teamId: string, input: z.infer<typeof profileSchema>) {
  const { user, team } = await assertTeamMember(teamId);
  const data = profileSchema.parse(input);
  let logoUrl: string | undefined;
  if (data.logoFileId) {
    const { claimFile, publicFileUrl } = await import("@/modules/files/service");
    const f = await claimFile(data.logoFileId, "TEAM_LOGO");
    logoUrl = publicFileUrl(f.key);
  }
  const clash = await db.team.findFirst({ where: { eventId: team.eventId, id: { not: teamId }, name: { equals: data.name, mode: "insensitive" } } });
  if (clash) throw rule("Bu ad başka bir takımda kullanılıyor.");
  await db.team.update({ where: { id: teamId }, data: { name: data.name, description: data.description ?? null, ...(logoUrl && { logoUrl }) } });
  await audit({ actorId: user.id, eventId: team.eventId, action: "team.profile", entityType: "Team", entityId: teamId, before: { name: team.name }, after: { name: data.name } });
}

/** Katılımcının kendi takımı (yoksa null). Takımı olmayan katılımcı çalışma alanına giremez. */
export async function myTeam(eventId: string, userId: string) {
  const m = await db.teamMember.findUnique({ where: { eventId_userId: { eventId, userId } }, select: { teamId: true } });
  return m?.teamId ?? null;
}

export async function assertTeamMember(teamId: string) {
  const r = await requireTeamMember(teamId);
  if (!r.asOrganizer) {
    const active = await db.eventRoleAssignment.findFirst({ where: { eventId: r.team.eventId, userId: r.user.id, role: "PARTICIPANT", revokedAt: null } });
    if (!active) throw forbidden();
  }
  return r;
}
