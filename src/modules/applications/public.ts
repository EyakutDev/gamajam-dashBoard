import "server-only";
import { Prisma, type Application } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { GITHUB_HINT, parseGithubUrl } from "@/lib/github";
import { parse } from "@/lib/action";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { conflict, invalid, isUniqueViolation, notFound, rule } from "@/lib/errors";
import { enforce } from "@/lib/rate-limit";
import { requestMeta } from "@/lib/request";
import { formatDate } from "@/lib/utils";
import { readSettings, type EventSettings } from "@/modules/events/settings";
import { consumeToken, issueToken, peekToken } from "@/modules/auth/tokens";
import { queueAndSend } from "@/modules/notify/email";
import { claimFile } from "@/modules/files/service";
import { MOTIVATION_MIN } from "./limits";
import { getFormConfig, type CoreKey } from "./form-fields";

export const VERIFY_HOURS = 48;

export async function getApplyContext(slug: string) {
  const event = await db.event.findUnique({ where: { slug }, include: { activeTheme: true } });
  if (!event || event.status !== "PUBLISHED") throw notFound("Etkinlik bulunamadı.");
  const now = new Date();
  const open = event.phase === "APPLICATION" && (!event.applicationStart || event.applicationStart <= now) && (!event.applicationEnd || event.applicationEnd > now);
  const [form, faculties] = await Promise.all([
    getFormConfig(event.id),
    db.faculty.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, include: { departments: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } }),
  ]);
  return { event, open, form, faculties, settings: readSettings(event.settings) };
}

type Ctx = Awaited<ReturnType<typeof getApplyContext>>;

/** Başvuru doğrulama şeması etkinlik ayarlarından DİNAMİK olarak üretilir. */
export function buildApplicationSchema(ctx: Pick<Ctx, "form" | "settings">, mode: "create" | "update") {
  const s: EventSettings = ctx.settings;
  const studentNoRe = new RegExp(s.selection.studentNoPattern);
  const opt = (k: CoreKey, base: z.ZodString) => {
    const c = ctx.form.core[k];
    if (!c.visible) return z.any().transform(() => undefined);
    return c.required ? base.min(1, "Bu alan zorunlu.") : base.optional();
  };
  const custom = Object.fromEntries(
    ctx.form.custom
      .filter((f) => f.isActive)
      .map((f) => {
        let v: z.ZodTypeAny;
        switch (f.type) {
          case "NUMBER": v = z.coerce.number({ message: "Sayı girin." }); break;
          case "URL": v = z.string().url("Geçerli bir bağlantı girin."); break;
          case "CHECKBOX": v = z.preprocess((x) => x === "on" || x === true, z.boolean()); break;
          case "SELECT": v = z.enum(((f.options as string[]) ?? []) as [string, ...string[]], { message: "Listeden seçin." }); break;
          default: v = z.string().max(f.type === "TEXTAREA" ? 3000 : 300);
        }
        if (f.type === "CHECKBOX") return [f.key, f.required ? v.refine((x) => x === true, "Bu kutuyu işaretlemelisiniz.") : v];
        return [f.key, f.required ? v : v.optional()];
      }),
  );
  const base = z.object({
    firstName: z.string().trim().min(2, "Ad en az 2 karakter.").max(60),
    lastName: z.string().trim().min(2, "Soyad en az 2 karakter.").max(60),
    phone: z.string().trim().regex(/^(\+90|0)?\s?5\d{2}\s?\d{3}\s?\d{2}\s?\d{2}$/, "Geçerli bir cep telefonu girin (05xx xxx xx xx)."),
    facultyId: z.string().min(1, "Fakülte seçin."),
    departmentId: z.string().min(1, "Bölüm seçin."),
    classYear: z.coerce.number().int().min(1, "Sınıf 1–6 arası.").max(6, "Sınıf 1–6 arası."),
    // Türkçe yazımda ondalık ayırıcı virgüldür: "3,20" de geçerli
    gpa: z.preprocess((v) => (typeof v === "string" ? v.replace(",", ".") : v), z.coerce.number({ message: "Not ortalaması girin." }).min(s.selection.minGpa, `Asgari not ortalaması ${s.selection.minGpa}.`).max(4, "En fazla 4.00.")),
    category: z.enum(["PROGRAMMER", "DESIGNER"], { message: "Kategori seçin." }),
    transcriptFileId: mode === "create" ? z.string().min(1, "Transkript yüklemelisiniz.") : z.string().optional(),
    // Aday bağlantı yazar; veritabanında yalnızca kullanıcı adı durur
    githubUsername: opt("githubUsername", z.string().trim().max(300)).transform((v, c) => {
      if (!v) return undefined;
      const name = parseGithubUrl(v);
      if (!name) c.addIssue({ code: "custom", message: `Profilinin bağlantısını yaz: ${GITHUB_HINT}` });
      return name ?? undefined;
    }),
    portfolioUrl: opt("portfolioUrl", z.string().trim().url("Geçerli bir bağlantı girin.").startsWith("http", "http(s) ile başlamalı.")),
    experience: opt("experience", z.string().trim().max(3000)),
    technologies: opt("technologies", z.string().trim().max(1000)),
    motivation: opt("motivation", z.string().trim().min(MOTIVATION_MIN, `En az ${MOTIVATION_MIN} karakter yaz.`).max(3000)),
    kvkk: mode === "create" ? z.literal("on", { message: "Aydınlatma metnini onaylamalısınız." }) : z.any().optional(),
    extra: z.object(custom).default({}),
  });
  if (mode === "update") return base;
  return base.extend({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Geçerli bir e-posta girin.")
      .refine((e) => s.selection.allowedEmailDomains.some((d) => e.endsWith(`@${d}`)), `Yalnızca üniversite e-postası (${s.selection.allowedEmailDomains.join(", ")}) kabul edilir.`),
    studentNo: z.string().trim().regex(studentNoRe, "Öğrenci numarası biçimi geçersiz."),
  });
}

