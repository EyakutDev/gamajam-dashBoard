"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import * as svc from "./service";
import { parseLocalDateTime } from "@/lib/time";
import { STORY_KEYS } from "@/modules/story/content";
import * as staff from "@/modules/staff/service";

const P = (id: string) => `/panel/e/${id}`;

export async function createEventAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const res = await runAction(async () => {
    const o = formToObject(fd);
    return svc.createEvent(parse(svc.eventBasicsSchema, o), (o.copyFrom as string) || null);
  });
  if (res.ok && res.data) redirect(P(res.data.id) + "/ayarlar?yeni=1");
  return res;
}

export async function updateBasicsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.updateEventBasics(eventId, parse(svc.eventBasicsSchema, formToObject(fd))), "Etkinlik bilgileri kaydedildi.");
  revalidatePath(P(eventId), "layout");
  return r;
}

const num = (v: unknown) => (v === undefined ? undefined : Number(v));
const list = (v: unknown) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined);
const bool = (v: unknown) => v === "on" || v === "true";

/** Ayarlar formu düz alan adlarıyla gelir (bölüm.alan); şemaya dönüştürülüp doğrulanır. */
export async function updateSettingsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const o = formToObject(fd);
    const g = (k: string) => o[k];
    const creative = ["CONCEPT", "COLOR", "SENTENCE"].map((kind) => ({ kind, count: num(g(`creative.${kind}.count`)) ?? 0, label: String(g(`creative.${kind}.label`) ?? kind) }));
    const iso = (v: unknown) => parseLocalDateTime(v)?.toISOString() ?? null;
    await svc.updateEventSettings(eventId, {
      selection: {
        priorityClassYears: (list(g("selection.priorityClassYears")) ?? []).map(Number),
        classYearBonus: num(g("selection.classYearBonus")),
        previouslyRejectedBonus: num(g("selection.previouslyRejectedBonus")),
        reserveCount: num(g("selection.reserveCount")),
        confirmationDays: num(g("selection.confirmationDays")),
        acceptanceMethod: g("selection.acceptanceMethod"),
        allowedEmailDomains: list(g("selection.allowedEmailDomains")),
        studentNoPattern: g("selection.studentNoPattern"),
        minGpa: num(g("selection.minGpa")),
      },
      attendance: {
        threshold: num(g("attendance.threshold")),
        warnBelow: num(g("attendance.warnBelow")),
        lateAfterMinutes: num(g("attendance.lateAfterMinutes")),
        lateWeight: num(g("attendance.lateWeight")),
        excusedCountsAsPresent: bool(g("attendance.excusedCountsAsPresent")),
        qrValiditySeconds: num(g("attendance.qrValiditySeconds")),
      },
      teams: { teamCount: num(g("teams.teamCount")), programmersPerTeam: num(g("teams.programmersPerTeam")), designersPerTeam: num(g("teams.designersPerTeam")) },
      creative: { fields: creative, deadline: iso(g("creative.deadline")) },
      jam: { maxBuildSizeMb: num(g("jam.maxBuildSizeMb")) },
      jury: { tieBreak: g("jury.tieBreak") },
      voting: { enabled: bool(g("voting.enabled")), startsAt: iso(g("voting.startsAt")), endsAt: iso(g("voting.endsAt")) },
      certificates: { autoIssue: bool(g("certificates.autoIssue")), participantRequiresAttendance: bool(g("certificates.participantRequiresAttendance")), participantRequiresSubmission: bool(g("certificates.participantRequiresSubmission")) },
      reminders: {
        applicationHoursBefore: num(g("reminders.applicationHoursBefore")),
        trainingHoursBefore: num(g("reminders.trainingHoursBefore")),
        submissionHoursBefore: num(g("reminders.submissionHoursBefore")),
        taskHoursBefore: num(g("reminders.taskHoursBefore")),
        juryDaily: bool(g("reminders.juryDaily")),
        email: bool(g("reminders.email")),
      },
      storage: { userQuotaMb: num(g("storage.userQuotaMb")) },
      integrations: { teamsWebhookUrl: g("integrations.teamsWebhookUrl") ?? null },
    });
  }, "Ayarlar kaydedildi.");
  revalidatePath(P(eventId), "layout");
  return r;
}

