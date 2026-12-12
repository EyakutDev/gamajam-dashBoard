import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { getPanelEvent } from "@/modules/panel/context";
import { myTeam } from "./teams";

/**
 * Takım sayfalarında hangi takımın açılacağı: katılımcı için kendi takımı; organizatör ?t= ile
 * herhangi bir takımı açabilir. Yetki yine servis katmanında (assertTeamMember) denetlenir.
 */
export async function resolveTeamId(eventId: string, requested?: string) {
  const ctx = await getPanelEvent(eventId);
  if (requested && ctx.has("ORGANIZER")) return { ctx, teamId: requested };
  if (!ctx.has("PARTICIPANT")) notFound();
  return { ctx, teamId: await myTeam(eventId, ctx.user.id) };
}

/** Servisten gelen yetki/kayıt hatalarını 404'e çevirir (varlık sızdırılmaz). */
export async function or404<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
}
