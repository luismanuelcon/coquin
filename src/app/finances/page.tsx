"use client";

import Link from "next/link";

import {
  Banknote,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  ReceiptText,
  Settings,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { PeriodCloseNotice } from "@/components/ui/period-close-notice";
import { carryRecurring, closeFinancePeriod, dayBefore, nextCutoff } from "@/lib/modules/period-close";
import { AppChrome } from "@/components/layout/app-chrome";
import { PageHeading } from "@/components/ui/page-heading";
import { SwipeDeleteRow } from "@/components/ui/swipe-delete-row";
import { DatePicker } from "@/components/ui/date-picker";
import { CategoryDonut } from "@/components/ui/category-donut";
import { MiscWeekendChart } from "@/components/ui/misc-weekend-chart";
import { BudgetConsumptions } from "@/components/finances/budget-consumptions";
import { FinanceIncomes } from "@/components/finances/finance-incomes";
import { MoneyInput } from "@/components/ui/money-input";
import { useModule, useAppData } from "@/components/data/data-provider";
import { celebrate } from "@/lib/ui/celebrate";
import { getColombiaTodayIso } from "@/lib/date";
import { useScrollIntoViewOnOpen } from "@/lib/hooks/use-scroll-into-view-on-open";
import {
  calculateFinancePeriodSummary,
  summarizeBudgetItem,
  summarizeFinanceIncomes,
  withBudgetConsumptions,
  assignedMarketExpense,
  MARKET_BUDGET_ITEM_ID,
  EXPENSE_CATEGORIES,
  getFinancePeriodRangeFromStart,
  summarizeMiscByCategory,
  summarizeMiscFlags,
  upsertFinancePeriod,
} from "@/lib/modules/finances";
import type {
  FinanceBudgetItem,
  FinanceMiscExpense,
  FinancePaymentStatus,
} from "@/lib/types";

const moneyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const dateFormatter = {
  format(date: Date) {
    const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    return `${String(date.getDate()).padStart(2, "0")} ${months[date.getMonth()]} ${date.getFullYear()}`;
  },
};

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatDate(date: string) {
  return dateFormatter.format(new Date(`${date}T12:00:00`));
}

type BudgetForm = {
  concept: string;
  amount: string;
  fixed: boolean;
  status: FinancePaymentStatus;
  note: string;
};

function emptyBudgetForm(): BudgetForm {
  return { concept: "", amount: "", fixed: true, status: "pending", note: "" };
}

function emptyMiscForm() {
  return { date: getColombiaTodayIso(), concept: "", amount: "", category: "", note: "", weekend: false, owed: false };
}

const INPUT =
  "h-11 min-w-0 rounded-2xl border border-transparent bg-surface-container-lowest px-3 text-sm font-semibold text-on-surface outline-none placeholder:text-outline focus:border-primary-container";

export default function FinancesPage() {
  const [storedBudget, setBudgetState] = useModule("finances");
  const [market] = useModule("market");
  const { userId } = useAppData();
  const budgetState = storedBudget;
  const [budgetForm, setBudgetForm] = useState(emptyBudgetForm);
  const [miscForm, setMiscForm] = useState(emptyMiscForm());
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingMiscId, setEditingMiscId] = useState<string | null>(null);
  const [openConsumptionId, setOpenConsumptionId] = useState<string | null>(null);
  const [budgetFormOpen, setBudgetFormOpen] = useState(false);
  const [miscDetailOpen, setMiscDetailOpen] = useState(false);
  const [miscChartOpen, setMiscChartOpen] = useState(false);
  const [miscFormOpen, setMiscFormOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [summarySettingsForm, setSummarySettingsForm] = useState({ cutoffDay: "", startDate: "" });
  const [feedback, setFeedback] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("quick") === "misc") {
      setMiscFormOpen(true);
      window.history.replaceState(null, "", "/finances");
    }
  });

  const activePeriod = useMemo(
    () => budgetState.periods.find((period) => period.id === budgetState.activePeriodId) ?? budgetState.periods[0],
    [budgetState],
  );
  const previous = budgetState.periods.find(p => p.endDate === dayBefore(activePeriod.startDate));
  const restored = previous ? carryRecurring(previous, activePeriod) : activePeriod;
  const missing = restored.items.length - activePeriod.items.length;
  const marketItem = useMemo(
    () => assignedMarketExpense(market, userId, activePeriod),
    [market, userId, activePeriod],
  );
  const summaryPeriod = useMemo(
    () => (marketItem ? { ...activePeriod, items: [marketItem, ...activePeriod.items] } : activePeriod),
    [activePeriod, marketItem],
  );
  const displayItems = useMemo(
    () => (marketItem ? [marketItem, ...activePeriod.items] : activePeriod.items),
    [activePeriod.items, marketItem],
  );
  const summary = useMemo(() => calculateFinancePeriodSummary(summaryPeriod), [summaryPeriod]);
  const miscSummary = useMemo(() => summarizeMiscByCategory(activePeriod), [activePeriod]);
  const miscFlags = useMemo(() => summarizeMiscFlags(activePeriod), [activePeriod]);
  const incomeSummary = summarizeFinanceIncomes(activePeriod.incomes);
  const paidPercent = summary.totalPayments === 0 ? 0 : Math.round((summary.paid / summary.totalPayments) * 100);

  useScrollIntoViewOnOpen(budgetFormOpen, "finance-budget-form");
  useScrollIntoViewOnOpen(miscFormOpen, "finance-misc-form");
  useScrollIntoViewOnOpen(settingsOpen, "finance-settings-form");

  useEffect(() => {
    setSummarySettingsForm({
      cutoffDay: String(budgetState.settings.cutoffDay),
      startDate: activePeriod.startDate,
    });
  }, [activePeriod.id, activePeriod.startDate, budgetState.settings.cutoffDay]);

  async function updateActivePeriod(nextPeriod: typeof activePeriod) {
    return setBudgetState(upsertFinancePeriod(budgetState, nextPeriod));
  }

  function showFeedback(message: string) {
    setFeedback(message);
    window.setTimeout(() => setFeedback(""), 2600);
  }

  async function handleBudgetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(budgetForm.amount);
    if (!budgetForm.concept.trim() || amount <= 0) {
      setFormError("Agrega el nombre del gasto y un valor mayor a cero.");
      return;
    }
    const item: FinanceBudgetItem = {
      consumptions: activePeriod.items.find(item => item.id === editingBudgetId)?.consumptions,
      id: editingBudgetId ?? newId("item"),
      concept: budgetForm.concept.trim(),
      amount,
      fixed: budgetForm.fixed,
      status: budgetForm.status,
      note: budgetForm.note.trim() || undefined,
    };
    if (item.consumptions !== undefined) {
      item.status = summarizeBudgetItem(item).remaining === 0 ? "paid" : "pending";
    }
    if (
      !(await updateActivePeriod({
        ...activePeriod,
        items: editingBudgetId
          ? activePeriod.items.map((current) => (current.id === editingBudgetId ? item : current))
          : [item, ...activePeriod.items],
      }))
    )
      return;
    setBudgetForm(emptyBudgetForm());
    setEditingBudgetId(null);
    setBudgetFormOpen(false);
    setFormError("");
    celebrate();
    showFeedback(editingBudgetId ? "Gasto actualizado" : "Gasto creado");
  }

  async function handleMiscSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(miscForm.amount);
    if (!miscForm.date || !miscForm.concept.trim() || amount <= 0) {
      setFormError("Agrega fecha, concepto y valor mayor a cero.");
      return;
    }
    const expense: FinanceMiscExpense = {
      id: editingMiscId ?? newId("misc"),
      date: miscForm.date,
      concept: miscForm.concept.trim(),
      amount,
      category: miscForm.category.trim() || undefined,
      note: miscForm.note.trim() || undefined,
      weekend: miscForm.weekend || undefined,
      owed: miscForm.owed || undefined,
    };
    if (
      !(await updateActivePeriod({
        ...activePeriod,
        miscExpenses: editingMiscId
          ? activePeriod.miscExpenses.map((current) => (current.id === editingMiscId ? expense : current))
          : [expense, ...activePeriod.miscExpenses],
      }))
    )
      return;
    setMiscForm(emptyMiscForm());
    setEditingMiscId(null);
    setMiscFormOpen(false);
    setFormError("");
    celebrate();
    showFeedback(editingMiscId ? "Gasto actualizado" : "Gasto varios registrado");
    setMiscDetailOpen(true);
  }

  async function handleSummarySettingsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cutoffDay = Math.min(Math.max(Number(summarySettingsForm.cutoffDay) || 1, 1), 31);
    if (!summarySettingsForm.startDate) {
      setFormError("Agrega una fecha válida.");
      return;
    }
    const range = getFinancePeriodRangeFromStart(summarySettingsForm.startDate);
    if (range.id !== activePeriod.id && budgetState.periods.some(period => period.id === range.id)) {
      setFormError("Ya existe un período con esa fecha de inicio. Elige otra fecha para conservar su historial.");
      return;
    }
    const updatedPeriod = {
      ...activePeriod,
      id: range.id,
      startDate: range.startDate,
      endDate: dayBefore(nextCutoff(range.startDate, cutoffDay)),
    };
    if (
      !(await setBudgetState((current) => ({
        ...current,
        settings: { ...current.settings, cutoffDay },
        activePeriodId: updatedPeriod.id,
        periods: current.periods
          .filter((period) => period.id !== activePeriod.id && period.id !== updatedPeriod.id)
          .concat(updatedPeriod)
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      })))
    )
      return;
    setMiscForm(emptyMiscForm());
    setSettingsOpen(false);
    setFormError("");
    celebrate();
    showFeedback("Resumen actualizado");
  }

  async function deleteBudgetItem(item: FinanceBudgetItem) {
    if (!window.confirm(`Eliminar ${item.concept}?`)) return;
    if (!(await updateActivePeriod({ ...activePeriod, items: activePeriod.items.filter((current) => current.id !== item.id) }))) return;
    if (editingBudgetId === item.id) {
      setEditingBudgetId(null);
      setBudgetForm(emptyBudgetForm());
      setBudgetFormOpen(false);
    }
    showFeedback("Gasto eliminado");
  }

  async function deleteMiscExpense(expense: FinanceMiscExpense) {
    if (!window.confirm(`Eliminar gasto ${expense.concept}?`)) return;
    if (!(await updateActivePeriod({ ...activePeriod, miscExpenses: activePeriod.miscExpenses.filter((current) => current.id !== expense.id) }))) return;
    if (editingMiscId === expense.id) {
      setEditingMiscId(null);
      setMiscForm(emptyMiscForm());
      setMiscFormOpen(false);
    }
    showFeedback("Gasto eliminado");
  }

  const metrics = [
    { label: "Saldo en cuenta", value: incomeSummary.received - summary.paid, icon: Wallet, color: "var(--secondary)" },
    { label: "Mercado", value: marketItem ? summarizeBudgetItem(marketItem).committed : 0, icon: ShoppingCart, color: "var(--primary)" },
    { label: "Ingresos", value: summary.base, icon: Banknote, color: "var(--primary)" },
    { label: "Comprometido", value: summary.totalPayments, icon: ReceiptText, color: "var(--tertiary)" },
    { label: "Ejecutado", value: summary.paid, icon: CheckCircle2, color: "var(--secondary)" },
    { label: "Pendiente", value: summary.pending, icon: CircleAlert, color: "var(--primary)" },
  ];

  return (
    <AppChrome>
      <div className="page-stack">
        <PageHeading
          tone="finances"
          eyebrow="Mis finanzas"
          title="Liquidez del período"
          subtitle="Ingresos, compromisos y ahorro"
          badge="Período en curso"
        />

        <PeriodCloseNotice key={`close-${activePeriod.id}`} moduleName="Finanzas" endDate={activePeriod.endDate} onClose={async () => {
          if (!(await setBudgetState(current => closeFinancePeriod(current, getColombiaTodayIso())))) return false;
          setBudgetFormOpen(false); setMiscFormOpen(false); setSettingsOpen(false);
          setEditingBudgetId(null); setEditingMiscId(null); setBudgetForm(emptyBudgetForm()); setMiscForm(emptyMiscForm());
          return true;
        }} />
        <section className={`card-elevated${settingsOpen ? " overflow-visible" : ""}`} aria-label="Resumen del período">
          <span
            className="glow-blob"
            style={{ top: -48, right: -32, width: 128, height: 128, background: "rgb(255 107 151 / 15%)" }}
          />
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-secondary">
                {formatDate(activePeriod.startDate)} – {formatDate(activePeriod.endDate)}
              </p>
              <p className="mt-1 text-[12px] font-semibold text-on-surface-variant">
                {summary.available < 0 ? "Déficit del período" : "Disponible del período"}
              </p>
              <p className="mt-0.5 break-words text-[30px] font-black leading-9 tracking-tight text-on-surface">
                {moneyFormatter.format(summary.available)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingMiscId(null);
                  setMiscForm(emptyMiscForm());
                  setMiscFormOpen(true);
                }}
                className="expense-cta"
                aria-label="Registrar gasto varios"
              >
                <Wallet aria-hidden="true" size={18} strokeWidth={2.4} />
                <span>Gasto</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen((current) => !current)}
                className="icon-fab icon-fab--ghost icon-fab--sm"
                aria-label="Configurar resumen financiero"
                aria-expanded={settingsOpen}
              >
                <Settings aria-hidden="true" size={18} strokeWidth={2.4} />
              </button>
            </div>
          </div>

          <div className="relative z-10 mt-3 flex items-center gap-2 rounded-xl bg-surface-container-lowest/60 px-3 py-2">
            <span className="grid size-6 place-items-center rounded-full bg-[rgb(255_185_85_/_20%)] text-secondary">
              <TrendingUp size={14} aria-hidden="true" />
            </span>
            <span className="text-xs font-bold text-secondary">{paidPercent}%</span>
            <span className="text-[11px] font-semibold text-on-surface-variant">del compromiso pagado o consumido</span>
          </div>

          <div className="relative z-10 mt-3 grid grid-cols-2 gap-2">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <div key={metric.label} className="min-w-0 rounded-xl bg-surface-container p-3">
                  <div className="flex min-w-0 items-center justify-between">
                    <span className="grid size-7 place-items-center rounded-lg bg-surface-container-high" style={{ color: metric.color }}>
                      <Icon aria-hidden="true" size={16} strokeWidth={2.4} />
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">{metric.label}</span>
                  </div>
                  <p className="mt-2 truncate text-[15px] font-bold text-on-surface">{moneyFormatter.format(metric.value)}</p>
                </div>
              );
            })}
          </div>

          <p className="relative z-10 mt-2 text-xs text-on-surface-variant">Saldo en cuenta estimado del período: ingresos recibidos menos gastos ejecutados. {marketItem ? `Mercado incluye ${moneyFormatter.format(summarizeBudgetItem(marketItem).consumed)} en compras y ${moneyFormatter.format(summarizeBudgetItem(marketItem).remaining)} en reserva.` : "Mercado se descuenta solo a la persona encargada."} Pendiente incluye pagos por hacer y dinero reservado para próximos consumos.</p>

          {incomeSummary.pending > 0 ? <p className="relative z-10 mt-2 rounded-xl bg-surface-container p-3 text-xs text-on-surface-variant">El disponible es presupuestado: incluye {moneyFormatter.format(incomeSummary.pending)} pendientes por recibir. Ingresos recibidos: {moneyFormatter.format(incomeSummary.received)}.</p> : null}
          {settingsOpen ? (
            <form id="finance-settings-form" className="relative z-10 mt-4 rounded-xl bg-surface-container p-3" onSubmit={handleSummarySettingsSubmit}>
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[minmax(0,1fr)_96px]">
                <label className="field">
                  <span>Día de corte</span>
                  <div className="input-shell input-shell--muted">
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={summarySettingsForm.cutoffDay}
                      onChange={(event) => setSummarySettingsForm((current) => ({ ...current, cutoffDay: event.target.value }))}
                    />
                  </div>
                </label>
              </div>
              <label className="field mt-2">
                <span>Inicio período</span>
                <DatePicker
                  value={summarySettingsForm.startDate}
                  onChange={(iso) => setSummarySettingsForm((current) => ({ ...current, startDate: iso }))}
                  tone="finances"
                  ariaLabel="Inicio del período"
                  triggerClassName={`${INPUT} w-full text-left`}
                />
              </label>
              <p className="mt-2 text-xs text-on-surface-variant">El corte inicia el siguiente período, con cierre confirmado por ti. Es independiente de Mercado; en meses cortos se usa el último día.</p>
              <button type="submit" className="cta-pill mt-3">
                Guardar resumen
              </button>
            </form>
          ) : null}
        </section>

        <Link href="/history?module=finances" className="flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-surface-container px-4 text-sm font-bold text-secondary focus-visible:outline-2 focus-visible:outline-primary">
          Ver históricos de Finanzas<ChevronRight size={18} aria-hidden="true" />
        </Link>

        <FinanceIncomes
          key={`incomes-${activePeriod.id}`}
          incomes={activePeriod.incomes}
          onSave={(incomes) => updateActivePeriod({ ...activePeriod, incomes })}
        />

        {miscFormOpen ? (
          <section id="finance-misc-form" className="card-surface overflow-visible p-3">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="section-title">Registrar gasto</h2>
              <span className="pill pill--secondary">Gastos varios</span>
            </div>
            <form className="flex flex-col gap-2" onSubmit={handleMiscSubmit}>
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[120px_minmax(0,1fr)]">
                <DatePicker
                  value={miscForm.date}
                  onChange={(iso) => setMiscForm((current) => ({ ...current, date: iso }))}
                  tone="finances"
                  ariaLabel="Fecha del gasto"
                  triggerClassName={`${INPUT} text-left`}
                />
                <input
                  value={miscForm.concept}
                  onChange={(event) => setMiscForm((current) => ({ ...current, concept: event.target.value }))}
                  placeholder="Café, parqueadero..."
                  className={INPUT}
                  aria-label="Concepto del gasto"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[minmax(0,1fr)_120px]">
                <select
                  value={miscForm.category}
                  onChange={(event) => setMiscForm((current) => ({ ...current, category: event.target.value }))}
                  className={`${INPUT} appearance-none`}
                  aria-label="Categoría del gasto"
                >
                  <option value="">Categoría</option>
                  {EXPENSE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <MoneyInput
                  value={miscForm.amount}
                  onChange={(raw) => setMiscForm((current) => ({ ...current, amount: raw }))}
                  placeholder="Valor"
                  className={INPUT}
                  ariaLabel="Valor del gasto"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="misc-check">
                  <input
                    type="checkbox"
                    checked={miscForm.weekend}
                    onChange={(event) => setMiscForm((current) => ({ ...current, weekend: event.target.checked }))}
                  />
                  <span>Fin de semana</span>
                </label>
                <label className="misc-check">
                  <input
                    type="checkbox"
                    checked={miscForm.owed}
                    onChange={(event) => setMiscForm((current) => ({ ...current, owed: event.target.checked }))}
                  />
                  <span>Me deben</span>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[minmax(0,1fr)_120px]">
                <button type="submit" className="cta-pill">
                  {editingMiscId ? "Guardar gasto" : "Registrar gasto"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMiscFormOpen(false);
                    setEditingMiscId(null);
                    setMiscForm(emptyMiscForm());
                  }}
                  className="cta-ghost"
                >
                  Cerrar
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {formError ? <p className="toast toast--error">{formError}</p> : null}
        {feedback ? (
          <p className="toast" aria-live="polite">{feedback}</p>
        ) : null}

        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="section-title">Gastos mensuales</h2>
              <span className="pill">{displayItems.length} activos</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingBudgetId(null);
                setBudgetForm(emptyBudgetForm());
                setBudgetFormOpen((current) => !current);
              }}
              className="icon-fab icon-fab--sm"
              aria-label="Agregar gasto"
              aria-expanded={budgetFormOpen}
            >
              <Plus aria-hidden="true" size={18} strokeWidth={2.6} />
            </button>
          </div>

          {missing > 0 && (
            <button type="button" className="cta-ghost min-h-11" onClick={async () => {
              const names = restored.items.slice(activePeriod.items.length).map(item => item.concept);
              if (!window.confirm(`¿Recuperar como pendientes estos gastos del período anterior?\n${names.join(", ")}`)) return;
              if (await updateActivePeriod(restored)) showFeedback("Gastos recurrentes recuperados");
            }}>
              Recuperar recurrentes del período anterior ({missing})
            </button>
          )}
          {budgetFormOpen ? (
            <form id="finance-budget-form" className="card-surface flex flex-col gap-2 p-3" onSubmit={handleBudgetSubmit}>
              <input
                value={budgetForm.concept}
                onChange={(event) => setBudgetForm((current) => ({ ...current, concept: event.target.value }))}
                placeholder="Arriendo, seguro, colegio..."
                className={`${INPUT} w-full`}
                aria-label="Nombre del gasto mensual"
              />
              <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[minmax(0,1fr)_130px]">
                <MoneyInput
                  value={budgetForm.amount}
                  onChange={(raw) => setBudgetForm((current) => ({ ...current, amount: raw }))}
                  placeholder="Valor"
                  className={INPUT}
                  ariaLabel="Valor presupuestado"
                />
                <div className="input-shell">
                  <select
                    disabled={activePeriod.items.find(item => item.id === editingBudgetId)?.consumptions !== undefined}
                    value={budgetForm.status}
                    onChange={(event) => setBudgetForm((current) => ({ ...current, status: event.target.value as FinancePaymentStatus }))}
                    aria-label="Estado de pago"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="paid">Pagado</option>
                  </select>
                </div>
              </div>
              <label className="input-shell input-shell--muted gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={budgetForm.fixed}
                  onChange={(event) => setBudgetForm((current) => ({ ...current, fixed: event.target.checked }))}
                  className="size-5 accent-primary-container"
                  style={{ minHeight: "auto", flex: "none" }}
                />
                Recurrente · repetir cada mes
              </label>
              <button type="submit" className="cta-pill mt-1">
                {editingBudgetId ? "Guardar gasto" : "Crear gasto"}
              </button>
            </form>
          ) : null}

          <div className="flex flex-col gap-1.5">
            {displayItems.length === 0 ? (
              <p className="rounded-2xl bg-surface-container p-4 text-sm font-semibold text-on-surface-variant">
                Sin gastos presupuestados.
              </p>
            ) : null}
            {displayItems.map((item) => {
              const totals = summarizeBudgetItem(item);
              if (item.id === MARKET_BUDGET_ITEM_ID) {
                return (
                  <Link
                    key={item.id}
                    href="/market"
                    className="flex items-center gap-2 rounded-2xl bg-surface-container px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-container-high text-secondary">
                      <ShoppingCart size={17} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold text-on-surface">{item.concept}</h3>
                      <p className="truncate text-[11px] font-semibold text-on-surface-variant">Recurrente · viene de Mercado</p>
                    </div>
                    <span className="shrink-0 text-[13px] font-bold tabular-nums text-on-surface">{moneyFormatter.format(totals.committed)}</span>
                    <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-on-surface-variant" />
                  </Link>
                );
              }
              return (
              <div key={item.id}>
              <SwipeDeleteRow deleteLabel={`Eliminar ${item.concept}`} onDelete={() => deleteBudgetItem(item)}>
                <div className={`flex items-center gap-2 bg-surface-container px-3 py-2.5 ${openConsumptionId === item.id ? "rounded-t-2xl" : "rounded-2xl"}`}>
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-container-high"
                    style={{ color: item.status === "paid" ? "var(--secondary)" : "var(--primary)" }}
                  >
                    <ReceiptText size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[14px] font-bold text-on-surface">{item.concept}</h3>
                    <p className="truncate text-[11px] font-semibold text-on-surface-variant">
                      {item.fixed ? "Recurrente" : "Ocasional"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="text-[13px] font-bold tabular-nums text-on-surface">{moneyFormatter.format(item.amount)}</span>
                    {item.consumptions !== undefined ? (
                      <span
                        className="text-[10px] font-bold tabular-nums"
                        style={{ color: totals.excess > 0 ? "var(--primary)" : "var(--secondary)" }}
                      >
                        {totals.excess > 0
                          ? `Excedido ${moneyFormatter.format(totals.excess)}`
                          : totals.remaining > 0
                            ? `Reservado ${moneyFormatter.format(totals.remaining)}`
                            : "Consumido"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const status = item.status === "paid" ? "pending" : "paid";
                          await updateActivePeriod({
                            ...activePeriod,
                            items: activePeriod.items.map((current) => (current.id === item.id ? { ...current, status } : current)),
                          });
                        }}
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={
                          item.status === "paid"
                            ? { background: "rgb(255 185 85 / 15%)", color: "var(--secondary)" }
                            : { background: "rgb(255 107 151 / 15%)", color: "var(--primary)" }
                        }
                        aria-label={`Marcar ${item.concept} como ${item.status === "paid" ? "pendiente" : "pagado"}`}
                      >
                        {item.status === "paid" ? "Pagado" : "Por pagar"}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetForm({
                        concept: item.concept,
                        amount: String(item.amount),
                        fixed: item.fixed,
                        status: item.status,
                        note: item.note ?? "",
                      });
                      setEditingBudgetId(item.id);
                      setBudgetFormOpen(true);
                    }}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
                    aria-label={`Editar ${item.concept}`}
                  >
                    <Pencil aria-hidden="true" size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenConsumptionId((current) => (current === item.id ? null : item.id))}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-on-surface-variant hover:text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
                    aria-expanded={openConsumptionId === item.id}
                    aria-label={`${openConsumptionId === item.id ? "Ocultar" : "Ver"} consumos de ${item.concept}`}
                  >
                    <ChevronDown aria-hidden="true" size={16} className={`transition-transform motion-reduce:transition-none ${openConsumptionId === item.id ? "rotate-180" : ""}`} />
                  </button>
                </div>
              </SwipeDeleteRow>
              {openConsumptionId === item.id ? (
                <BudgetConsumptions key={`${activePeriod.id}-${item.id}`} item={item} onSave={consumptions => updateActivePeriod({ ...activePeriod, items: activePeriod.items.map(current => current.id === item.id ? withBudgetConsumptions(current, consumptions) : current) })} />
              ) : null}
              </div>
              );
            })}
          </div>

          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => setMiscDetailOpen((current) => !current)}
              className="card-surface flex flex-1 items-start justify-between gap-3 p-3 text-left"
              aria-expanded={miscDetailOpen}
              aria-controls="gastos-varios"
            >
              <div className="min-w-0">
                <h3 className="truncate text-[14px] font-bold text-on-surface">Gastos varios</h3>
                <p className="mt-0.5 text-[11px] font-semibold text-on-surface-variant">
                  Variable · {activePeriod.miscExpenses.length} movimientos
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="whitespace-nowrap text-[14px] font-bold text-secondary">{moneyFormatter.format(summary.miscTotal)}</span>
                <ChevronRight aria-hidden="true" className={`text-secondary ${miscDetailOpen ? "rotate-90" : ""}`} size={18} />
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMiscChartOpen((current) => !current)}
              className="icon-fab icon-fab--ghost shrink-0 self-stretch !h-auto"
              aria-label={miscChartOpen ? "Ocultar resumen por categoría" : "Ver resumen por categoría"}
              aria-expanded={miscChartOpen}
              aria-controls="gastos-varios-chart"
            >
              {miscChartOpen ? (
                <EyeOff aria-hidden="true" size={20} strokeWidth={2.2} />
              ) : (
                <Eye aria-hidden="true" size={20} strokeWidth={2.2} />
              )}
            </button>
          </div>

          {miscChartOpen ? (
            <div id="gastos-varios-chart" className="flex flex-col gap-2">
              <CategoryDonut
                total={miscSummary.total}
                slices={miscSummary.slices}
                formatAmount={(amount) => moneyFormatter.format(amount)}
              />
              <MiscWeekendChart
                weekendTotal={miscFlags.weekendTotal}
                weekdayTotal={miscFlags.weekdayTotal}
                weekendPercent={miscFlags.weekendPercent}
                owedTotal={miscFlags.owedTotal}
                formatAmount={(amount) => moneyFormatter.format(amount)}
              />
            </div>
          ) : null}

          {miscDetailOpen ? (
            <div id="gastos-varios" className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditingMiscId(null);
                  setMiscForm(emptyMiscForm());
                  setMiscFormOpen(true);
                }}
                className="expense-cta expense-cta--block"
              >
                <Wallet aria-hidden="true" size={18} strokeWidth={2.4} />
                <span>Agregar gasto</span>
              </button>
              {activePeriod.miscExpenses.length === 0 ? (
                <p className="rounded-2xl bg-surface-container p-4 text-sm font-semibold text-on-surface-variant">
                  Sin gastos varios en este período.
                </p>
              ) : null}
              {activePeriod.miscExpenses.map((expense) => (
                <SwipeDeleteRow key={expense.id} deleteLabel={`Eliminar ${expense.concept}`} onDelete={() => deleteMiscExpense(expense)}>
                  <div className="flex items-center gap-2.5 rounded-2xl bg-surface-container-low px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold text-on-surface">{expense.concept}</h3>
                      <p className="truncate text-[11px] font-semibold text-on-surface-variant">
                        {formatDate(expense.date)}{expense.category ? ` · ${expense.category}` : ""}{expense.weekend ? " · Finde" : ""}{expense.owed ? " · Me deben" : ""}
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-[14px] font-bold text-secondary">
                      {moneyFormatter.format(expense.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMiscForm({
                          date: expense.date,
                          concept: expense.concept,
                          amount: String(expense.amount),
                          category: expense.category ?? "",
                          note: expense.note ?? "",
                          weekend: expense.weekend ?? false,
                          owed: expense.owed ?? false,
                        });
                        setEditingMiscId(expense.id);
                        setMiscFormOpen(true);
                      }}
                      className="row-tool !h-11 !w-11 shrink-0"
                      aria-label={`Editar ${expense.concept}`}
                    >
                      <Pencil aria-hidden="true" size={15} />
                    </button>
                  </div>
                </SwipeDeleteRow>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </AppChrome>
  );
}