/**
 * Hikâyeli formda duraktan durağa geçerken yalnızca verilen alanları denetler. Kurallar gönderimdekiyle aynı
 * şemadan gelir; hiçbir şey kaydetmez ve o e-postayla başvuru olup olmadığını sızdırmaz.
 */
export async function checkApplicationFields(slug: string, raw: Record<string, unknown>, fields: string[]) {
  const { ip } = await requestMeta();
  await enforce(`apply-check:ip:${ip}`, 3000, 3600); // kampüs tek IP'den çıkabilir
  const r = buildApplicationSchema(await getApplyContext(slug), "create").safeParse(raw);
  const errors: Record<string, string[]> = {};
  if (!r.success) for (const i of r.error.issues) {
    const k = i.path.join(".");
    if (fields.includes(k)) (errors[k] ??= []).push(i.message);
  }
  return errors;
}

/** Önceki etkinliklerde reddedilmiş (veya yedekte kalıp davet edilmemiş) başvuruyu tanır (kabul testi 03). */
async function wasPreviouslyRejected(eventId: string, studentNo: string, email: string) {
  const prev = await db.application.count({
    where: { eventId: { not: eventId }, OR: [{ studentNo }, { email }], status: { in: ["REJECTED", "WAITLISTED"] }, emailVerifiedAt: { not: null } },
  });
  return prev > 0;
}

