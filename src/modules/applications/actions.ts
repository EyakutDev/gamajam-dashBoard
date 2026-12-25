"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import { rule } from "@/lib/errors";
import * as pub from "./public";
import * as review from "./review";
import * as sel from "./selection";

const P = (id: string) => `/panel/e/${id}`;

/** Form verisini başvuru şemasına uygun hale getirir: f_* alanları extra altına taşınır. */
function shapeApplication(fd: FormData) {
  const o = formToObject(fd);
  const extra: Record<string, unknown> = {};
  for (const k of Object.keys(o)) if (k.startsWith("f_")) { extra[k] = o[k]; delete o[k]; }
  return { ...o, extra };
}

/* ── Herkese açık ── */
export async function submitApplicationAction(slug: string, _: ActionResult, fd: FormData): Promise<ActionResult<{ email: string }>> {
  return runAction(() => pub.submitApplication(slug, shapeApplication(fd)), "Başvurun alındı.");
}

export async function checkApplicationAction(slug: string, fields: string[], fd: FormData): Promise<ActionResult<Record<string, string[]>>> {
  return runAction(() => pub.checkApplicationFields(slug, shapeApplication(fd), parse(z.array(z.string().max(80)).max(60), fields)));
}

export async function requestManageLinkAction(slug: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const email = String(fd.get("email") ?? "");
    if (!z.string().email().safeParse(email.trim()).success) throw rule("Geçerli bir e-posta girin.");
    await pub.requestManageLink(slug, email);
  }, "Bu e-postayla doğrulanmış bir başvuru varsa yönetim bağlantısı gönderildi.");
}

export async function updateApplicationAction(token: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pub.updateApplication(token, shapeApplication(fd)), "Başvurun güncellendi.");
  revalidatePath("/basvuru/yonet");
  return r;
}

export async function withdrawApplicationAction(token: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => pub.withdrawApplication(token), "Başvurun geri çekildi.");
  revalidatePath("/basvuru/yonet");
  return r;
}

/* ── Değerlendirme ── */
export async function saveReviewAction(eventId: string, appId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const o = formToObject(fd);
    const scores: Record<string, number> = {};
    for (const [k, v] of Object.entries(o)) if (k.startsWith("score.") && v !== undefined) scores[k.slice(6)] = Number(v);
    const submit = o.intent === "submit";
    await review.saveReview(eventId, appId, parse(review.reviewSchema, { scores, privateNote: o.privateNote, submit }));
    return submit;
  });
  revalidatePath(`${P(eventId)}/basvurular`, "layout");
  if (r.ok) return { ok: true, message: r.data ? "Değerlendirme gönderildi." : "Taslak kaydedildi." };
  return r;
}

export async function transcriptAction(eventId: string, appId: string): Promise<ActionResult<string>> {
  return runAction(() => review.transcriptUrl(eventId, appId));
}

export async function studentVerifiedAction(eventId: string, appId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => review.markStudentVerified(eventId, appId, fd.get("verified") === "1"), "Öğrencilik durumu güncellendi.");
  revalidatePath(`${P(eventId)}/basvurular/${appId}`);
  return r;
}

export async function recomputeAllAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => review.recomputeAll(eventId));
  revalidatePath(`${P(eventId)}/basvurular`);
  return r.ok ? { ok: true, message: `${r.data} başvurunun puanı yeniden hesaplandı.` } : r;
}

const criteriaRows = (fd: FormData) => {
  const o = formToObject(fd);
  const ids = ([] as unknown[]).concat(o["row"] ?? []).map(String);
  return ids.map((i, idx) => ({
    id: (o[`${i}.id`] as string) || undefined,
    name: String(o[`${i}.name`] ?? ""),
    description: (o[`${i}.description`] as string) || undefined,
    weight: Number(String(o[`${i}.weight`] ?? "0").replace(",", ".")),
    minScore: Number(o[`${i}.minScore`] ?? 0),
    maxScore: Number(o[`${i}.maxScore`] ?? 10),
    order: idx,
  }));
};

export async function saveCriteriaAction(eventId: string, scope: "APPLICATION" | "JURY", _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const rows = criteriaRows(fd);
    await review.saveCriteria(eventId, scope, parse(review.criteriaSchema, rows));
  }, "Kriterler kaydedildi.");
  revalidatePath(`${P(eventId)}/kriterler`);
  return r;
}

