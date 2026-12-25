import "server-only";
import { randomInt } from "node:crypto";
import type { CertificateKind, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, invalid, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { fullName, renderTemplate } from "@/lib/utils";
import { requireUser } from "@/modules/auth/session";
import { hasEventRole, requireOrganizer } from "@/modules/authz/policy";
import { attendanceSummary } from "@/modules/camp/logic";
import { readSettings } from "@/modules/events/settings";
import { notify } from "@/modules/notify/notifications";
import { awardKeyOf } from "./awards";
import { awardText, certificateNumber, hoursText, KIND_LABEL, KINDS, normalizeNumber, participantBlockers, unknownVars } from "./logic";

export type Candidate = { key: string; userId: string; name: string; email: string; kind: CertificateKind; awardKey: string; vars: Record<string, string | number>; blockers: string[] };

const keyOf = (eventId: string, userId: string, kind: CertificateKind, awardKey: string) => [eventId, userId, kind, awardKey].join(":");
const PERSON = { id: true, firstName: true, lastName: true, email: true, isActive: true } as const;

/** Belgeler, sonuçlar açıklandıktan (veya etkinlik tamamlandıktan) sonra düzenlenir. */
export const isReady = (e: { phase: string; resultsAt: Date | null }, now = new Date()) => e.phase === "COMPLETED" || (!!e.resultsAt && e.resultsAt <= now);

/** Etkinlikte belge alabilecek herkes ve koşulu sağlamayanlar için nedenleri. */
async function candidates(eventId: string): Promise<Candidate[]> {
  const now = new Date();
  const ev = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true, year: true, settings: true, resultsAt: true } });
  const s = readSettings(ev.settings);
  const [people, trainings, attendance, teams, jurors, awards] = await Promise.all([
    db.eventRoleAssignment.findMany({ where: { eventId, role: "PARTICIPANT", revokedAt: null }, select: { user: { select: PERSON } } }),
    db.training.findMany({ where: { eventId }, select: { id: true, startsAt: true, endsAt: true, status: true, plannedMinutes: true, actualMinutes: true, staff: { select: { role: true, user: { select: PERSON } } } } }),
    db.attendance.findMany({ where: { training: { eventId } }, select: { userId: true, trainingId: true, status: true } }),
    db.teamMember.findMany({ where: { eventId, team: { game: { finalSubmissionId: { not: null } } } }, select: { userId: true } }),
    db.user.findMany({ where: { juryEvaluations: { some: { status: "SUBMITTED", game: { eventId } } } }, select: PERSON }),
    // Ödüller açıklanma anından önce belge üzerinden de öğrenilemez
    ev.resultsAt && ev.resultsAt <= now
      ? db.award.findMany({ where: { category: { eventId } }, select: { place: true, category: { select: { id: true, name: true, places: true } }, game: { select: { title: true, team: { select: { members: { select: { user: { select: PERSON } } } } } } } } })
      : Promise.resolve([]),
  ]);

  const out: Candidate[] = [];
  const add = (u: Prisma.UserGetPayload<{ select: typeof PERSON }>, kind: CertificateKind, extra: Record<string, string | number> = {}, awardKey = "", blockers: string[] = []) => {
    if (!u.isActive) return;
    out.push({ key: keyOf(eventId, u.id, kind, awardKey), userId: u.id, name: fullName(u), email: u.email, kind, awardKey, blockers, vars: { name: fullName(u), eventName: ev.name, year: ev.year, ...extra } });
  };

  const byUser = new Map<string, typeof attendance>();
  for (const a of attendance) { const l = byUser.get(a.userId); if (l) l.push(a); else byUser.set(a.userId, [a]); }
  const submitted = new Set(teams.map((t) => t.userId));
  for (const { user } of people) {
    const sum = attendanceSummary(trainings, byUser.get(user.id) ?? [], s.attendance);
    add(user, "PARTICIPANT", {}, "", participantBlockers({ attendanceOk: sum.eligible, rate: sum.rate, threshold: s.attendance.threshold, submitted: submitted.has(user.id) }, s.certificates));
  }

  const staff = new Map<string, { user: (typeof trainings)[number]["staff"][number]["user"]; role: "INSTRUCTOR" | "ASSISTANT"; minutes: number }>();
  for (const t of trainings) {
    if (t.status === "CANCELLED" || t.endsAt > now) continue;
    for (const st of t.staff) {
      const k = `${st.role}:${st.user.id}`;
      const cur = staff.get(k) ?? { user: st.user, role: st.role, minutes: 0 };
      cur.minutes += t.actualMinutes ?? t.plannedMinutes;
      staff.set(k, cur);
    }
  }
  for (const x of staff.values()) add(x.user, x.role, { hours: hoursText(x.minutes) });
  for (const u of jurors) add(u, "JURY");
  for (const a of awards) for (const m of a.game.team.members) add(m.user, "AWARD", { game: a.game.title, award: awardText(a.category.name, a.place, a.category.places) }, awardKeyOf(a.category.id, a.place));
  return out;
}