export async function submitApplication(slug: string, raw: Record<string, unknown>) {
  const { ip } = await requestMeta();
  await enforce(`apply:ip:${ip}`, 300, 3600); // kampüs tek IP’den çıkabilir; kişi başı sınır aşağıda
  const ctx = await getApplyContext(slug);
  if (!ctx.open) throw rule("Başvurular şu an kapalı.");
  const data = parse(buildApplicationSchema(ctx, "create"), raw) as z.infer<ReturnType<typeof buildApplicationSchema>> & { email: string; studentNo: string };
  await enforce(`apply:email:${data.email}`, 3, 3600);

  if (ctx.settings.selection.emailMustMatchStudentNo && data.email.split("@")[0] !== data.studentNo) {
    throw invalid("E-posta ile öğrenci numarası uyuşmuyor.", { email: ["E-posta adresiniz öğrenci numaranızla başlamalı."] });
  }
  const dept = await db.department.findFirst({ where: { id: data.departmentId, facultyId: data.facultyId, isActive: true } });
  if (!dept) throw invalid("Bölüm seçilen fakülteye ait değil.", { departmentId: ["Bölümü yeniden seçin."] });
  const transcript = await claimFile(data.transcriptFileId!, "TRANSCRIPT");

  // Doğrulanmamış ve süresi geçmiş eski kayıtlar başkasının başvurusunu engellemesin
  await db.application.deleteMany({
    where: { eventId: ctx.event.id, emailVerifiedAt: null, createdAt: { lt: new Date(Date.now() - VERIFY_HOURS * 3600e3) }, OR: [{ email: data.email }, { studentNo: data.studentNo }] },
  });
  const existing = await db.application.findFirst({ where: { eventId: ctx.event.id, OR: [{ email: data.email }, { studentNo: data.studentNo }] } });
  if (existing) {
    throw conflict(
      existing.emailVerifiedAt
        ? "Bu e-posta veya öğrenci numarasıyla zaten başvuru yapılmış. Başvurunu güncellemek için yönetim bağlantısı isteyebilirsin."
        : "Bu bilgilerle bekleyen bir başvuru var. E-postandaki doğrulama bağlantısını kullan.",
    );
  }

  // İşlem (transaction) başlamadan okunur: içeride ikinci bir bağlantı istemek, yoğun anda bütün havuzu kilitler
  const previouslyRejected = await wasPreviouslyRejected(ctx.event.id, data.studentNo, data.email);
  let app: Application;
  try {
    app = await db.$transaction(async (tx) => {
      const a = await tx.application.create({
        data: {
          eventId: ctx.event.id,
          email: data.email,
          studentNo: data.studentNo,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          facultyId: data.facultyId,
          departmentId: data.departmentId,
          classYear: data.classYear,
          gpa: new Prisma.Decimal(data.gpa),
          category: data.category,
          transcriptFileId: transcript.id,
          githubUsername: data.githubUsername,
          portfolioUrl: data.portfolioUrl,
          experience: data.experience,
          technologies: data.technologies,
          motivation: data.motivation,
          extra: data.extra as Prisma.InputJsonValue,
          previouslyRejected,
        },
      });
      await tx.fileObject.update({ where: { id: transcript.id }, data: { eventId: ctx.event.id } });
      return a;
    });
  } catch (e) {
    // Eşzamanlı iki gönderimde benzersizlik kısıtı ikincisini reddeder (kabul testi 01)
    if (isUniqueViolation(e)) throw conflict("Bu e-posta veya öğrenci numarasıyla zaten başvuru yapılmış.");
    throw e;
  }

  const token = await issueToken("APPLICATION_VERIFY", VERIFY_HOURS * 60, { applicationId: app.id });
  await queueAndSend({
    to: app.email,
    key: "application.verify",
    eventId: ctx.event.id,
    vars: { firstName: app.firstName, eventName: ctx.event.name, link: `${env.APP_URL}/basvuru/dogrula?token=${token}`, hours: VERIFY_HOURS },
    related: { type: "Application", id: app.id },
  });
  await audit({ eventId: ctx.event.id, action: "application.create", entityType: "Application", entityId: app.id, ip });
  return { email: app.email };
}

function manageTtlMinutes(event: { applicationEnd: Date | null; resultsAt: Date | null }) {
  const until = Math.max(event.resultsAt?.getTime() ?? 0, event.applicationEnd?.getTime() ?? 0, Date.now()) + 90 * 864e5;
  return Math.ceil((until - Date.now()) / 60000);
}

/** E-posta doğrulaması: üniversite adresine erişimi kanıtlar, başvuru "gönderildi" olur. */
export async function verifyApplication(token: string) {
  const t = await consumeToken("APPLICATION_VERIFY", token);
  const app = await db.application.update({
    where: { id: t.applicationId! },
    data: { emailVerifiedAt: new Date(), status: "SUBMITTED", submittedAt: new Date() },
    include: { event: true },
  });
  const manage = await issueToken("APPLICATION_MANAGE", manageTtlMinutes(app.event), { applicationId: app.id });
  await queueAndSend({
    to: app.email,
    key: "application.received",
    eventId: app.eventId,
    vars: { firstName: app.firstName, eventName: app.event.name, deadline: formatDate(app.event.applicationEnd, true), link: `${env.APP_URL}/basvuru/yonet?token=${manage}` },
    related: { type: "Application", id: app.id },
  });
  await audit({ eventId: app.eventId, action: "application.verified", entityType: "Application", entityId: app.id });
  return manage;
}

