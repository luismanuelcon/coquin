import type { FinanceBudgetState, FinancePeriod, MarketState } from "@/lib/types";

function boundary(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
}
export function nextCutoff(start: string, day: number) {
  const date = new Date(`${start}T12:00:00Z`);
  const same = boundary(date.getUTCFullYear(), date.getUTCMonth(), day);
  return same > start ? same : boundary(date.getUTCFullYear(), date.getUTCMonth() + 1, day);
}
export function dayBefore(date: string) {
  return new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
}
export function dayAfter(date: string) {
  return new Date(Date.parse(`${date}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
}
export function marketPeriod(state: MarketState, today: string) {
  if (state.period) return state.period;
  // Preserve legacy purchases in one open period, without silently discarding history.
  const first = state.purchases.map(p => p.date).sort()[0] ?? today;
  const startDate = `${first.slice(0, 7)}-01`;
  return { startDate, endDate: dayBefore(nextCutoff(startDate, state.cutoffDay ?? 1)) };
}
export function closeMarketPeriod(state: MarketState, today: string): MarketState {
  const period = marketPeriod(state, today);
  if (today <= period.endDate) return state;
  const startDate = dayAfter(period.endDate);
  return { ...state, cutoffDay: state.cutoffDay ?? 1,
    history: [...(state.history ?? []), { ...period, id: `market-${period.startDate}`, budget: state.budget, purchases: state.purchases }],
    purchases: [], period: { startDate, endDate: dayBefore(nextCutoff(startDate, state.cutoffDay ?? 1)) } };
}
export function closeFinancePeriod(state: FinanceBudgetState, today: string): FinanceBudgetState {
  const active = state.periods.find(p => p.id === state.activePeriodId)!;
  if (today <= active.endDate) return state;
  const startDate = dayAfter(active.endDate);
  const id = `period-${startDate}`;
  const existing = state.periods.find(p => p.id === id);
  const target = existing ?? { id, startDate, endDate: dayBefore(nextCutoff(startDate, state.settings.cutoffDay)),
    incomes: [], miscExpenses: [], items: [] };
  const next = carryRecurring(active, target);
  return { ...state, activePeriodId: id, periods: existing
    ? state.periods.map(period => period.id === id ? next : period)
    : [...state.periods, next] };
}

export function carryRecurring(previous: FinancePeriod, target: FinancePeriod): FinancePeriod {
  const unmatched = target.items.slice();
  const items = target.items.slice();
  for (const item of previous.items.filter(i => i.fixed)) {
    const name = item.concept.trim().toLowerCase();
    const match = unmatched.findIndex(i => i.fixed && i.concept.trim().toLowerCase() === name);
    if (match >= 0) {
      unmatched.splice(match, 1);
      continue;
    }
    let id = `fixed-${target.startDate}-${items.length}`;
    while (items.some(i => i.id === id)) id += "-";
    items.push({ ...item, id, status: "pending", consumptions: item.consumptions ? [] : undefined });
  }
  return { ...target, items };
}
