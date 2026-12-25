import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { formatDate, fullName } from "@/lib/utils";
import { requireAdmin } from "@/modules/auth/session";
import { requireOrganizer } from "@/modules/authz/policy";
import { changes, idsIn, type Change } from "./diff";
import { ACTIONS, actionDef, ADMIN_GROUPS, exportLabel, GROUPS, SECRET_ACTIONS, type Group } from "./labels";

const day = z.string().regex(/^\d{4}-\d\d-\d\d$/).refine((s) => !Number.isNaN(Date.parse(s))).optional().catch(undefined);
export const auditFilterSchema = z.object({
  konu: z.enum(Object.keys(GROUPS) as [Group, ...Group[]]).optional().catch(undefined),
  kisi: z.string().trim().max(80).optional().catch(undefined),
  bas: day, bit: day,
  onemli: z.literal("1").optional().catch(undefined),
  /** "Tür:kimlik": tek kaydın geçmişi */
  kayit: z.string().regex(/^[A-Za-z]{2,40}:.{1,80}$/).optional().catch(undefined),
  /** Yalnızca sistem yöneticisi: etkinlik kimliği ya da "sistem" */
  etkinlik: z.string().max(40).optional().catch(undefined),
});
export type AuditFilters = z.infer<typeof auditFilterSchema>;
export const PAGE_SIZE = 50;
export const EXPORT_LIMIT = 5000;

/** null: sistem yöneticisinin tüm kayıtları gördüğü ekran */
type Scope = string | null;

async function authorize(scope: Scope) {
  return scope === null ? requireAdmin() : requireOrganizer(scope);
}

function where(scope: Scope, f: AuditFilters): Prisma.AuditLogWhereInput {
  const actions = Object.entries(ACTIONS).filter(([, [g, , important]]) => (!f.konu || g === f.konu) && (!f.onemli || important)).map(([a]) => a);
  const words = (f.kisi ?? "").split(/\s+/).filter(Boolean);
  const text = (s: string) => ({ contains: s, mode: "insensitive" as const });
  const from = f.bas ? new Date(`${f.bas}T00:00:00+03:00`) : undefined;
  const to = f.bit ? new Date(new Date(`${f.bit}T00:00:00+03:00`).getTime() + 86400e3) : undefined;
  const cut = f.kayit?.indexOf(":") ?? -1;
  return {
    ...(scope !== null ? { eventId: scope } : f.etkinlik ? { eventId: f.etkinlik === "sistem" ? null : f.etkinlik } : {}),
    ...((f.konu || f.onemli) && { action: { in: actions } }),
    ...((from || to) && { createdAt: { ...(from && { gte: from }), ...(to && { lt: to }) } }),
    // E-posta ile arama yalnızca sistem yöneticisinde: organizatör, kişinin adresini deneme yoluyla doğrulayamasın
    ...(words.length && { actor: { AND: words.map((w) => ({ OR: [{ firstName: text(w) }, { lastName: text(w) }, ...(scope === null ? [{ email: text(w) }] : [])] })) } }),
    ...(f.kayit && { entityType: f.kayit.slice(0, cut), entityId: f.kayit.slice(cut + 1) }),
  };
}

const select = { id: true, action: true, entityType: true, entityId: true, eventId: true, before: true, after: true, reason: true, ip: true, createdAt: true, actorId: true, actor: { select: { firstName: true, lastName: true } } } satisfies Prisma.AuditLogSelect;
type Raw = Prisma.AuditLogGetPayload<{ select: typeof select }>;