/**
 * Belgeleri tek seferde oluşturur. activeKey benzersiz olduğundan eşzamanlı çağrılar (cron + organizatör)
 * aynı belgeyi iki kez üretemez; yalnızca gerçekten oluşturulanlara bildirim gider.
 */
async function create(eventId: string, list: Candidate[]) {
  if (!list.length) return [];
  const [ev, templates] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true, year: true } }),
    db.certificateTemplate.findMany({ where: { eventId } }),
  ]);
  const tpl = new Map(templates.map((t) => [t.kind, t]));
  const missing = [...new Set(list.map((c) => c.kind))].filter((k) => !tpl.has(k));
  if (missing.length) throw rule(`Önce şu belge şablonlarını doldurun: ${missing.map((k) => KIND_LABEL[k]).join(", ")}.`);
  const made = await db.certificate.createManyAndReturn({
    skipDuplicates: true,
    data: list.map((c) => {
      const t = tpl.get(c.kind)!;
      return { number: certificateNumber(ev.year, randomInt), eventId, userId: c.userId, kind: c.kind, templateId: t.id, title: t.title, body: renderTemplate(t.body, c.vars), holderName: c.name, signatory: t.signatory, accent: t.accent, awardKey: c.awardKey, activeKey: c.key };
    }),
    select: { id: true, userId: true, title: true, number: true },
  });
  for (const m of made)
    await notify([m.userId], { type: "certificate", title: "Belgen hazır", body: `${ev.name}: ${m.title} (${m.number})`, link: "/panel/belgelerim", dedupeKey: `cert:${m.id}` });
  return made;
}

/** Koşulu sağlayan, belgesi olmayan ve belgesi organizatörce iptal edilmemiş kişiler. */
async function pending(eventId: string) {
  const [all, certs] = await Promise.all([
    candidates(eventId),
    db.certificate.findMany({ where: { eventId }, select: { userId: true, kind: true, awardKey: true, revokedAt: true, revokedById: true } }),
  ]);
  const skip = new Set(certs.filter((c) => !c.revokedAt || c.revokedById).map((c) => keyOf(eventId, c.userId, c.kind, c.awardKey)));
  return all.filter((c) => !c.blockers.length && !skip.has(c.key));
}

const loadEvent = (id: string) => db.event.findUniqueOrThrow({ where: { id }, select: { phase: true, resultsAt: true } });

export async function issueEligible(eventId: string) {
  const me = await requireOrganizer(eventId);
  if (!isReady(await loadEvent(eventId))) throw rule("Belgeler sonuçlar açıklandıktan ya da etkinlik “Tamamlandı” aşamasına geçtikten sonra düzenlenir.");
  const made = await create(eventId, await pending(eventId));
  if (made.length) await audit({ actorId: me.id, eventId, action: "certificate.issue", entityType: "Event", entityId: eventId, after: { count: made.length, numbers: made.map((m) => m.number) } });
  return made.length;
}

export const issueOneSchema = z.object({ key: z.string().min(1).max(300), reason: z.string().trim().min(5, "Gerekçe en az 5 karakter olmalı.").max(500) });

/** Tek kişiye gerekçeli düzenleme: koşul istisnası veya iptal edilen belgenin yenisi. */
export async function issueOne(eventId: string, input: z.infer<typeof issueOneSchema>) {
  const me = await requireOrganizer(eventId);
  if (!isReady(await loadEvent(eventId))) throw rule("Belgeler sonuçlar açıklandıktan sonra düzenlenir.");
  const c = (await candidates(eventId)).find((x) => x.key === input.key);
  if (!c) throw notFound("Bu kişi için düzenlenebilecek belge bulunamadı.");
  const [made] = await create(eventId, [c]);
  if (!made) throw conflict("Bu kişinin geçerli bir belgesi zaten var.");
  await audit({ actorId: me.id, eventId, action: "certificate.issue_one", entityType: "Certificate", entityId: made.id, after: { number: made.number, kind: c.kind, waived: c.blockers }, reason: input.reason });
  return made.number;
}