export async function setStatusAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.setEventStatus(eventId, parse(z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]), fd.get("status"))), "Durum güncellendi.");
  revalidatePath("/", "layout");
  return r;
}

export async function setPhaseAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.setEventPhase(eventId, parse(z.enum(["APPLICATION", "SELECTION", "TRAINING", "JAM", "JUDGING", "COMPLETED"]), fd.get("phase"))), "Aşama güncellendi.");
  revalidatePath("/", "layout");
  return r;
}

export async function saveThemeAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const o = formToObject(fd);
    const order = svc.HOME_SECTIONS.map((key) => ({ key, visible: bool(o[`layout.${key}`]), pos: Number(o[`pos.${key}`] ?? 99) })).sort((a, b) => a.pos - b.pos);
    const story = {
      enabled: bool(o["story.enabled"]),
      town: o["story.town"] ?? "",
      texts: Object.fromEntries(STORY_KEYS.map((k) => [k, o[`story.texts.${k}`] ?? ""])),
    };
    await svc.saveThemeVersion(eventId, parse(svc.themeSchema, { ...o, homeLayout: order.map(({ key, visible }) => ({ key, visible })), story }));
  }, "Yeni tema sürümü kaydedildi ve etkinleştirildi.");
  revalidatePath("/", "layout");
  return r;
}

export async function activateThemeAction(eventId: string, themeId: string) {
  await svc.activateThemeVersion(eventId, themeId);
  revalidatePath("/", "layout");
}

export async function addFaqAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => svc.addFaq(eventId, parse(svc.faqSchema, formToObject(fd))), "Soru eklendi.");
  revalidatePath(P(eventId) + "/ayarlar");
  return r;
}

export async function deleteFaqAction(eventId: string, id: string) {
  await svc.deleteFaq(eventId, id);
  revalidatePath(P(eventId) + "/ayarlar");
}

export async function assignStaffAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => staff.assignStaff(eventId, parse(staff.assignSchema, formToObject(fd))), "Rol atandı ve davet e-postası kuyruğa alındı.");
  revalidatePath(P(eventId) + "/personel");
  return r;
}

export async function revokeRoleAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const v = parse(z.object({ id: z.string(), reason: z.string().trim().min(3, "Gerekçe yazın.") }), formToObject(fd));
    await staff.revokeRole(eventId, v.id, v.reason);
  }, "Rol geri alındı.");
  revalidatePath(P(eventId) + "/personel");
  return r;
}

export async function instructorTeamsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult<{ text: string; url: string; email: string }>> {
  return runAction(() => staff.buildInstructorTeamsMessage(eventId, String(fd.get("userId"))), "Teams mesajı hazır.");
}

import * as ff from "@/modules/applications/form-fields";

export async function saveCoreFieldsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const o = formToObject(fd);
    const cfg = Object.fromEntries(
      (Object.keys(ff.CORE_OPTIONAL) as ff.CoreKey[]).map((k) => [k, { visible: o[`${k}.visible`] === "on", required: o[`${k}.required`] === "on" }]),
    ) as Record<ff.CoreKey, { visible: boolean; required: boolean }>;
    await ff.saveCoreConfig(eventId, cfg);
  }, "Form alanları güncellendi.");
  revalidatePath(P(eventId) + "/ayarlar");
  return r;
}

export async function addCustomFieldAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const o = formToObject(fd);
    await ff.addCustomField(
      eventId,
      parse(ff.customFieldSchema, {
        label: o.label,
        type: o.type,
        required: o.required === "on",
        helpText: o.helpText,
        order: Number(o.order ?? 0),
        options: typeof o.options === "string" ? o.options.split("\n").map((s) => s.trim()).filter(Boolean) : undefined,
      }),
    );
  }, "Alan eklendi.");
  revalidatePath(P(eventId) + "/ayarlar");
  return r;
}

export async function toggleCustomFieldAction(eventId: string, id: string, active: boolean) {
  await ff.setCustomFieldActive(eventId, id, active);
  revalidatePath(P(eventId) + "/ayarlar");
}
