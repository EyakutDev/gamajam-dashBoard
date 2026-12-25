"use server";

import { revalidatePath } from "next/cache";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as svc from "./service";

const refresh = (eventId: string) => revalidatePath(`/panel/e/${eventId}/sertifikalar`);

export async function issueEligibleAction(eventId: string): Promise<ActionResult> {
  const r = await runAction(() => svc.issueEligible(eventId));
  if (r.ok) r.message = r.data ? `${r.data} belge düzenlendi ve sahiplerine bildirildi.` : "Düzenlenecek yeni belge yok.";
  refresh(eventId);
  return r;
}

export async function issueOneAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.issueOne(eventId, parse(svc.issueOneSchema, formToObject(fd))));
  if (r.ok) r.message = `Belge düzenlendi: ${r.data}`;
  refresh(eventId);
  return r;
}

export async function revokeAction(eventId: string, id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.revoke(eventId, id, String(fd.get("reason") ?? "")), "Belge iptal edildi. Doğrulama sayfasında artık geçersiz görünür.");
  refresh(eventId);
  return r;
}

export async function saveCertificateTemplateAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.saveTemplate(eventId, parse(svc.templateSchema, formToObject(fd))), "Şablon kaydedildi. Önceden düzenlenmiş belgeler değişmez.");
  refresh(eventId);
  return r;
}