export async function revoke(eventId: string, id: string, reason: string) {
  const me = await requireOrganizer(eventId);
  const why = reason.trim();
  if (why.length < 5) throw invalid("İptal gerekçesi yazın.", { reason: ["Gerekçe en az 5 karakter olmalı."] });
  const cert = await db.certificate.findFirst({ where: { id, eventId }, select: { number: true, userId: true, title: true } });
  if (!cert) throw notFound("Belge bulunamadı.");
  const r = await db.certificate.updateMany({ where: { id, eventId, revokedAt: null }, data: { revokedAt: new Date(), revokedById: me.id, revokeReason: why.slice(0, 500), activeKey: null } });
  if (!r.count) throw rule("Belge zaten iptal edilmiş.");
  await audit({ actorId: me.id, eventId, action: "certificate.revoke", entityType: "Certificate", entityId: id, after: { number: cert.number }, reason: why });
  await notify([cert.userId], { type: "certificate", title: "Belgen iptal edildi", body: `${cert.title} (${cert.number}) artık geçerli değil. Gerekçe: ${why}`, link: "/panel/belgelerim", dedupeKey: `cert-rev:${id}` });
}

/** Cron: sonuçları açıklanan etkinliklerde koşulu sağlayanlara otomatik belge. */
export async function autoIssue() {
  const events = await db.event.findMany({ where: { status: "PUBLISHED", OR: [{ phase: "COMPLETED" }, { resultsAt: { lte: new Date() } }] }, select: { id: true, settings: true } });
  let issued = 0, failed = 0;
  for (const e of events) {
    if (!readSettings(e.settings).certificates.autoIssue) continue;
    try {
      const made = await create(e.id, await pending(e.id));
      if (made.length) await audit({ eventId: e.id, action: "certificate.auto_issue", entityType: "Event", entityId: e.id, after: { count: made.length, numbers: made.map((m) => m.number) } });
      issued += made.length;
    } catch (err) {
      failed++; // bir etkinliğin eksik şablonu diğerlerini durdurmaz
      console.error("certificate.auto_issue", e.id, err instanceof Error ? err.message : err);
    }
  }
  return { issued, failed };
}

/* ── Organizatör ekranı ── */
export async function adminView(eventId: string, f: { kind?: CertificateKind; q?: string; page: number; pageSize?: number }) {
  await requireOrganizer(eventId);
  const size = f.pageSize ?? 25;
  const where: Prisma.CertificateWhereInput = {
    eventId, ...(f.kind && { kind: f.kind }),
    ...(f.q && { OR: [{ holderName: { contains: f.q, mode: "insensitive" } }, { number: { contains: f.q, mode: "insensitive" } }] }),
  };
  const [ev, templates, items, total, all, held] = await Promise.all([
    loadEvent(eventId),
    db.certificateTemplate.findMany({ where: { eventId } }),
    db.certificate.findMany({ where, orderBy: [{ issuedAt: "desc" }, { id: "asc" }], skip: (f.page - 1) * size, take: size }),
    db.certificate.count({ where }),
    candidates(eventId),
    db.certificate.findMany({ where: { eventId }, select: { userId: true, kind: true, awardKey: true, revokedAt: true, revokedById: true } }),
  ]);
  const active = new Set(held.filter((c) => !c.revokedAt).map((c) => keyOf(eventId, c.userId, c.kind, c.awardKey)));
  const revoked = new Set(held.filter((c) => c.revokedById).map((c) => keyOf(eventId, c.userId, c.kind, c.awardKey)));
  const open = all.filter((c) => !active.has(c.key));
  return {
    ready: isReady(ev), templates: new Map(templates.map((t) => [t.kind, t])), items, total, pageSize: size,
    counts: { active: active.size, revoked: held.filter((c) => c.revokedAt).length },
    waiting: open.filter((c) => !c.blockers.length && !revoked.has(c.key)),
    exceptions: open.filter((c) => c.blockers.length || revoked.has(c.key)).map((c) => ({ ...c, blockers: revoked.has(c.key) ? ["Belgesi iptal edildi", ...c.blockers] : c.blockers })),
  };
}

