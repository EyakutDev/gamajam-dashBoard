import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { isUniqueViolation } from "@/lib/errors";
import { formatDate } from "@/lib/utils";
import { issueToken } from "@/modules/auth/tokens";
import { readSettings, type EventSettings } from "@/modules/events/settings";
import { queueEmail } from "@/modules/notify/email";

/**
 * Otomatik hatırlatmalar (PDF madde 14): başvuru, kabul onayı (applications/selection.processInvites),
 * eğitim, oyun teslimi, jüri değerlendirmesi ve organizatör görevleri. Süreler etkinlik ayarlarından gelir.
 * Her hatırlatma kişi başına bir kez gider: bildirim (userId, dedupeKey) benzersiz kısıtı tekilleştirir,
 * e-posta yalnızca bildirim yeni oluştuysa kuyruğa yazılır. Cron aynı anda iki kez çalışsa da tekrar olmaz.
 */

type Person = { id: string; email: string; firstName: string };

async function remindOnce(eventId: string, people: Person[], n: { title: string; body: string; link: string; key: string }, email: boolean) {
  let created = 0;
  for (const p of people) {
    try {
      await db.notification.create({ data: { userId: p.id, type: "reminder", title: n.title, body: n.body, link: n.link, dedupeKey: n.key } });
    } catch (e) {
      if (isUniqueViolation(e)) continue;
      throw e;
    }
    created++;
    if (email)
      await queueEmail({ to: p.email, key: "reminder.generic", eventId, vars: { firstName: p.firstName, title: n.title, body: n.body, link: `${env.APP_URL}${n.link}` }, related: { type: "Reminder", id: n.key } });
  }
  return created;
}

const H = 3600e3;
const userSel = { id: true, email: true, firstName: true } as const;

/** Başvuru kapanmadan önce e-postasını doğrulamamış adaylara yeni doğrulama bağlantısı. */
async function applicationReminders(ev: { id: string; name: string; applicationEnd: Date | null }, s: EventSettings, now: number) {
  const h = s.reminders.applicationHoursBefore;
  if (!h || !ev.applicationEnd || ev.applicationEnd.getTime() <= now || ev.applicationEnd.getTime() - now > h * H) return 0;
  const apps = await db.application.findMany({ where: { eventId: ev.id, status: "PENDING_VERIFICATION" }, select: { id: true, email: true, firstName: true } });
  let n = 0;
  for (const a of apps) {
    const sent = await db.emailMessage.count({ where: { relatedType: "ApplicationReminder", relatedId: a.id } });
    if (sent) continue;
    const token = await issueToken("APPLICATION_VERIFY", 48 * 60, { applicationId: a.id });
    await queueEmail({
      to: a.email, key: "application.verify", eventId: ev.id,
      vars: { firstName: a.firstName, eventName: ev.name, link: `${env.APP_URL}/basvuru/dogrula?token=${token}`, hours: 48 },
      related: { type: "ApplicationReminder", id: a.id },
    });
    n++;
  }
  return n;
}

/** Yaklaşan eğitimler: katılımcılar ve atanmış eğitmenler. */
async function trainingReminders(eventId: string, s: EventSettings, now: number) {
  const h = s.reminders.trainingHoursBefore;
  if (!h) return 0;
  const trainings = await db.training.findMany({
    where: { eventId, status: "SCHEDULED", startsAt: { gt: new Date(now), lte: new Date(now + h * H) } },
    select: { id: true, title: true, startsAt: true, location: true, staff: { select: { user: { select: userSel } } } },
  });
  if (!trainings.length) return 0;
  const participants = (await db.eventRoleAssignment.findMany({ where: { eventId, role: "PARTICIPANT", revokedAt: null }, select: { user: { select: userSel } } })).map((r) => r.user);
  let n = 0;
  for (const t of trainings) {
    const body = `${formatDate(t.startsAt, true)} · ${t.location ?? "konum duyurulacak"}`;
    n += await remindOnce(eventId, participants, { title: `Yaklaşan eğitim: ${t.title}`, body, link: `/panel/e/${eventId}/katilimci/program`, key: `rem:training:${t.id}` }, s.reminders.email);
    n += await remindOnce(eventId, t.staff.map((x) => x.user), { title: `Eğitiminiz yaklaşıyor: ${t.title}`, body, link: `/panel/e/${eventId}/egitim/${t.id}`, key: `rem:training:${t.id}:staff` }, s.reminders.email);
  }
  return n;
}

