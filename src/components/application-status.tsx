import type { ApplicationStatus, SelectionList } from "@prisma/client";
import { Badge, type Tone } from "./ui/badge";

export const APP_STATUS: Record<ApplicationStatus, [string, Tone]> = {
  PENDING_VERIFICATION: ["Doğrulanmadı", "neutral"],
  SUBMITTED: ["Değerlendirmede", "info"],
  ACCEPTED: ["Kabul", "pine"],
  WAITLISTED: ["Yedek", "kraft"],
  REJECTED: ["Ret", "accent"],
  WITHDRAWN: ["Geri çekildi", "neutral"],
};
export const LIST_LABEL: Record<SelectionList, string> = { PRINCIPAL: "Asil", RESERVE: "Yedek", NONE: "—" };

export function AppStatusBadge({ status }: { status: ApplicationStatus }) {
  const [t, tone] = APP_STATUS[status];
  return <Badge tone={tone}>{t}</Badge>;
}