export const templateSchema = z.object({
  kind: z.enum(KINDS as [CertificateKind, ...CertificateKind[]]),
  title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(60, "Başlık en fazla 60 karakter."),
  body: z.string().trim().min(10, "Metin en az 10 karakter olmalı.").max(500, "Metin en fazla 500 karakter."),
  signatory: z.string().trim().max(120).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Renk #RRGGBB biçiminde olmalı."),
});

/** Şablon değişikliği yalnızca bundan sonra düzenlenecek belgeleri etkiler. */
export async function saveTemplate(eventId: string, input: z.infer<typeof templateSchema>) {
  const me = await requireOrganizer(eventId);
  const bad = unknownVars(input.body, input.kind);
  if (bad.length) throw invalid("Bilinmeyen değişken var.", { body: [`Bu belgede kullanılamaz: ${bad.map((b) => `{{${b}}}`).join(", ")}`] });
  const data = { title: input.title, body: input.body, signatory: input.signatory ?? null, accent: input.accent };
  const before = await db.certificateTemplate.findUnique({ where: { eventId_kind: { eventId, kind: input.kind } }, select: { title: true, body: true, signatory: true, accent: true } });
  await db.certificateTemplate.upsert({ where: { eventId_kind: { eventId, kind: input.kind } }, update: data, create: { eventId, kind: input.kind, ...data } });
  await audit({ actorId: me.id, eventId, action: "certificate.template", entityType: "CertificateTemplate", entityId: `${eventId}:${input.kind}`, before, after: data });
}

/** Örnek kişiyle ön izleme verisi; kayıt oluşturmaz, numarası doğrulanmaz. */
export async function previewData(eventId: string, kind: CertificateKind) {
  await requireOrganizer(eventId);
  const [ev, t] = await Promise.all([
    db.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true, year: true } }),
    db.certificateTemplate.findUnique({ where: { eventId_kind: { eventId, kind } } }),
  ]);
  if (!t) throw notFound("Şablon bulunamadı.");
  const name = "Şule Örnekoğlu";
  return {
    number: `GJ-${ev.year}-ORNEK-ORNEK`, holderName: name, title: t.title, signatory: t.signatory, accent: t.accent, eventName: ev.name, issuedAt: new Date(), stamp: "ÖRNEK",
    body: renderTemplate(t.body, { name, eventName: ev.name, year: ev.year, hours: "12,5", game: "Kayıp Işık", award: awardText("En İyi Oyun", 1, 3) }),
  };
}

/* ── Sahibi ve herkese açık doğrulama ── */
export async function myCertificates() {
  const user = await requireUser();
  return db.certificate.findMany({ where: { userId: user.id }, orderBy: { issuedAt: "desc" }, include: { event: { select: { name: true, year: true } } } });
}

/** PDF verisi: yalnızca belge sahibi veya etkinliğin organizatörü. Başkasına belge "yok" görünür. */
export async function pdfData(id: string) {
  const user = await requireUser();
  const c = await db.certificate.findUnique({ where: { id }, include: { event: { select: { name: true } } } });
  if (!c || (c.userId !== user.id && !(await hasEventRole(user, c.eventId, ["ORGANIZER"])))) throw notFound("Belge bulunamadı.");
  return { number: c.number, holderName: c.holderName, title: c.title, body: c.body, signatory: c.signatory, accent: c.accent, eventName: c.event.name, issuedAt: c.issuedAt, stamp: c.revokedAt ? "İPTAL EDİLDİ" : null };
}

/** Herkese açık doğrulama. İptal gerekçesi kişisel olabileceğinden gösterilmez. */
export async function verify(raw: string) {
  const { ip } = await requestMeta();
  await enforce(`cert-verify:${ip}`, 40, 600, "Çok fazla sorgu yaptınız; birkaç dakika sonra tekrar deneyin.");
  const number = normalizeNumber(raw);
  if (!number) return { state: "invalid" as const };
  const c = await db.certificate.findUnique({ where: { number }, select: { number: true, holderName: true, title: true, kind: true, issuedAt: true, revokedAt: true, event: { select: { name: true, year: true } } } });
  if (!c) return { state: "missing" as const };
  return { state: c.revokedAt ? ("revoked" as const) : ("valid" as const), cert: c };
}

