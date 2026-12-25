"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parse, runAction, type ActionResult } from "@/lib/action";
import * as svc from "./service";

/** Yalnızca form verisini çözer; yetki ve kurallar servistedir. */
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim() || undefined;
const list = (fd: FormData, k: string) => fd.getAll(k).map(String).filter(Boolean);
const refresh = (eventId: string) => {
  revalidatePath(`/panel/e/${eventId}/galeri`, "layout");
  revalidatePath(`/panel/e/${eventId}/medya`);
};
const common = (fd: FormData) => ({ caption: str(fd, "caption"), albumId: str(fd, "albumId"), visibility: str(fd, "visibility"), consent: str(fd, "consent"), tagUsers: list(fd, "tagUsers"), tagTeams: list(fd, "tagTeams") });

export async function shareMediaAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  if (str(fd, "pendingUploads")) return { ok: false, code: "BUSINESS_RULE", error: "Yüklemeler sürüyor; bitince yeniden dene." };
  const r = await runAction(() => svc.createMedia(eventId, parse(svc.createSchema, { ...common(fd), fileIds: list(fd, "fileIds"), videoUrl: str(fd, "videoUrl") })));
  refresh(eventId);
  if (r.ok) redirect(`/panel/e/${eventId}/galeri`);
  return r;
}
export async function editMediaAction(id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.editMedia(id, parse(svc.editSchema, common(fd))), "Kaydedildi.");
  if (r.ok) refresh(r.data!);
  return r;
}
export async function deleteMediaAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => svc.deleteMedia(id));
  refresh(eventId);
  if (r.ok) redirect(`/panel/e/${eventId}/galeri`);
  return r;
}
export async function likeAction(id: string, on: boolean) {
  return runAction(() => svc.setLike(id, on === true));
}
export async function commentAction(id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.addComment(id, parse(svc.commentSchema, { body: str(fd, "body") ?? "" }).body), "Yorumun eklendi.");
  if (r.ok) refresh(r.data!);
  return r;
}
export async function deleteCommentAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => svc.deleteComment(id), "Yorum silindi.");
  refresh(eventId);
  return r;
}
export async function untagMeAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => svc.untagMe(id), "Etiketin kaldırıldı.");
  refresh(eventId);
  return r;
}
export async function reportAction(eventId: string, id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.report(id, parse(svc.reportSchema, { reason: str(fd, "reason") ?? "", commentId: str(fd, "commentId") })), "Bildirildi. Organizatörler inceleyecek.");
  refresh(eventId);
  return r;
}
export async function resolveReportAction(eventId: string, targetKey: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.resolveReports(eventId, targetKey, parse(z.enum(["HIDE", "KEEP"]), fd.get("decision"))), "Karar kaydedildi.");
  refresh(eventId);
  return r;
}
export async function setHiddenAction(eventId: string, id: string, hidden: boolean, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => svc.setHidden(id, hidden === true), hidden ? "Paylaşım gizlendi." : "Paylaşım yeniden görünür.");
  refresh(eventId);
  return r;
}
export async function saveAlbumAction(eventId: string, id: string | undefined, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.saveAlbum(eventId, parse(svc.albumSchema, { title: str(fd, "title") ?? "" }).title, id), id ? "Albüm adı değişti." : "Albüm açıldı.");
  refresh(eventId);
  return r;
}
export async function deleteAlbumAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => svc.deleteAlbum(eventId, id), "Albüm silindi; içindekiler galeride duruyor.");
  refresh(eventId);
  return r;
}
