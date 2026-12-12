import "server-only";
import { env } from "@/lib/env";
import { calendarSig } from "./logic";

export function calendarUrl(eventId: string, userId: string) {
  return `${env.APP_URL}/api/takvim/${eventId}.${userId}.${calendarSig(userId, eventId, env.APP_SECRET)}.ics`;
}