export async function requestManageLink(slug: string, emailRaw: string) {
  const email = emailRaw.trim().toLowerCase();
  const { ip } = await requestMeta();
  await enforce(`manage:ip:${ip}`, 10, 3600);
  await enforce(`manage:email:${email}`, 3, 3600);
  const event = await db.event.findUnique({ where: { slug } });
  if (!event) return;
  const app = await db.application.findUnique({ where: { eventId_email: { eventId: event.id, email } } });
  if (!app?.emailVerifiedAt) return; // var/yok bilgisi sızdırılmaz
  const token = await issueToken("APPLICATION_MANAGE", manageTtlMinutes(event), { applicationId: app.id });
  await queueAndSend({ to: app.email, key: "application.manage", eventId: event.id, vars: { firstName: app.firstName, eventName: event.name, link: `${env.APP_URL}/basvuru/yonet?token=${token}`, hours: 24 * 90 }, related: { type: "Application", id: app.id } });
}

export async function getManagedApplication(token: string) {
  const t = await peekToken("APPLICATION_MANAGE", token);
  if (!t?.applicationId) return null;
  return db.application.findUnique({
    where: { id: t.applicationId },
    include: { event: { include: { activeTheme: true } }, faculty: true, department: true, transcriptFile: { select: { id: true, originalName: true } }, invite: true },
  });
}

async function requireManaged(token: string) {
  const app = await getManagedApplication(token);
  if (!app) throw rule("Bağlantı geçersiz ya da süresi dolmuş.");
  return app;
}

export async function updateApplication(token: string, raw: Record<string, unknown>) {
  const app = await requireManaged(token);
  if (app.status !== "SUBMITTED") throw rule("Başvuru değerlendirmeye alındığı için artık değiştirilemez.");
  if (app.event.applicationEnd && app.event.applicationEnd < new Date()) throw rule("Başvuru süresi doldu; güncelleme yapılamaz.");
  const ctx = await getApplyContext(app.event.slug);
  const data = parse(buildApplicationSchema(ctx, "update"), raw);
  const dept = await db.department.findFirst({ where: { id: data.departmentId, facultyId: data.facultyId } });
  if (!dept) throw invalid("Bölüm seçilen fakülteye ait değil.", { departmentId: ["Bölümü yeniden seçin."] });
  let transcriptFileId = app.transcriptFileId;
  if (data.transcriptFileId && data.transcriptFileId !== app.transcriptFileId) transcriptFileId = (await claimFile(data.transcriptFileId, "TRANSCRIPT")).id;
  await db.application.update({
    where: { id: app.id },
    data: {
      firstName: data.firstName, lastName: data.lastName, phone: data.phone, facultyId: data.facultyId, departmentId: data.departmentId,
      classYear: data.classYear, gpa: new Prisma.Decimal(data.gpa), category: data.category, transcriptFileId,
      githubUsername: data.githubUsername ?? null, portfolioUrl: data.portfolioUrl ?? null, experience: data.experience ?? null,
      technologies: data.technologies ?? null, motivation: data.motivation ?? null, extra: data.extra as Prisma.InputJsonValue,
    },
  });
  await audit({ eventId: app.eventId, action: "application.update_by_applicant", entityType: "Application", entityId: app.id });
}

export async function withdrawApplication(token: string) {
  const app = await requireManaged(token);
  if (!["SUBMITTED", "WAITLISTED"].includes(app.status)) throw rule("Bu aşamada başvuru geri çekilemez; katılım davetini panelden reddedebilirsin.");
  await db.application.update({ where: { id: app.id }, data: { status: "WITHDRAWN", selectionList: "NONE" } });
  await audit({ eventId: app.eventId, action: "application.withdraw", entityType: "Application", entityId: app.id });
}
