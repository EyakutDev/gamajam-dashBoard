import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { renderMessage } from "./templates";

const MAX_ATTEMPTS = 6;

type QueueInput = {
  to: string;
  key: string;
  vars: Record<string, string | number | null | undefined>;
  eventId?: string | null;
  related?: { type: string; id: string };
};

/**
 * E-posta önce kuyruğa (EmailMessage) yazılır, sonra gönderilmeye çalışılır.
 * Böylece SMTP hatası iş kaydını (ör. kabul) geri almaz; cron yeniden dener (kabul testi 04).
 */
export async function queueEmail(input: QueueInput) {
  const msg = await renderMessage(input.eventId ?? null, "EMAIL", input.key, input.vars);
  return db.emailMessage.create({
    data: {
      to: input.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      templateKey: input.key,
      eventId: input.eventId ?? null,
      relatedType: input.related?.type,
      relatedId: input.related?.id,
    },
  });
}

let transport: Transporter | null = null;
function smtp() {
  transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE === "true",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transport;
}

/** RFC 2606/6761: gerçek kutusu olamayan alan adları (örnek etkinliklerin hesapları). Sunucuya gönderilmez. */
export const isReservedAddress = (to: string) => /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|example|test|invalid|local|localhost)$/i.test(to.trim());

/** Posta dışarı çıkmıyorsa (yerel Mailpit ya da geliştirme terminali) örnek adreslere giden iletiler de gösterilir. */
const localOnly = () => !env.RESEND_API_KEY && (env.SMTP_HOST ? ["localhost", "127.0.0.1"].includes(env.SMTP_HOST) : env.NODE_ENV === "development");

async function deliver(m: { to: string; subject: string; html: string; text: string }) {
  if (env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}`);
    return;
  }
  if (env.SMTP_HOST) {
    await smtp().sendMail({ from: env.MAIL_FROM, ...m });
    return;
  }
  if (env.NODE_ENV === "production") throw new Error("E-posta servisi yapılandırılmamış");
  console.info(`[e-posta:dev] → ${m.to} | ${m.subject}\n${m.text}\n`);
}

/** Tek mesajı gönderir. Koşullu UPDATE ile aynı mesaj iki işlemde birden gönderilmez. */
export async function sendEmail(id: string) {
  const claimed = await db.emailMessage.updateMany({
    where: { id, status: { in: ["PENDING", "FAILED"] }, attempts: { lt: MAX_ATTEMPTS } },
    data: { status: "SENDING", attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return false;
  const m = await db.emailMessage.findUniqueOrThrow({ where: { id } });
  try {
    const demo = isReservedAddress(m.to) && !localOnly();
    if (!demo) await deliver(m);
    await db.emailMessage.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), lastError: demo ? "Örnek adres: posta sunucusuna gönderilmedi" : null } });
    return true;
  } catch (e) {
    const backoffMin = Math.min(60, 2 ** m.attempts);
    await db.emailMessage.update({
      where: { id },
      data: {
        status: "FAILED",
        lastError: (e instanceof Error ? e.message : String(e)).slice(0, 300),
        nextAttemptAt: new Date(Date.now() + backoffMin * 60000),
      },
    });
    return false;
  }
}

export async function queueAndSend(input: QueueInput) {
  const m = await queueEmail(input);
  await sendEmail(m.id).catch(() => false);
  return m;
}

/** Cron: vadesi gelen bekleyen/başarısız mesajları işler. */
export async function processEmailQueue(limit = 25) {
  const due = await db.emailMessage.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, attempts: { lt: MAX_ATTEMPTS }, nextAttemptAt: { lte: new Date() } },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { id: true },
  });
  let sent = 0;
  for (const { id } of due) if (await sendEmail(id)) sent++;
  // Takılı kalmış SENDING kayıtlarını (10 dk) yeniden kuyruğa al
  await db.emailMessage.updateMany({
    where: { status: "SENDING", nextAttemptAt: { lt: new Date(Date.now() - 10 * 60000) } },
    data: { status: "FAILED" },
  });
  return { processed: due.length, sent };
}
