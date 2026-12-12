"use server";

import { revalidatePath } from "next/cache";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as svc from "./service";

const P = (e: string) => `/panel/e/${e}`;
const bool = (fd: FormData, k: string) => fd.get(k) === "on";

function input(fd: FormData) {
  const o = formToObject(fd);
  const aud = o.audience === undefined ? [] : Array.isArray(o.audience) ? o.audience : [o.audience];
  return parse(svc.announcementSchema, {
    ...o, audience: aud.filter(Boolean),
    isPublic: bool(fd, "isPublic"), sendEmail: bool(fd, "sendEmail"), postToTeams: bool(fd, "postToTeams"), pinned: bool(fd, "pinned"),
  });
}

function refresh(eventId: string) {
  revalidatePath(P(eventId), "layout");
  revalidatePath("/etkinlik/[slug]", "page");
}

function sentMessage(r: { scheduled: boolean; sent: { recipients: number; emails: number; teams: string } | null }) {
  if (r.scheduled || !r.sent) return "Duyuru planlandı; zamanı gelince gönderilecek.";
  const t = { sent: " Teams kanalına gönderildi.", failed: " Teams kanalına gönderilemedi (ayarları kontrol edin).", not_configured: " Teams webhook adresi ayarlı değil.", skipped: "" }[r.sent.teams] ?? "";
  return `Yayınlandı: ${r.sent.recipients} kişiye bildirim${r.sent.emails ? `, ${r.sent.emails} e-posta kuyruğa alındı` : ""}.${t}`;
}

export async function createAnnouncementAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.createAnnouncement(eventId, input(fd)));
  if (r.ok && r.data) r.message = sentMessage(r.data);
  refresh(eventId);
  return r;
}

export async function updateAnnouncementAction(eventId: string, id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.updateAnnouncement(eventId, id, input(fd)), "Duyuru güncellendi.");
  refresh(eventId);
  return r;
}

export async function deleteAnnouncementAction(eventId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => svc.deleteAnnouncement(eventId, id), "Duyuru silindi.");
  refresh(eventId);
  return r;
}

export async function publishNowAction(eventId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => svc.publishNow(eventId, id));
  if (r.ok) r.message = r.data ? sentMessage({ scheduled: false, sent: r.data }) : "Yayınlandı.";
  refresh(eventId);
  return r;
}