const person = { select: { firstName: true, lastName: true } } as const;
type Named = { id: string; label: string };
/** Kayıt türünden okunur ada. Her türün kimlikleri tek sorguda çözülür; bulunamayan kayıt silinmiştir. */
const RESOLVE: Record<string, (ids: string[]) => Promise<Named[]>> = {
  Event: async (ids) => (await db.event.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, year: true } })).map((x) => ({ id: x.id, label: `${x.name} ${x.year}` })),
  User: async (ids) => (await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } })).map((x) => ({ id: x.id, label: fullName(x) })),
  Application: async (ids) => (await db.application.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } })).map((x) => ({ id: x.id, label: fullName(x) })),
  ParticipationInvite: async (ids) => (await db.participationInvite.findMany({ where: { id: { in: ids } }, select: { id: true, user: person } })).map((x) => ({ id: x.id, label: fullName(x.user) })),
  Training: async (ids) => (await db.training.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  TrainingMaterial: async (ids) => (await db.trainingMaterial.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  TrainingQuestion: async (ids) => (await db.trainingQuestion.findMany({ where: { id: { in: ids } }, select: { id: true, training: { select: { title: true } } } })).map((x) => ({ id: x.id, label: `${x.training.title} sorusu` })),
  Payout: async (ids) => (await db.payout.findMany({ where: { id: { in: ids } }, select: { id: true, user: person, training: { select: { title: true } } } })).map((x) => ({ id: x.id, label: `${fullName(x.user)}, ${x.training.title}` })),
  RateCard: async (ids) => (await db.rateCard.findMany({ where: { id: { in: ids } }, select: { id: true, role: true, user: person, training: { select: { title: true } } } })).map((x) => ({ id: x.id, label: [x.role === "INSTRUCTOR" ? "Eğitmen" : "Yardımcı eğitmen", x.user && fullName(x.user), x.training?.title].filter(Boolean).join(", ") })),
  Team: async (ids) => (await db.team.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  Game: async (ids) => (await db.game.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  GameSubmission: async (ids) => (await db.gameSubmission.findMany({ where: { id: { in: ids } }, select: { id: true, version: true, game: { select: { title: true } } } })).map((x) => ({ id: x.id, label: `${x.game.title}, sürüm ${x.version}` })),
  JuryEvaluation: async (ids) => (await db.juryEvaluation.findMany({ where: { id: { in: ids } }, select: { id: true, game: { select: { title: true } }, jury: person } })).map((x) => ({ id: x.id, label: `${x.game.title}, ${fullName(x.jury)}` })),
  AwardCategory: async (ids) => (await db.awardCategory.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  DevlogPost: async (ids) => (await db.devlogPost.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  SupportRequest: async (ids) => (await db.supportRequest.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  Announcement: async (ids) => (await db.announcement.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  EmailMessage: async (ids) => (await db.emailMessage.findMany({ where: { id: { in: ids } }, select: { id: true, subject: true } })).map((x) => ({ id: x.id, label: x.subject })),
  Certificate: async (ids) => (await db.certificate.findMany({ where: { id: { in: ids } }, select: { id: true, number: true, holderName: true } })).map((x) => ({ id: x.id, label: `${x.holderName} (${x.number})` })),
  MediaAlbum: async (ids) => (await db.mediaAlbum.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  MediaItem: async (ids) => (await db.mediaItem.findMany({ where: { id: { in: ids } }, select: { id: true, caption: true, uploader: person } })).map((x) => ({ id: x.id, label: x.caption ?? `${fullName(x.uploader)} paylaşımı` })),
  MediaComment: async (ids) => (await db.mediaComment.findMany({ where: { id: { in: ids } }, select: { id: true, user: person } })).map((x) => ({ id: x.id, label: `${fullName(x.user)} yorumu` })),
  FileObject: async (ids) => (await db.fileObject.findMany({ where: { id: { in: ids } }, select: { id: true, originalName: true, transcriptOf: { select: { firstName: true, lastName: true } } } })).map((x) => ({ id: x.id, label: x.transcriptOf ? `${fullName(x.transcriptOf)} transkripti` : x.originalName })),
  EventTheme: async (ids) => (await db.eventTheme.findMany({ where: { id: { in: ids } }, select: { id: true, version: true } })).map((x) => ({ id: x.id, label: `Tema sürüm ${x.version}` })),
  ApplicationFormField: async (ids) => (await db.applicationFormField.findMany({ where: { id: { in: ids } }, select: { id: true, label: true } })).map((x) => ({ id: x.id, label: x.label })),
  BudgetCategory: async (ids) => (await db.budgetCategory.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  BudgetItem: async (ids) => (await db.budgetItem.findMany({ where: { id: { in: ids } }, select: { id: true, description: true } })).map((x) => ({ id: x.id, label: x.description })),
  Sponsor: async (ids) => (await db.sponsor.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  Equipment: async (ids) => (await db.equipment.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  Workspace: async (ids) => (await db.workspace.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  MealPlan: async (ids) => (await db.mealPlan.findMany({ where: { id: { in: ids } }, select: { id: true, description: true } })).map((x) => ({ id: x.id, label: x.description })),
  OrganizerTask: async (ids) => (await db.organizerTask.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } })).map((x) => ({ id: x.id, label: x.title })),
  Faq: async (ids) => (await db.faq.findMany({ where: { id: { in: ids } }, select: { id: true, question: true } })).map((x) => ({ id: x.id, label: x.question })),
  Faculty: async (ids) => (await db.faculty.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
  Department: async (ids) => (await db.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x) => ({ id: x.id, label: x.name })),
};
/** Değişiklik alanlarında geçebilen kimlik türleri */
const IN_VALUES = ["User", "Team", "Training", "Game", "BudgetCategory", "Sponsor", "Event", "Faculty"];

/** Kaydın açıldığı ekran (etkinlik panelinde) */
const SECTION: Record<string, string> = {
  Training: "egitimler", Payout: "hakedis", RateCard: "hakedis", Attendance: "yoklama", Team: "takimlar", TeamMember: "takimlar", TeamGeneration: "takimlar", JamTheme: "jam", Game: "oyunlar", GameSubmission: "oyunlar", JuryEvaluation: "juri", AwardCategory: "juri", Announcement: "duyurular", MessageTemplate: "sablonlar", EmailMessage: "e-postalar",
  MediaItem: "medya", MediaComment: "medya", MediaAlbum: "medya", Certificate: "sertifikalar", CertificateTemplate: "sertifikalar", BudgetItem: "butce", BudgetCategory: "butce", Sponsor: "butce/sponsorlar", Equipment: "kaynaklar", Workspace: "kaynaklar", MealPlan: "kaynaklar/ikram", OrganizerTask: "gorevler", EventTheme: "tema", SupportRequest: "destek", ApplicationFormField: "ayarlar",
};

/** Birleşik kimlikler ("eğitim:kişi") parçalarına ayrılır. */
const COMPOSITE: Record<string, (string | null)[]> = { Attendance: ["User", "Training"], CreativeInput: [null, "User"], TeamMember: ["User"], TeamGeneration: [], JamTheme: ["Event"] };
function refs(type: string, id: string): [string, string][] {
  if (type === "Attendance") { const [t, u] = id.split(":"); return [["User", u], ["Training", t]]; }
  const c = COMPOSITE[type];
  if (!c) return [[type, id]];
  const parts = id.split(":");
  return c.flatMap((k, i) => (k && parts[i] ? [[k, parts[i]] as [string, string]] : []));
}

/** { kind: "applications", format: "xlsx" } → { exported: "Başvuru listesi", format: "Excel" } */
function exported(after: unknown) {
  const { kind, format, ...rest } = (after ?? {}) as Record<string, unknown>;
  return { exported: exportLabel(kind), format: format === "xlsx" ? "Excel" : typeof format === "string" ? format.toUpperCase() : null, ...rest };
}

export type AuditRow = {
  id: string; at: Date; action: string; label: string; group: string; important: boolean;
  actor: string; actorKind: "person" | "system" | "guest";
  target: string | null; href: string | null; historyKey: string | null;
  changes: Change[]; hidden: boolean; reason: string | null; ip: string | null; event: string | null;
};

async function present(rows: Raw[], scope: Scope): Promise<AuditRow[]> {
  const need = new Map<string, Set<string>>();
  const add = (t: string, id: string) => { if (RESOLVE[t]) need.set(t, (need.get(t) ?? new Set()).add(id)); };
  for (const r of rows) {
    if (r.entityId) for (const [t, id] of refs(r.entityType, r.entityId)) add(t, id);
    if (scope === null && r.eventId) add("Event", r.eventId);
    if (!SECRET_ACTIONS.has(r.action)) for (const id of idsIn(r.before, r.after)) for (const t of IN_VALUES) add(t, id);
  }
  const names = new Map<string, string>(), byType = new Map<string, string>();
  await Promise.all([...need].map(async ([t, ids]) => { for (const x of await RESOLVE[t]([...ids])) { names.set(x.id, x.label); byType.set(`${t}:${x.id}`, x.label); } }));

  return rows.map((r) => {
    const def = actionDef(r.action), hidden = SECRET_ACTIONS.has(r.action);
    const old = (r.before ?? r.after ?? {}) as Record<string, unknown>;
    const parts = r.entityId ? refs(r.entityType, r.entityId).map(([t, id]) => byType.get(`${t}:${id}`)).filter(Boolean) : [];
    const fallback = [old.name, old.title, old.question, old.description, old.number].find((x) => typeof x === "string") as string | undefined;
    // Etkinliğin kendisi hedefse, etkinlik ekranında adını tekrarlamaya gerek yok
    const self = r.entityType === "Event" && r.entityId === r.eventId;
    // Kişinin kendi hesabındaki işlemi: adı zaten "yapan" olarak yazılır
    const own = r.entityType === "User" && !!r.actorId && r.entityId === r.actorId;
    const target = self || own || !r.entityId ? null : r.entityType === "MessageTemplate" ? r.entityId : parts.length ? parts.join(", ") : fallback ? `${fallback} (silinmiş)` : RESOLVE[r.entityType] ? "Silinmiş kayıt" : null;
    const guest = r.action.startsWith("application.") || r.action === "auth.login_failed";
    return {
      id: r.id, at: r.createdAt, action: r.action, ...def, group: GROUPS[def.group],
      actor: r.actor ? fullName(r.actor) : guest ? (r.action === "auth.login_failed" ? "Giriş yapmamış kişi" : "Başvuran") : "Sistem",
      actorKind: r.actor ? "person" : guest ? "guest" : "system",
      target, hidden,
      href: !r.eventId || !target || (!parts.length && r.entityType !== "MessageTemplate") ? null : r.entityType === "Application" ? `/panel/e/${r.eventId}/basvurular/${r.entityId}` : SECTION[r.entityType] ? `/panel/e/${r.eventId}/${SECTION[r.entityType]}` : null,
      historyKey: target && r.entityId ? `${r.entityType}:${r.entityId}` : null,
      changes: hidden ? [] : r.action === "export" ? changes(null, exported(r.after), names) : changes(r.before, r.after, names),
      reason: r.reason,
      // IP kişisel veridir; etkinlik ekranında ve dosyasında bulunmaz
      ip: scope === null ? r.ip : null,
      event: scope === null ? (r.eventId ? (byType.get(`Event:${r.eventId}`) ?? "Silinmiş etkinlik") : "Etkinlik dışı") : null,
    };
  });
}

export async function listAudit(scope: Scope, f: AuditFilters, page = 1) {
  await authorize(scope);
  const w = where(scope, f);
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where: w, select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.auditLog.count({ where: w }),
  ]);
  return { rows: await present(rows, scope), total };
}

export const auditGroups = (scope: Scope) => Object.entries(GROUPS).filter(([k]) => scope === null || !ADMIN_GROUPS.includes(k as Group));
export async function auditEvents() {
  await requireAdmin();
  return db.event.findMany({ select: { id: true, name: true, year: true }, orderBy: [{ year: "desc" }, { createdAt: "desc" }] });
}

export async function exportAudit(scope: Scope, f: AuditFilters, format: string) {
  const me = await authorize(scope);
  const raw = await db.auditLog.findMany({ where: where(scope, f), select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: EXPORT_LIMIT });
  const rows = await present(raw, scope);
  await audit({ actorId: me.id, eventId: scope, action: "export", entityType: scope ? "Event" : "System", entityId: scope, after: { kind: "audit", format, rows: rows.length } });
  const cols = [
    { header: "Tarih", value: (r: AuditRow) => formatDate(r.at, true), width: 20 }, { header: "Kişi", value: (r: AuditRow) => r.actor, width: 24 }, { header: "Konu", value: (r: AuditRow) => r.group, width: 26 }, { header: "İşlem", value: (r: AuditRow) => r.label, width: 38 },
    { header: "Kayıt", value: (r: AuditRow) => r.target, width: 34 }, { header: "Değişiklik", value: (r: AuditRow) => r.changes.map((c) => `${c.field}: ${c.from !== null ? `${c.from} → ` : ""}${c.to ?? "—"}`).join("; "), width: 60 }, { header: "Gerekçe", value: (r: AuditRow) => r.reason, width: 36 },
    ...(scope === null ? [{ header: "Etkinlik", value: (r: AuditRow) => r.event, width: 24 }, { header: "IP", value: (r: AuditRow) => r.ip }] : []),
  ];
  return { rows, cols };
}
