"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formToObject, parse, runAction, type ActionResult } from "@/lib/action";
import { localDate } from "@/lib/time";
import * as creative from "./creative";
import * as teams from "./teams";
import * as control from "./control";
import * as ws from "./workspace";
import * as games from "./games";
import * as jury from "./jury";
import * as votes from "./votes";

/**
 * Jam modülünün server action'ları: yalnızca form verisini çözer ve servisi çağırır.
 * Yetki ve iş kuralları servis katmanındadır; buradan hiçbir rol bilgisi taşınmaz.
 */

const P = (e: string) => `/panel/e/${e}`;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/** Etkinliğin tüm panel sayfalarını tazeler (takım, oyun, jüri ekranları birbirini etkiler). */
const refresh = (e: string) => revalidatePath(P(e), "layout");

/* ── Yaratıcı girdiler ── */
export async function saveCreativeAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => creative.saveCreative(eventId, Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$ACTION")))), "Girdileriniz kaydedildi.");
  revalidatePath(`${P(eventId)}/katilimci/girdiler`);
  return r;
}

/* ── Takımlar ── */
export async function previewTeamsAction(eventId: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => teams.previewTeams(eventId), "Önizleme hazır. Kontrol edip uygulayın.");
  refresh(eventId);
  return r;
}

export async function discardPreviewAction(eventId: string, generationId: string): Promise<ActionResult> {
  const r = await runAction(() => teams.discardPreview(eventId, generationId), "Önizleme silindi.");
  refresh(eventId);
  return r;
}

export async function applyTeamsAction(eventId: string, generationId: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => teams.applyTeams(eventId, generationId), "Takımlar oluşturuldu ve üyelere bildirildi.");
  refresh(eventId);
  return r;
}

export async function moveMemberAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => teams.moveMember(eventId, parse(teams.moveSchema, formToObject(fd))), "Değişiklik kaydedildi.");
  if (r.ok && r.data?.length) r.message = `Kaydedildi. Uyarı: ${r.data.join(" ")}`;
  refresh(eventId);
  return r;
}

export async function updateTeamProfileAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => teams.updateTeamProfile(teamId, parse(teams.profileSchema, formToObject(fd))), "Takım profili güncellendi.");
  refresh(eventId);
  return r;
}

/* ── Tema ve süre ── */
export async function saveThemeAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(async () => {
    const d = parse(control.themeSchema, formToObject(fd));
    await control.saveTheme(eventId, d);
    return d.revealAt <= new Date();
  });
  refresh(eventId);
  return r.ok ? { ok: true, message: r.data ? "Tema kaydedildi ve açıklandı; katılımcılar artık görüyor." : "Tema kaydedildi. Açıklama anına kadar katılımcılardan gizli." } : r;
}

export async function setJamWindowAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => control.setJamWindow(eventId, parse(control.windowSchema, formToObject(fd))));
  if (r.ok) r.message = (r.data as { extension: boolean }).extension ? "Süre uzatıldı; takımlara bildirildi." : "Jam süresi kaydedildi.";
  refresh(eventId);
  return r;
}

export async function saveRulesAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => control.saveRules(eventId, str(fd, "rules")), "Kurallar kaydedildi.");
  refresh(eventId);
  return r;
}

/* ── Çalışma alanı ── */
export async function createTaskAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => ws.createTask(teamId, parse(ws.taskSchema, formToObject(fd))), "Görev eklendi.");
  refresh(eventId);
  return r;
}

const taskPatch = z.object({ status: z.enum(["TODO", "DOING", "DONE"]).optional(), assigneeId: z.string().optional() });
/** Görev durumu ve/veya sorumlusu; boş sorumlu "atanmamış" demektir. */
export async function updateTaskAction(eventId: string, teamId: string, taskId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => {
    const p = parse(taskPatch, formToObject(fd));
    return ws.updateTask(teamId, taskId, { status: p.status, ...(fd.has("assigneeId") && { assigneeId: p.assigneeId ?? null }) });
  });
  refresh(eventId);
  return r;
}

export async function deleteTaskAction(eventId: string, teamId: string, taskId: string): Promise<ActionResult> {
  const r = await runAction(() => ws.deleteTask(teamId, taskId), "Görev silindi.");
  refresh(eventId);
  return r;
}

export async function addDevlogAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => ws.addDevlog(teamId, parse(ws.devlogSchema, formToObject(fd))), "Günlük yazısı eklendi.");
  refresh(eventId);
  return r;
}

export async function deleteDevlogAction(eventId: string, teamId: string, postId: string): Promise<ActionResult> {
  const r = await runAction(() => ws.deleteDevlog(teamId, postId), "Yazı silindi.");
  refresh(eventId);
  return r;
}

export async function saveRepoAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => ws.saveRepo(teamId, parse(ws.repoSchema, formToObject(fd)).repoUrl), "Depo bağlantısı kaydedildi.");
  refresh(eventId);
  return r;
}

export async function createSupportAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => ws.createSupport(teamId, parse(ws.supportSchema, formToObject(fd))), "Talebiniz iletildi; eğitmenler bilgilendirildi.");
  refresh(eventId);
  return r;
}

export async function claimSupportAction(eventId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => ws.claimSupport(eventId, id), "Talebi üstlendiniz.");
  refresh(eventId);
  return r;
}

