/** Bütçe ve yerleşim hesapları: veritabanına dokunmayan saf fonksiyonlar. Tutarlar kuruş cinsinden tam sayıdır. */

export type BudgetTypeT = "INCOME" | "EXPENSE";
export type BudgetSourceT = "SPONSOR" | "PAYOUT" | "MEAL";
export type RowStatus = "ACTUAL" | "PENDING";

export type LedgerRow = {
  id: string;
  date: Date | null;
  type: BudgetTypeT;
  categoryId: string;
  description: string;
  cents: number;
  /** ACTUAL: gerçekleşti · PENDING: bekleniyor (tahsil edilmemiş destek, onaylanmamış hakediş, kesinleşmemiş ikram) */
  status: RowStatus;
  origin: "MANUAL" | BudgetSourceT;
  documentNo?: string | null;
  sponsorId?: string | null;
  note?: string;
};

export type CategoryInput = { id: string; name: string; type: BudgetTypeT; source: BudgetSourceT | null; plannedCents: number };
export type CategoryReport = CategoryInput & { actual: number; pending: number; remaining: number; over: boolean };
export type Totals = { planned: number; actual: number; pending: number; remaining: number };

/** Etkinlik maliyet raporu. Bütün toplamlar aynı hareket listesinden çıkar; bir tutar iki yerde sayılamaz. */
export function costReport(categories: CategoryInput[], rows: LedgerRow[], participants: number) {
  const list: CategoryReport[] = categories.map((c) => {
    const mine = rows.filter((r) => r.categoryId === c.id);
    const sum = (s: RowStatus) => mine.filter((r) => r.status === s).reduce((a, r) => a + r.cents, 0);
    const actual = sum("ACTUAL"), pending = sum("PENDING");
    const left = c.plannedCents - actual - pending;
    // Gelirde plan aşımı eksik sayılmaz; giderde eksi değer aşımı gösterir
    return { ...c, actual, pending, remaining: c.type === "INCOME" ? Math.max(0, left) : left, over: c.type === "EXPENSE" && c.plannedCents > 0 && actual + pending > c.plannedCents };
  });
  const total = (t: BudgetTypeT): Totals =>
    list.filter((c) => c.type === t).reduce((a, c) => ({ planned: a.planned + c.plannedCents, actual: a.actual + c.actual, pending: a.pending + c.pending, remaining: a.remaining + c.remaining }), { planned: 0, actual: 0, pending: 0, remaining: 0 });
  const income = total("INCOME"), expense = total("EXPENSE");
  return {
    categories: list, income, expense, participants,
    balance: income.actual - expense.actual,
    forecast: income.actual + income.pending - expense.actual - expense.pending,
    perParticipant: participants ? Math.round((expense.actual + expense.pending) / participants) : null,
  };
}

/**
 * Yersiz takımları boş alanlara dağıtır: önce kalabalık takımlar, her biri sığdığı en dar alana.
 * Sığmayan takımlar "left" içinde döner; mevcut yerleşime dokunulmaz.
 */
export function placeTeams(teams: { id: string; size: number }[], areas: { id: string; free: number }[]) {
  const free = new Map(areas.map((a) => [a.id, a.free]));
  const placed: { teamId: string; workspaceId: string }[] = [];
  const left: string[] = [];
  for (const t of [...teams].sort((a, b) => b.size - a.size)) {
    const spot = [...free].filter(([, f]) => f >= t.size).sort((a, b) => a[1] - b[1])[0];
    if (!spot) { left.push(t.id); continue; }
    free.set(spot[0], spot[1] - t.size);
    placed.push({ teamId: t.id, workspaceId: spot[0] });
  }
  return { placed, left };
}
