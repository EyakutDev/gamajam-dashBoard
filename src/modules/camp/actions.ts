"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as tr from "./trainings";
import * as att from "./attendance";
import * as pay from "./payouts";

const P = (e: string) => `/panel/e/${e}`;
const T = (e: string, t: string) => `${P(e)}/egitim/${t}`;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function createTrainingAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.createTraining(eventId, parse(tr.trainingSchema, formToObject(fd))));
  if (r.ok && r.data) redirect(T(eventId, r.data.id) + "?yeni=1");
  return r;
}

export async function updateTrainingAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.updateTraining(trainingId, parse(tr.trainingSchema, formToObject(fd)), fd.get("notify") === "on"), "Eğitim güncellendi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function cancelTrainingAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.cancelTraining(trainingId, str(fd, "reason")), "Eğitim iptal edildi; katılımcılara bildirildi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function assignStaffAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const role = z.enum(["INSTRUCTOR", "ASSISTANT"]).parse(fd.get("role"));
  const r = await runAction(() => tr.assignTrainingStaff(trainingId, str(fd, "userId"), role), "Atama yapıldı.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function removeStaffAction(eventId: string, trainingId: string, userId: string): Promise<ActionResult> {
  const r = await runAction(() => tr.removeTrainingStaff(trainingId, userId), "Atama kaldırıldı.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function addMaterialAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.addMaterial(trainingId, parse(tr.materialSchema, formToObject(fd))), "Materyal eklendi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function deleteMaterialAction(eventId: string, trainingId: string, materialId: string): Promise<ActionResult> {
  const r = await runAction(() => tr.deleteMaterial(materialId), "Materyal silindi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function materialUrlAction(materialId: string): Promise<ActionResult<string>> {
  return runAction(() => tr.materialFileUrl(materialId));
}

export async function askAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.askQuestion(trainingId, str(fd, "body")), "Sorun iletildi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function answerAction(eventId: string, trainingId: string, questionId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.answerQuestion(questionId, str(fd, "answer")), "Yanıt kaydedildi.");
  revalidatePath(T(eventId, trainingId));
  return r;
}

export async function feedbackAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => tr.giveFeedback(trainingId, parse(tr.feedbackSchema, formToObject(fd))), "Geri bildirimin için teşekkürler!");
  revalidatePath(T(eventId, trainingId));
  return r;
}

/* ── Yoklama ── */
export async function qrAction(trainingId: string) {
  return runAction(() => att.currentQr(trainingId));
}

export async function checkInAction(_: ActionResult, fd: FormData): Promise<ActionResult<{ already: boolean; status: string; title: string; eventId: string }>> {
  return runAction(() => att.checkIn(str(fd, "k")));
}

export async function setAttendanceAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const status = z.enum(["PRESENT", "LATE", "EXCUSED", "ABSENT"]).parse(fd.get("status"));
  const r = await runAction(() => att.setAttendance(trainingId, str(fd, "userId"), status, str(fd, "reason")), "Yoklama güncellendi.");
  revalidatePath(`${T(eventId, trainingId)}/yoklama`);
  revalidatePath(`${P(eventId)}/yoklama`);
  return r;
}

/* ── Hakediş ── */
export async function saveRateAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pay.saveRateCard(eventId, parse(pay.rateCardSchema, formToObject(fd))), "Tarife kaydedildi. Bekleyen hakedişler süre yeniden onaylanınca güncellenir.");
  revalidatePath(`${P(eventId)}/hakedis`);
  return r;
}

export async function deactivateRateAction(eventId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => pay.deactivateRateCard(eventId, id), "Tarife pasifleştirildi.");
  revalidatePath(`${P(eventId)}/hakedis`);
  return r;
}

export async function approveDurationAction(eventId: string, trainingId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pay.approveDuration(trainingId, parse(pay.durationSchema, formToObject(fd))));
  revalidatePath(`${P(eventId)}/hakedis`);
  revalidatePath(T(eventId, trainingId));
  if (!r.ok) return r;
  const d = r.data!;
  const parts = [`Süre onaylandı.`, d.created.length && `${d.created.length} hakediş oluşturuldu`, d.updated.length && `${d.updated.length} güncellendi`].filter(Boolean).join(" ");
  const warn = [d.missing.length && `Tarifesi olmayan: ${d.missing.join(", ")}`, d.locked.length && `Onaylı/ödenmiş olduğu için değişmeyen: ${d.locked.join(", ")}`].filter(Boolean).join(" · ");
  return warn ? { ok: false, code: "BUSINESS_RULE", error: `${parts} ${warn}` } : { ok: true, message: parts };
}

export async function adjustPayoutAction(eventId: string, payoutId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pay.adjustPayout(eventId, payoutId, Number(fd.get("minutes")), str(fd, "reason")), "Hakediş düzeltildi; yeniden onay bekliyor.");
  revalidatePath(`${P(eventId)}/hakedis`);
  return r;
}

export async function advancePayoutAction(eventId: string, payoutId: string, to: "APPROVED" | "PAID", _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => pay.advancePayout(eventId, payoutId, to, str(fd, "note")), to === "APPROVED" ? "Hakediş onaylandı." : "Ödendi olarak işaretlendi.");
  revalidatePath(`${P(eventId)}/hakedis`);
  return r;
}

export async function approveAllAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => pay.approveAllPending(eventId));
  revalidatePath(`${P(eventId)}/hakedis`);
  return r.ok ? { ok: true, message: `${r.data} hakediş onaylandı.` } : r;
}