export async function resolveSupportAction(eventId: string, id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => ws.resolveSupport(eventId, id, str(fd, "response")), "Talep çözüldü; takıma bildirildi.");
  refresh(eventId);
  return r;
}

/* ── Oyun ve teslim ── */
export async function saveGameAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => games.saveGame(teamId, parse(games.gameSchema, formToObject(fd))), "Oyun bilgileri kaydedildi.");
  refresh(eventId);
  return r;
}

export async function addScreenshotAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => games.addScreenshot(teamId, str(fd, "fileId")), "Ekran görüntüsü eklendi.");
  refresh(eventId);
  return r;
}

export async function removeScreenshotAction(eventId: string, teamId: string, id: string): Promise<ActionResult> {
  const r = await runAction(() => games.removeScreenshot(teamId, id), "Ekran görüntüsü kaldırıldı.");
  refresh(eventId);
  return r;
}

export async function saveCreditsAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const credits: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("credit.") && typeof v === "string") credits[k.slice(7)] = v;
  const r = await runAction(() => games.saveCredits(teamId, credits), "Görevler kaydedildi.");
  refresh(eventId);
  return r;
}

export async function submitVersionAction(eventId: string, teamId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(
    () => games.submitVersion(teamId, parse(games.submissionSchema, { ...formToObject(fd), html5: fd.get("html5") === "on" })),
    "Yeni sürüm teslim edildi.",
  );
  refresh(eventId);
  return r;
}

export async function finalizeSubmissionAction(eventId: string, teamId: string, submissionId: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => games.finalizeSubmission(teamId, submissionId), "Bu sürüm jüriye gidecek sürüm olarak kesinleştirildi.");
  refresh(eventId);
  return r;
}

export async function setPublishedAction(eventId: string, gameId: string, publish: boolean, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => games.setPublished(eventId, gameId, publish), publish ? "Oyun yayımlandı." : "Oyun yayından kaldırıldı.");
  refresh(eventId);
  revalidatePath("/oyunlar");
  return r;
}

export async function buildDownloadAction(gameId: string): Promise<ActionResult<string>> {
  return runAction(() => games.buildDownloadUrl(gameId));
}

/* ── Jüri ── */
export async function saveEvaluationAction(eventId: string, gameId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const scores: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("score.") && typeof v === "string" && v !== "") scores[k.slice(6)] = v;
  const submit = fd.get("intent") === "submit";
  const r = await runAction(
    () => jury.saveEvaluation(eventId, gameId, parse(jury.evaluationSchema, { scores, feedback: str(fd, "feedback") || undefined, submit })),
    submit ? "Değerlendirme onaylandı ve kilitlendi." : "Taslak kaydedildi.",
  );
  refresh(eventId);
  return r;
}

export async function reopenEvaluationAction(eventId: string, evaluationId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => jury.reopenEvaluation(eventId, evaluationId, str(fd, "reason")), "Değerlendirme jüriye yeniden açıldı.");
  refresh(eventId);
  return r;
}

export async function remindJurorsAction(eventId: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => jury.remindJurors(eventId));
  if (r.ok) r.message = r.data ? `${r.data} jüri üyesine hatırlatma gönderildi.` : "Eksik değerlendirme yok.";
  refresh(eventId);
  return r;
}

export async function saveCategoryAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => jury.saveCategory(eventId, parse(jury.categorySchema, formToObject(fd))), "Ödül kategorisi kaydedildi.");
  refresh(eventId);
  return r;
}

export async function deleteCategoryAction(eventId: string, id: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => jury.deleteCategory(eventId, id), "Kategori silindi.");
  refresh(eventId);
  return r;
}

export async function publishResultsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const manual: Record<string, string[]> = {};
  for (const [k, v] of fd.entries()) {
    const m = /^manual\.([^.]+)\.(\d+)$/.exec(k);
    if (m && typeof v === "string" && v) (manual[m[1]] ??= [])[Number(m[2])] = v;
  }
  for (const k of Object.keys(manual)) manual[k] = manual[k].filter(Boolean);
  const r = await runAction(async () => {
    const { resultsAt } = parse(z.object({ resultsAt: localDate.optional() }), formToObject(fd));
    return jury.publishResults(eventId, { manual, resultsAt });
  });
  if (r.ok && r.data) {
    const d = r.data as Awaited<ReturnType<typeof jury.publishResults>>;
    r.message = d.visibleNow ? `${d.count} ödül kaydedildi ve yayında.` : `${d.count} ödül kaydedildi; ${d.when} itibarıyla görünecek.`;
  }
  refresh(eventId);
  revalidatePath("/oyunlar");
  return r;
}

export async function withdrawResultsAction(eventId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const r = await runAction(() => jury.withdrawResults(eventId, str(fd, "reason")), "Sonuçlar geri çekildi.");
  refresh(eventId);
  revalidatePath("/oyunlar");
  return r;
}

/* ── Halk oylaması ── */
export async function castVoteAction(gameId: string, slug: string, _: ActionResult): Promise<ActionResult> {
  const r = await runAction(() => votes.castVote(gameId));
  if (r.ok && r.data) r.message = `Oyunuz “${(r.data as { title: string }).title}” için kaydedildi. Teşekkürler!`;
  revalidatePath(`/oyun/${slug}`);
  return r;
}
