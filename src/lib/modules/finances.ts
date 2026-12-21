import type { MarketState, FinanceBudgetItem, FinanceBudgetState, FinanceIncome, FinanceItem, FinancePeriod } from "@/lib/types";

export const EXPENSE_CATEGORIES = [
  "Comida",
  "Transporte",
  "Parqueadero",
  "Entretenimiento",
  "Ropa",
  "Salud",
  "Viaje",
  "Hogar",
  "Servicios",
  "Educación",
  "Mascotas",
  "Otros",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const OTHER_CATEGORY: ExpenseCategory = "Otros";

export function normalizeExpenseCategory(value?: string): ExpenseCategory {
  const match = EXPENSE_CATEGORIES.find(
    (category) => category.toLowerCase() === (value ?? "").trim().toLowerCase(),
  );
  return match ?? OTHER_CATEGORY;
}

export type MiscCategorySlice = {
  category: ExpenseCategory;
  amount: number;
  percent: number;
};

export function summarizeMiscByCategory(period: FinancePeriod): {
  total: number;
  slices: MiscCategorySlice[];
} {
  const totals = new Map<ExpenseCategory, number>();
  for (const expense of period.miscExpenses) {
    const category = normalizeExpenseCategory(expense.category);
    totals.set(category, (totals.get(category) ?? 0) + expense.amount);
  }
  const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
  const slices = [...totals.entries()]
    .map(([category, amount]) => ({
      category,
      amount,
      percent: total === 0 ? 0 : amount / total,
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  return { total, slices };
}

export function parseCopAmount(amount: string) {
  return Number(amount.replaceAll(".", "").replaceAll("$", "").trim());
}

export function getPendingFinanceItems(items: FinanceItem[]) {
  return items.filter((item) => item.status.toLowerCase() === "pendiente");
}

export function calculateFinanceObligations(items: FinanceItem[]) {
  const total = items.reduce((sum, item) => sum + parseCopAmount(item.amount), 0);
  const pending = getPendingFinanceItems(items).reduce(
    (sum, item) => sum + parseCopAmount(item.amount),
    0,
  );

  return {
    total,
    pending,
    scheduled: total - pending,
  };
}

function toIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function clampCutoffDay(day: number) {
  return Math.min(Math.max(Math.trunc(day) || 1, 1), 31);
}

function addMonths(date: Date, months: number) {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const maxDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(date.getUTCDate(), maxDay));
  return next;
}

function dateFromParts(year: number, month: number, preferredDay: number) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(preferredDay, lastDay)));
}

export function getFinancePeriodRange(cutoffDay: number, referenceIsoDate: string) {
  const cutoff = clampCutoffDay(cutoffDay);
  const reference = new Date(`${referenceIsoDate}T12:00:00Z`);
  const referenceDay = reference.getUTCDate();
  const startMonthOffset = referenceDay >= cutoff ? 0 : -1;
  const start = dateFromParts(reference.getUTCFullYear(), reference.getUTCMonth() + startMonthOffset, cutoff);
  const nextStart = addMonths(start, 1);
  const end = new Date(nextStart);
  end.setUTCDate(end.getUTCDate() - 1);

  return {
    id: `period-${toIsoDate(start)}`,
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
  };
}

export function getFinancePeriodRangeFromStart(startIsoDate: string) {
  const start = new Date(`${startIsoDate}T12:00:00Z`);
  const nextStart = addMonths(start, 1);
  const end = new Date(nextStart);
  end.setUTCDate(end.getUTCDate() - 1);

  return {
    id: `period-${toIsoDate(start)}`,
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
  };
}

export function getMiscExpensesTotal(period: FinancePeriod) {
  return period.miscExpenses.reduce((sum, expense) => sum + expense.amount, 0);
}

export function summarizeMiscFlags(period: FinancePeriod) {
  let weekendTotal = 0;
  let owedTotal = 0;
  for (const expense of period.miscExpenses) {
    if (expense.weekend) weekendTotal += expense.amount;
    if (expense.owed) owedTotal += expense.amount;
  }
  const total = getMiscExpensesTotal(period);
  return {
    total,
    weekendTotal,
    weekdayTotal: total - weekendTotal,
    weekendPercent: total === 0 ? 0 : weekendTotal / total,
    owedTotal,
  };
}

/** Id for the read-only fixed expense derived from the shared market budget. */
export const MARKET_BUDGET_ITEM_ID = "market-budget";

/** Builds the read-only fixed expense shown in the market responsible's finances. */
export function deriveMarketBudgetItem(marketBudget: number): FinanceBudgetItem | null {
  if (!Number.isInteger(marketBudget) || marketBudget <= 0) return null;
  return { id: MARKET_BUDGET_ITEM_ID, concept: "Mercado", amount: marketBudget, fixed: true, status: "pending" };
}