/* ── Seçim ve kabul ── */
const done = (eventId: string) => { revalidatePath(`${P(eventId)}/kabul`); revalidatePath(`${P(eventId)}/basvurular`); };

export async function buildListsAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => sel.buildLists(eventId));
  done(eventId);
  if (!r.ok) return r;
  const d = r.data!;
  return { ok: true, message: `Listeler hazırlandı. Programcı: ${d.PROGRAMMER.principal} asil / ${d.PROGRAMMER.reserve} yedek · Tasarımcı: ${d.DESIGNER.principal} asil / ${d.DESIGNER.reserve} yedek.` };
}

export async function manualMoveAction(eventId: string, appId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const list = z.enum(["PRINCIPAL", "RESERVE", "NONE"]).parse(fd.get("list"));
  const r = await runAction(() => sel.manualMove(eventId, appId, list, String(fd.get("reason") ?? "")), "Liste güncellendi.");
  done(eventId);
  return r;
}

export async function acceptOneAction(eventId: string, appId: string): Promise<ActionResult> {
  const r = await runAction(() => sel.acceptApplication(eventId, appId));
  done(eventId);
  return r.ok ? { ok: true, message: `${r.data!.name} kabul edildi; hesap ve davet oluşturuldu.` } : r;
}

export async function acceptPrincipalsAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => sel.acceptPrincipals(eventId));
  done(eventId);
  if (!r.ok) return r;
  const { ok, failed } = r.data!;
  return failed.length ? { ok: false, code: "BUSINESS_RULE", error: `${ok.length} kabul edildi, ${failed.length} başarısız: ${failed.join("; ")}` } : { ok: true, message: `${ok.length} başvuru kabul edildi.` };
}

export async function finalizeOthersAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => sel.finalizeOthers(eventId));
  done(eventId);
  return r.ok ? { ok: true, message: `${r.data!.waitlisted} yedek, ${r.data!.rejected} ret bilgilendirmesi kuyruğa alındı.` } : r;
}

export async function participantTeamsAction(eventId: string, _: ActionResult, fd: FormData) {
  return runAction(() => sel.participantTeamsMessage(eventId, String(fd.get("appId"))));
}

export async function resendAcceptanceAction(eventId: string, appId: string): Promise<ActionResult> {
  const r = await runAction(() => sel.resendAcceptance(eventId, appId));
  done(eventId);
  return r.ok ? (r.data ? { ok: true, message: "E-posta gönderildi." } : { ok: false, code: "BUSINESS_RULE", error: "Gönderim yine başarısız; otomatik yeniden denenecek." }) : r;
}

export async function respondInviteAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const accept = fd.get("answer") === "yes";
  const r = await runAction(() => sel.respondInvite(eventId, accept), accept ? "Katılımın onaylandı. Görüşmek üzere!" : "Davet reddedildi.");
  revalidatePath(P(eventId), "layout");
  if (r.ok && !accept) redirect("/panel");
  return r;
}

export async function verifyApplicationAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pub.verifyApplication(String(fd.get("token") ?? "")));
  if (r.ok) redirect(`/basvuru/yonet?token=${encodeURIComponent(r.data!)}&dogrulandi=1`);
  return r;
}

export async function refreshGithubAction(eventId: string, appId: string): Promise<ActionResult> {
  const r = await runAction(async () => {
    const { requireOrganizer } = await import("@/modules/authz/policy");
    await requireOrganizer(eventId);
    const { db } = await import("@/lib/db");
    const app = await db.application.findFirst({ where: { id: appId, eventId }, select: { githubUsername: true } });
    if (!app?.githubUsername) throw rule("Bu başvuruda GitHub kullanıcı adı yok.");
    const { getGithubSummary } = await import("@/modules/github/service");
    const res = await getGithubSummary(app.githubUsername, { force: true });
    return res.status;
  });
  revalidatePath(`${P(eventId)}/basvurular/${appId}`);
  return r.ok ? { ok: true, message: r.data === "ok" ? "GitHub verisi yenilendi." : "GitHub şu an yanıt vermiyor; son kayıtlı veri gösteriliyor." } : r;
}
