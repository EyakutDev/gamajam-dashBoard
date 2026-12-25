import type { SponsorCategory } from "@prisma/client";

export const SPONSOR_LABEL: Record<SponsorCategory, string> = { MAIN: "Ana sponsor", GOLD: "Altın", SILVER: "Gümüş", SUPPORTER: "Destekçi", MEDIA: "Medya" };