export function summarizeBudgetItem(item: FinanceBudgetItem) {
  const consumed = item.consumptions === undefined
    ? (item.status === "paid" ? item.amount : 0)
    : item.consumptions.reduce((sum, entry) => sum + entry.amount, 0);
  return { consumed, remaining: Math.max(item.amount - consumed, 0), excess: Math.max(consumed - item.amount, 0), committed: Math.max(item.amount, consumed) };
}

export function summarizeFinanceIncomes(incomes: FinanceIncome[]) {
  const total = incomes.reduce((sum, income) => sum + income.amount, 0);
  const pending = incomes.reduce((sum, income) => sum + (income.status === "pending" ? income.amount : 0), 0);
  return { total, pending, received: total - pending };
}

export function withBudgetConsumptions(item: FinanceBudgetItem, consumptions: NonNullable<FinanceBudgetItem["consumptions"]>): FinanceBudgetItem {
  const next = { ...item, consumptions };
  return { ...next, status: summarizeBudgetItem(next).remaining === 0 ? "paid" : "pending" };
}

export function calculateFinancePeriodSummary(period: FinancePeriod) {
  const miscTotal = getMiscExpensesTotal(period);
  const budgetedTotal = period.items.reduce((sum, item) => sum + summarizeBudgetItem(item).committed, 0);
  const totalPayments = budgetedTotal + miscTotal;
  const itemsPaid = period.items.reduce((sum, item) => sum + summarizeBudgetItem(item).consumed, 0);
  // Misc expenses are money already spent, so they count as paid, not pending.
  const paid = itemsPaid + miscTotal;
  const base = period.incomes.reduce((sum, income) => sum + income.amount, 0);

  return {
    base,
    budgetedTotal,
    miscTotal,
    totalPayments,
    paid,
    pending: totalPayments - paid,
    available: base - totalPayments,
  };
}

export function createNextFinancePeriod(previousPeriod: FinancePeriod) {
  const start = addMonths(new Date(`${previousPeriod.startDate}T12:00:00Z`), 1);
  const end = addMonths(new Date(`${previousPeriod.endDate}T12:00:00Z`), 1);
  const fixedItems: FinanceBudgetItem[] = previousPeriod.items
    .filter((item) => item.fixed)
    .map((item) => ({
      ...item,
      id: `item-${toIsoDate(start)}-${item.id}`,
      status: "pending",
      consumptions: item.consumptions === undefined ? undefined : [],
    }));

  return {
    id: `period-${toIsoDate(start)}`,
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
    incomes: [],
    items: fixedItems,
    miscExpenses: [],
  };
}

export function upsertFinancePeriod(state: FinanceBudgetState, period: FinancePeriod) {
  const exists = state.periods.some((item) => item.id === period.id);

  return {
    ...state,
    activePeriodId: period.id,
    periods: exists
      ? state.periods.map((item) => (item.id === period.id ? period : item))
      : [...state.periods, period].sort((a, b) => a.startDate.localeCompare(b.startDate)),
  };
}

export function ensureFinancePeriods(state: FinanceBudgetState, referenceIsoDate: string) {
  const targetRange = getFinancePeriodRange(state.settings.cutoffDay, referenceIsoDate);
  const periods = [...state.periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const existingTarget = periods.find((period) => period.id === targetRange.id);
  let latestPeriod = periods.at(-1);
  let generatedCount = 0;

  if (!latestPeriod) {
    return { state, generatedCount };
  }

  while (latestPeriod.startDate < targetRange.startDate) {
    const nextPeriod = createNextFinancePeriod(latestPeriod);
    periods.push(nextPeriod);
    latestPeriod = nextPeriod;
    generatedCount += 1;
  }

  const storedActive = periods.find((period) => period.id === state.activePeriodId);
  const activePeriod =
    existingTarget ??
    periods.find((period) => period.id === targetRange.id) ??
    storedActive ??
    latestPeriod;
  const hasNextPeriod = periods.some((period) => period.startDate > activePeriod.startDate);

  if (!hasNextPeriod) {
    periods.push(createNextFinancePeriod(activePeriod));
    generatedCount += 1;
  }

  return {
    state: {
      ...state,
      activePeriodId: activePeriod.id,
      periods: periods.sort((a, b) => a.startDate.localeCompare(b.startDate)),
    },
    generatedCount,
  };
}

export function assignedMarketExpense(market: MarketState, userId: string, period: FinancePeriod) {
  if (!userId || market.responsibleId !== userId) return null;
  const purchases = [...(market.history ?? []).flatMap(entry => entry.purchases), ...market.purchases]
    .filter(p => p.date >= period.startDate && p.date <= period.endDate);
  const item = deriveMarketBudgetItem(market.budget || purchases.reduce((sum, p) => sum + p.amount, 0));
  return item ? withBudgetConsumptions(item, purchases) : null;
}