/** Teslim bitmeden önce, jüri sürümünü kesinleştirmemiş takımların üyeleri. */
async function submissionReminders(ev: { id: string; jamEnd: Date | null }, s: EventSettings, now: number) {
  const h = s.reminders.submissionHoursBefore;
  if (!h || !ev.jamEnd || ev.jamEnd.getTime() <= now || ev.jamEnd.getTime() - now > h * H) return 0;
  const teams = await db.team.findMany({
    where: { eventId: ev.id, OR: [{ game: null }, { game: { finalSubmissionId: null } }] },
    select: { id: true, members: { select: { user: { select: userSel } } }, game: { select: { _count: { select: { submissions: true } } } } },
  });
  let n = 0;
  for (const t of teams) {
    const body = t.game?._count.submissions
      ? `Teslim ${formatDate(ev.jamEnd, true)} tarihinde kapanıyor. Jüriye gidecek sürümünüzü kesinleştirin.`
      : `Teslim ${formatDate(ev.jamEnd, true)} tarihinde kapanıyor ve henüz sürüm yüklemediniz.`;
    n += await remindOnce(ev.id, t.members.map((m) => m.user), { title: "Teslim süresi yaklaşıyor", body, link: `/panel/e/${ev.id}/takim/oyun`, key: `rem:submit:${ev.id}:${ev.jamEnd.toISOString()}` }, s.reminders.email);
  }
  return n;
}

/** Jam bittikten sonra eksik değerlendirmesi olan jüri üyelerine günlük hatırlatma. */
async function juryReminders(ev: { id: string; jamEnd: Date | null }, s: EventSettings, now: number) {
  if (!s.reminders.juryDaily || !ev.jamEnd || ev.jamEnd.getTime() > now) return 0;
  if (await db.award.count({ where: { category: { eventId: ev.id } } })) return 0; // sonuçlar yayımlandı
  const [jurors, games] = await Promise.all([
    db.eventRoleAssignment.findMany({ where: { eventId: ev.id, role: "JURY", revokedAt: null }, select: { user: { select: userSel } } }),
    db.game.findMany({ where: { eventId: ev.id, finalSubmissionId: { not: null } }, select: { id: true, team: { select: { members: { select: { userId: true } } } }, evaluations: { where: { status: "SUBMITTED" }, select: { juryId: true } } } }),
  ]);
  const day = new Date(now).toISOString().slice(0, 10);
  let n = 0;
  for (const { user } of jurors) {
    const missing = games.filter((g) => !g.team.members.some((m) => m.userId === user.id) && !g.evaluations.some((e) => e.juryId === user.id)).length;
    if (missing) n += await remindOnce(ev.id, [user], { title: "Eksik jüri değerlendirmesi", body: `${missing} oyunun değerlendirmesi henüz onaylanmadı.`, link: `/panel/e/${ev.id}/juri-paneli`, key: `jury.reminder:${ev.id}:${user.id}:${day}` }, s.reminders.email);
  }
  return n;
}

/** Son tarihi yaklaşan ve bitmemiş organizatör görevleri: yalnızca sorumlusuna. Son tarih değişirse yeniden hatırlatılır. */
async function taskReminders(eventId: string, s: EventSettings, now: number) {
  const h = s.reminders.taskHoursBefore;
  if (!h) return 0;
  const tasks = await db.organizerTask.findMany({ where: { eventId, status: { not: "DONE" }, dueAt: { gt: new Date(now), lte: new Date(now + h * H) }, assigneeId: { not: null } }, include: { assignee: { select: userSel } } });
  let n = 0;
  for (const t of tasks)
    n += await remindOnce(eventId, [t.assignee!], { title: `Görevin son tarihi yaklaşıyor: ${t.title}`, body: `Son tarih: ${formatDate(t.dueAt!, true)}`, link: `/panel/e/${eventId}/gorevler?benim=1`, key: `rem:task:${t.id}:${t.dueAt!.toISOString()}` }, s.reminders.email);
  return n;
}

/** Cron: yayında/aktif etkinlikler için tüm hatırlatma türleri. */
export async function runReminders(now = Date.now()) {
  const events = await db.event.findMany({
    where: { status: "PUBLISHED", archivedAt: null },
    select: { id: true, name: true, settings: true, applicationEnd: true, jamEnd: true },
  });
  const out = { application: 0, training: 0, submission: 0, jury: 0, task: 0, failed: 0 };
  for (const ev of events) {
    const s = readSettings(ev.settings);
    // Bir etkinlikteki hata diğerlerinin hatırlatmasını durdurmaz; gönderilemeyen sonraki turda yeniden denenir
    const run = async (k: "application" | "training" | "submission" | "jury" | "task", job: () => Promise<number>) => {
      try { out[k] += await job(); } catch (e) { out.failed++; console.error(`[hatırlatma] ${k} · ${ev.id}`, e); }
    };
    await run("application", () => applicationReminders(ev, s, now));
    await run("training", () => trainingReminders(ev.id, s, now));
    await run("submission", () => submissionReminders(ev, s, now));
    await run("jury", () => juryReminders(ev, s, now));
    await run("task", () => taskReminders(ev.id, s, now));
  }
  return out;
}
