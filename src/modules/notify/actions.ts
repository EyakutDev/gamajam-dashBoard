"use server";

import { revalidatePath } from "next/cache";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as m from "./manage";

const P = (id: string) => `/panel/e/${id}`;

export async function saveTemplateAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => m.saveTemplate(eventId, parse(m.templateSchema, formToObject(fd))), "Şablon kaydedildi.");
  revalidatePath(`${P(eventId)}/sablonlar`);
  return r;
}

export async function resetTemplateAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => m.resetTemplate(eventId, fd.get("channel") === "TEAMS" ? "TEAMS" : "EMAIL", String(fd.get("key"))), "Varsayılana döndürüldü.");
  revalidatePath(`${P(eventId)}/sablonlar`);
  return r;
}

export async function retryEmailAction(eventId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => m.retryEmail(eventId, id));
  revalidatePath(`${P(eventId)}/e-postalar`);
  return r.ok ? (r.data ? { ok: true, message: "Gönderildi." } : { ok: false, code: "UNAVAILABLE", error: "Yine başarısız; otomatik denenmeye devam edecek." }) : r;
}

export async function retryAllFailedAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => m.retryAllFailed(eventId));
  revalidatePath(`${P(eventId)}/e-postalar`);
  return r.ok ? { ok: true, message: `${r.data} e-posta yeniden kuyruğa alındı; birkaç dakika içinde gönderilecek.` } : r;
}
