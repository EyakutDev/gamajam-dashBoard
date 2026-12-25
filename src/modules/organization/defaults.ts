import type { BudgetSource, BudgetType, EquipmentKind, TaskStatus } from "@prisma/client";

/** Yeni etkinliğin bütçe kategorileri. source taşıyanların satırları otomatik gelir; adları değişebilir, silinemezler. */
export const DEFAULT_CATEGORIES: { type: BudgetType; name: string; source: BudgetSource | null; order: number }[] = [
  { type: "INCOME", name: "Sponsorluk", source: "SPONSOR", order: 1 },
  { type: "INCOME", name: "Üniversite desteği", source: null, order: 2 },
  { type: "INCOME", name: "Diğer gelir", source: null, order: 3 },
  { type: "EXPENSE", name: "Eğitmen ve asistan ücretleri", source: "PAYOUT", order: 1 },
  { type: "EXPENSE", name: "Yemek ve ikram", source: "MEAL", order: 2 },
  { type: "EXPENSE", name: "Ekipman", source: null, order: 3 },
  { type: "EXPENSE", name: "Ödüller", source: null, order: 4 },
  { type: "EXPENSE", name: "Baskı ve tanıtım", source: null, order: 5 },
  { type: "EXPENSE", name: "Ulaşım", source: null, order: 6 },
  { type: "EXPENSE", name: "Diğer gider", source: null, order: 7 },
];

export const TYPE_LABEL: Record<BudgetType, string> = { INCOME: "Gelir", EXPENSE: "Gider" };
export const SOURCE_HINT: Record<BudgetSource, string> = {
  SPONSOR: "Sponsor tahsilatlarından otomatik",
  PAYOUT: "Hakedişlerden otomatik",
  MEAL: "Yemek planından otomatik",
};
export const EQUIPMENT_LABEL: Record<EquipmentKind, string> = { COMPUTER: "Bilgisayar", PERIPHERAL: "Çevre birimi", AV: "Ses ve görüntü", NETWORK: "Ağ ve elektrik", OTHER: "Diğer" };
export const TASK_LABEL: Record<TaskStatus, string> = { TODO: "Yapılacak", DOING: "Yapılıyor", DONE: "Bitti" };
export const MEAL_LABEL = { BREAKFAST: "Kahvaltı", LUNCH: "Öğle yemeği", DINNER: "Akşam yemeği", SNACK: "İkram", NIGHT: "Gece atıştırması" } as const;
export const mealLabel = (k: string) => MEAL_LABEL[k as keyof typeof MEAL_LABEL] ?? k;
