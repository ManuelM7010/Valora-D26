import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useValora } from '../../context/ValoraContext';
import {
  buildDailyCashFlow,
  getEffectiveAccountOpeningDate,
  getLiquidityDeltaCents,
} from '../../engine';
import { TRANSACTION_STATUS_LABELS, TRANSACTION_TYPE_LABELS } from '../../types/domain';
import { compareISO, formatDateDMY, formatShortDM, getTodayISO, toISODate } from '../../utils/date';
import { formatMoney, monthLabelEs } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

type KpiModalType = 'opening' | 'income' | 'expense' | 'closing' | null;

type FlowDetailRow = {
  id: string;
  date: string;
  concept: string;
  subtitle: string;
  isRealized: boolean;
  amountCents: number;
};

export const CashFlowView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    openQuickCreate,
    currencySymbol,
    theme,
    privacyMode,
  } = useValora();

  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [onlyActivityDays, setOnlyActivityDays] = useState(false);
  const [activeKpiModal, setActiveKpiModal] = useState<KpiModalType>(null);
  const dayRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const flow = useMemo(
    () =>
      buildDailyCashFlow(
        selectedYear,
        selectedMonth,
        data.accounts,
        data.transactions,
        data.settings?.liquidityStartDate,
        data.commitments,
        data.commitmentPayments,
        [],
        data.creditCards
      ),
    [
      selectedYear,
      selectedMonth,
      data.accounts,
      data.transactions,
      data.settings?.liquidityStartDate,
      data.commitments,
      data.commitmentPayments,
      data.creditCards,
    ]
  );

  const chartData = useMemo(
    () =>
      flow.points.map((p) => ({
        label: p.label,
        date: p.date,
        real: p.realBalanceCents / 100,
        proyectado: p.projectedBalanceCents / 100,
        cardPaymentsCents: (p.plannedCardPayments ?? []).reduce(
          (sum, cp) => sum + cp.projectedAmountCents,
          0
        ),
        cardPaymentsCount: (p.plannedCardPayments ?? []).length,
      })),
    [flow.points]
  );

  const visiblePoints = useMemo(
    () =>
      onlyActivityDays
        ? flow.points.filter(
            (p) =>
              p.transactions.length > 0 ||
              (p.plannedCommitments?.length ?? 0) > 0 ||
              (p.plannedCardPayments?.length ?? 0) > 0
          )
        : flow.points,
    [flow.points, onlyActivityDays]
  );

  const { prevMonthLabel, nextMonthLabel, monthFirstDay } = useMemo(() => {
    const prevYear = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
    const prevMonth = selectedMonth === 1 ? 12 : selectedMonth - 1;
    const nextYear = selectedMonth === 12 ? selectedYear + 1 : selectedYear;
    const nextMonth = selectedMonth === 12 ? 1 : selectedMonth + 1;
    return {
      prevMonthLabel: monthLabelEs(prevYear, prevMonth),
      nextMonthLabel: monthLabelEs(nextYear, nextMonth),
      monthFirstDay: toISODate(selectedYear, selectedMonth, 1),
    };
  }, [selectedYear, selectedMonth]);

  const minPoint = useMemo(() => {
    if (flow.points.length === 0) return null;
    let lowest = flow.points[0];
    for (const pt of flow.points) {
      if (pt.projectedBalanceCents < lowest.projectedBalanceCents) {
        lowest = pt;
      }
    }
    return lowest;
  }, [flow.points]);

  const openingBreakdown = useMemo(() => {
    const accountsBeforeMonth = data.accounts
      .filter((a) => a.isActive)
      .map((a) => ({
        id: a.id,
        name: a.name,
        effectiveOpen: getEffectiveAccountOpeningDate(a),
        initialBalanceCents: a.initialBalanceCents,
      }))
      .filter((a) => a.effectiveOpen && compareISO(a.effectiveOpen, monthFirstDay) < 0);

    const accountsInitialSum = accountsBeforeMonth.reduce((sum, a) => sum + a.initialBalanceCents, 0);
    const priorNetFlowCents = flow.openingBalanceCents - accountsInitialSum;
    return {
      accountsBeforeMonth,
      accountsInitialSum,
      priorNetFlowCents,
    };
  }, [data.accounts, monthFirstDay, flow.openingBalanceCents]);

  const { incomeRows, expenseRows } = useMemo(() => {
    const inc: FlowDetailRow[] = [];
    const exp: FlowDetailRow[] = [];

    for (const pt of flow.points) {
      for (const tx of pt.transactions) {
        const delta = getLiquidityDeltaCents(tx);
        if (delta === 0) continue; // Excluye gasto_desde_ahorro, transferencias y cargos TDC
        const isRealized = tx.status === 'realizado';
        const row: FlowDetailRow = {
          id: tx.id,
          date: pt.date,
          concept: tx.concept,
          subtitle: `${TRANSACTION_TYPE_LABELS[tx.type]} · ${isRealized ? 'Realizado' : 'Planificado'}`,
          isRealized,
          amountCents: Math.abs(delta),
        };
        if (delta > 0) inc.push(row);
        else exp.push(row);
      }

      for (const item of pt.plannedCommitments ?? []) {
        exp.push({
          id: `cmt-${item.commitmentId}-${item.periodMonth}`,
          date: pt.date,
          concept: item.title,
          subtitle: `${item.routingLabel} · Planificado${
            item.installmentNumber && item.totalInstallments
              ? ` · Cuota ${item.installmentNumber}/${item.totalInstallments}`
              : ''
          }`,
          isRealized: false,
          amountCents: item.amountCents,
        });
      }

      for (const cp of pt.plannedCardPayments ?? []) {
        exp.push({
          id: `tdc-${cp.cardId}-${cp.periodMonth}`,
          date: pt.date,
          concept: `Pago ${cp.cardName}`,
          subtitle: `Pago TDC · Ciclo ${cp.cycleKey}${cp.isPartial ? ' · Remanente' : ''} · Planificado`,
          isRealized: false,
          amountCents: cp.projectedAmountCents,
        });
      }
    }

    return { incomeRows: inc, expenseRows: exp };
  }, [flow.points]);

  const isDark = theme === 'dark';
  const todayIso = getTodayISO();
  const todayPoint = useMemo(
    () => flow.points.find((p) => p.date === todayIso) ?? null,
    [flow.points, todayIso]
  );
  const totalVarianceCents = flow.closingProjectedBalanceCents - flow.closingRealBalanceCents;
  const totalIncomeProjectedCents = flow.totalRealIncomeCents + flow.totalPlannedIncomeCents;
  const totalExpenseProjectedCents = flow.totalRealExpenseCents + flow.totalPlannedExpenseCents;

  const minBalanceCents = minPoint?.projectedBalanceCents ?? flow.minProjectedBalanceCents;
  const isOverdraftFloor = minBalanceCents < 0 || flow.overdraftDaysCount > 0;
  const isCautionFloor = !isOverdraftFloor && (minBalanceCents === 0 || minBalanceCents < 10000);
  const isContinuousClosing = flow.closingProjectedBalanceCents >= 0;

  const handleJumpToDay = (dateIso: string | undefined) => {
    if (!dateIso) return;
    setOnlyActivityDays(false);
    setExpandedDate(dateIso);
    requestAnimationFrame(() => {
      setTimeout(() => {
        dayRowRefs.current[dateIso]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    });
  };

  return (
    <div className="space-y-6">
      {/* 5 Horizontal KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {/* 1. Saldo inicial (día 1) */}
        <article className="rounded-2xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/55 dark:bg-sky-950/25 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wallet className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <p className="text-[11px] font-semibold text-sky-900 dark:text-sky-200 truncate">
                Saldo inicial (día 1)
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-sky-100/90 dark:bg-sky-900/60 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300">
              Mes anterior
            </span>
          </div>

          <div>
            <p className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-50 tabular-nums">
              <MoneyText cents={flow.openingBalanceCents} />
            </p>
            <p className="mt-1 text-[11px] text-sky-800/75 dark:text-sky-300/75 truncate">
              Arrastre de {prevMonthLabel}
            </p>
          </div>

          <div className="pt-2 border-t border-sky-200/60 dark:border-sky-900/40 flex items-center justify-between text-[11px]">
            <span className="text-sky-800/70 dark:text-sky-300/70 truncate">
              {openingBreakdown.accountsBeforeMonth.length} cta(s) activa(s)
            </span>
            <button
              type="button"
              onClick={() => setActiveKpiModal('opening')}
              className="shrink-0 font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
            >
              Detalle
            </button>
          </div>
        </article>

        {/* 2. Ingresos del mes */}
        <article className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/55 dark:bg-emerald-950/25 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                Ingresos del mes
              </p>
            </div>
          </div>

          <div>
            <p className="font-display text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              <MoneyText cents={totalIncomeProjectedCents} showSign />
            </p>
            <p className="mt-1 text-[11px] text-emerald-900/75 dark:text-emerald-300/80 font-mono tabular-nums truncate">
              R: <MoneyText cents={flow.totalRealIncomeCents} /> · P:{' '}
              <MoneyText cents={flow.totalPlannedIncomeCents} />
            </p>
          </div>

          <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40 flex items-center justify-between text-[11px]">
            <span className="text-emerald-800/70 dark:text-emerald-300/70 truncate">
              {incomeRows.length} movimiento(s)
            </span>
            <button
              type="button"
              onClick={() => setActiveKpiModal('income')}
              className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
            >
              Ver
            </button>
          </div>
        </article>

        {/* 3. Gastos & obligaciones */}
        <article className="rounded-2xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/55 dark:bg-rose-950/25 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ArrowDownRight className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              <p className="text-[11px] font-semibold text-rose-900 dark:text-rose-200 truncate">
                Gastos &amp; obligaciones
              </p>
            </div>
          </div>

          <div>
            <p className="font-display text-xl font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              <MoneyText cents={-totalExpenseProjectedCents} showSign />
            </p>
            <p className="mt-1 text-[11px] text-rose-900/75 dark:text-rose-300/80 font-mono tabular-nums truncate">
              R: <MoneyText cents={flow.totalRealExpenseCents} /> · P:{' '}
              <MoneyText cents={flow.totalPlannedExpenseCents} />
            </p>
          </div>

          <div className="pt-2 border-t border-rose-200/60 dark:border-rose-900/40 flex items-center justify-between text-[11px]">
            <span className="text-rose-800/70 dark:text-rose-300/70 truncate">
              {expenseRows.length} partida(s)
            </span>
            <button
              type="button"
              onClick={() => setActiveKpiModal('expense')}
              className="shrink-0 font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
            >
              Ver
            </button>
          </div>
        </article>

        {/* 4. Saldo final estimado */}
        <article className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-semibold text-indigo-950 dark:text-indigo-200 truncate">
              Saldo final estimado
            </p>
            <span
              className={`shrink-0 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                isContinuousClosing
                  ? 'bg-indigo-100/90 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                  : 'bg-red-100/90 dark:bg-red-900/60 text-red-700 dark:text-red-300'
              }`}
            >
              {isContinuousClosing ? (
                <>
                  Continuo <Check className="w-2.5 h-2.5" />
                </>
              ) : (
                'Déficit'
              )}
            </span>
          </div>

          <div>
            <p
              className={`font-display text-xl font-semibold tabular-nums ${
                flow.closingProjectedBalanceCents < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-zinc-900 dark:text-zinc-50'
              }`}
            >
              <MoneyText cents={flow.closingProjectedBalanceCents} />
            </p>
            <p className="mt-1 text-[11px] text-indigo-900/75 dark:text-indigo-300/75 truncate">
              Apertura de {nextMonthLabel}
            </p>
          </div>

          <div className="pt-2 border-t border-indigo-200/60 dark:border-indigo-900/40 flex items-center justify-between text-[11px]">
            <span className="text-indigo-800/70 dark:text-indigo-300/70 font-mono tabular-nums truncate">
              Var: <MoneyText cents={totalVarianceCents} showSign />
            </span>
            <button
              type="button"
              onClick={() => setActiveKpiModal('closing')}
              className="shrink-0 font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
            >
              Detalle
            </button>
          </div>
        </article>

        {/* 5. Menor liquidez */}
        <article
          className={`rounded-2xl border p-4 flex flex-col justify-between gap-2.5 sm:col-span-2 lg:col-span-1 ${
            isOverdraftFloor
              ? 'border-red-300/80 dark:border-red-900/70 bg-red-50/60 dark:bg-red-950/30'
              : isCautionFloor
                ? 'border-amber-300/80 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25'
                : 'border-teal-200/80 dark:border-teal-900/60 bg-teal-50/55 dark:bg-teal-950/25'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {isOverdraftFloor || isCautionFloor ? (
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOverdraftFloor
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
              )}
              <p
                className={`text-[11px] font-semibold truncate ${
                  isOverdraftFloor
                    ? 'text-red-900 dark:text-red-200'
                    : isCautionFloor
                      ? 'text-amber-900 dark:text-amber-200'
                      : 'text-teal-900 dark:text-teal-200'
                }`}
              >
                Menor liquidez
              </p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                isOverdraftFloor
                  ? 'bg-red-100/90 dark:bg-red-900/60 text-red-700 dark:text-red-300'
                  : isCautionFloor
                    ? 'bg-amber-100/90 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                    : 'bg-teal-100/90 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300'
              }`}
            >
              {isOverdraftFloor ? 'Sobregiro' : isCautionFloor ? 'Alerta baja' : 'Suelo seguro'}
            </span>
          </div>

          <div>
            <p
              className={`font-display text-xl font-semibold tabular-nums ${
                isOverdraftFloor
                  ? 'text-red-600 dark:text-red-400'
                  : isCautionFloor
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-teal-800 dark:text-teal-300'
              }`}
            >
              <MoneyText cents={minBalanceCents} />
            </p>
            <p
              className={`mt-1 text-[11px] flex items-center gap-1 truncate ${
                isOverdraftFloor
                  ? 'text-red-800/80 dark:text-red-300/80'
                  : isCautionFloor
                    ? 'text-amber-900/75 dark:text-amber-300/80'
                    : 'text-teal-900/75 dark:text-teal-300/75'
              }`}
            >
              <CalendarDays className="w-3 h-3 shrink-0" />
              {minPoint ? `Día ${minPoint.dayNumber} · ${minPoint.label}` : 'Sin datos'}
            </p>
          </div>

          <div
            className={`pt-2 border-t flex items-center justify-between text-[11px] ${
              isOverdraftFloor
                ? 'border-red-200/70 dark:border-red-900/50'
                : isCautionFloor
                  ? 'border-amber-200/70 dark:border-amber-900/50'
                  : 'border-teal-200/70 dark:border-teal-900/40'
            }`}
          >
            <span
              className={`truncate ${
                isOverdraftFloor
                  ? 'text-red-800/75 dark:text-red-300/75'
                  : isCautionFloor
                    ? 'text-amber-800/75 dark:text-amber-300/75'
                    : 'text-teal-800/75 dark:text-teal-300/75'
              }`}
            >
              {flow.overdraftDaysCount > 0
                ? `${flow.overdraftDaysCount} día(s) neg.`
                : 'Sin sobregiros'}
            </span>
            <button
              type="button"
              disabled={!minPoint}
              onClick={() => handleJumpToDay(minPoint?.date)}
              className={`shrink-0 font-semibold hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isOverdraftFloor
                  ? 'text-red-700 dark:text-red-300'
                  : isCautionFloor
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-teal-700 dark:text-teal-300'
              }`}
            >
              Ver día
            </button>
          </div>
        </article>
      </div>

      {flow.overdraftDaysCount > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
          <span>
            Se detectan <strong>{flow.overdraftDaysCount}</strong> día(s) con liquidez negativa en{' '}
            {monthLabelEs(selectedYear, selectedMonth)}. El punto más bajo proyectado es{' '}
            <MoneyText cents={minBalanceCents} className="font-semibold" />.
          </span>
        </div>
      )}

      {/* Main Chart */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-base font-semibold">Curva diaria de liquidez</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Línea sólida: saldo real contabilizado · Línea punteada: saldo proyectado incluyendo planificados.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openQuickCreate({ status: 'planificado' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Planificar movimiento
          </button>
        </div>

        <div className={`h-72 w-full ${privacyMode ? 'privacy-blur' : ''}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="cfRealGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isDark ? '#2dd4bf' : '#0f766e'} stopOpacity={0.2} />
                  <stop offset="100%" stopColor={isDark ? '#2dd4bf' : '#0f766e'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#27272a' : '#e4e4e7'} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#71717a' }}
                tickLine={false}
                axisLine={false}
                minTickGap={16}
              />
              <YAxis
                tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#71717a' }}
                tickLine={false}
                axisLine={false}
                width={64}
                tickFormatter={(v) => formatMoney(Math.round(Number(v) * 100), { symbol: currencySymbol, compact: true })}
              />
              <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 4" strokeOpacity={0.7} />
              {todayPoint && (
                <ReferenceLine
                  x={formatShortDM(todayIso)}
                  stroke={isDark ? '#38bdf8' : '#0284c7'}
                  strokeDasharray="3 3"
                  strokeOpacity={0.85}
                  label={{
                    value: 'Hoy',
                    position: 'top',
                    fill: isDark ? '#7dd3fc' : '#0369a1',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              {minPoint && minPoint.date !== todayIso && (
                <ReferenceLine
                  x={minPoint.label}
                  stroke={minBalanceCents < 0 ? '#dc2626' : '#d97706'}
                  strokeDasharray="3 3"
                  strokeOpacity={0.75}
                  label={{
                    value: `Mín D${minPoint.dayNumber}`,
                    position: 'insideTopRight',
                    fill: minBalanceCents < 0 ? (isDark ? '#fca5a5' : '#b91c1c') : isDark ? '#fcd34d' : '#b45309',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as {
                    date: string;
                    real: number;
                    proyectado: number;
                    cardPaymentsCents: number;
                    cardPaymentsCount: number;
                  };
                  return (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs shadow-sm space-y-1">
                      <p className="font-mono font-medium text-zinc-700 dark:text-zinc-200">
                        {formatDateDMY(row.date || String(label))}
                      </p>
                      <p className="flex items-center justify-between gap-4">
                        <span className="text-zinc-500">Real</span>
                        <span className="font-mono font-medium text-teal-700 dark:text-teal-400">
                          {formatMoney(Math.round(row.real * 100), { symbol: currencySymbol })}
                        </span>
                      </p>
                      <p className="flex items-center justify-between gap-4">
                        <span className="text-zinc-500">Proyectado</span>
                        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                          {formatMoney(Math.round(row.proyectado * 100), { symbol: currencySymbol })}
                        </span>
                      </p>
                      {row.cardPaymentsCents > 0 && (
                        <p className="flex items-center justify-between gap-4 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                          <span className="text-indigo-600 dark:text-indigo-400">
                            Pago TDC ({row.cardPaymentsCount})
                          </span>
                          <span className="font-mono font-medium text-indigo-600 dark:text-indigo-400">
                            {formatMoney(-row.cardPaymentsCents, { symbol: currencySymbol, showSign: true })}
                          </span>
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="proyectado"
                stroke={isDark ? '#a1a1aa' : '#71717a'}
                strokeWidth={1.75}
                strokeDasharray="4 4"
                fill="none"
                dot={false}
              />
              <Area
                type="monotone"
                dataKey="real"
                stroke={isDark ? '#2dd4bf' : '#0f766e'}
                strokeWidth={2.2}
                fill="url(#cfRealGrad)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Daily Table */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <h2 className="font-display text-base font-semibold">Detalle día a día</h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
              {todayPoint && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-200 dark:bg-sky-700 border border-sky-400/70" />
                  Hoy
                </span>
              )}
              {minPoint && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 dark:bg-amber-700 border border-amber-400/70" />
                  Menor liquidez
                </span>
              )}
              {flow.overdraftDaysCount > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-r from-red-300 to-rose-100 dark:from-red-700 dark:to-rose-950 border border-red-400/60" />
                  Negativo
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/70">
            <button
              type="button"
              onClick={() => setOnlyActivityDays(false)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                !onlyActivityDays
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Todos los días
            </button>
            <button
              type="button"
              onClick={() => setOnlyActivityDays(true)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                onlyActivityDays
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Solo con movimientos
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pl-5 pr-3">Fecha</th>
                <th className="py-2.5 px-3 text-right">Ingresos reales</th>
                <th className="py-2.5 px-3 text-right">Egresos reales</th>
                <th className="py-2.5 px-3 text-right hidden md:table-cell">Planificado neto</th>
                <th className="py-2.5 px-3 text-right">Saldo real</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Saldo proyectado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
              {visiblePoints.map((pt) => {
                const isExpanded = expandedDate === pt.date;
                const isToday = pt.date === todayIso;
                const isMinDay = minPoint?.date === pt.date;
                const isNegative = pt.isOverdraftProjected || pt.isOverdraftReal;
                const plannedNet = pt.plannedIncomeCents - pt.plannedExpenseCents;
                const plannedCommitments = pt.plannedCommitments ?? [];
                const plannedCardPayments = pt.plannedCardPayments ?? [];
                const hasTx =
                  pt.transactions.length > 0 ||
                  plannedCommitments.length > 0 ||
                  plannedCardPayments.length > 0;
                const rowBgClass = isNegative
                  ? 'bg-gradient-to-r from-red-100/75 via-rose-50/55 to-transparent dark:from-red-950/50 dark:via-rose-950/25 dark:to-transparent'
                  : isToday
                    ? 'bg-gradient-to-r from-sky-100/80 via-sky-50/50 to-transparent dark:from-sky-950/50 dark:via-sky-950/25 dark:to-transparent'
                    : isMinDay
                      ? 'bg-gradient-to-r from-amber-100/70 via-amber-50/45 to-transparent dark:from-amber-950/40 dark:via-amber-950/20 dark:to-transparent'
                      : '';
                return (
                  <React.Fragment key={pt.date}>
                    <tr
                      ref={(el) => {
                        dayRowRefs.current[pt.date] = el;
                      }}
                      onClick={() => hasTx && setExpandedDate(isExpanded ? null : pt.date)}
                      className={`h-10 transition-colors ${
                        hasTx ? 'cursor-pointer hover:brightness-97 dark:hover:brightness-110' : ''
                      } ${rowBgClass} ${
                        !isNegative && !isToday && !isMinDay && hasTx
                          ? 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                          : ''
                      } ${isMinDay && isExpanded ? 'ring-1 ring-inset ring-amber-400/50 dark:ring-amber-500/40' : ''}`}
                    >
                      <td className="pl-5 pr-3 font-mono whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {hasTx ? (
                            isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                            )
                          ) : (
                            <span className="w-3.5 inline-block" />
                          )}
                          <span className={isToday ? 'font-semibold text-sky-900 dark:text-sky-200' : ''}>
                            {formatDateDMY(pt.date)}
                          </span>
                          {isToday && (
                            <span className="rounded-full bg-sky-600 dark:bg-sky-500 px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-white">
                              Hoy
                            </span>
                          )}
                          {isMinDay && (
                            <span
                              className={`rounded-full px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none ${
                                isNegative
                                  ? 'bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300'
                                  : 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              Menor liquidez
                            </span>
                          )}
                          {isNegative && (
                            <span className="text-[11px] font-sans font-medium text-red-600 dark:text-red-400">
                              · Sobregiro
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 text-right">
                        {pt.realIncomeCents > 0 ? (
                          <MoneyText cents={pt.realIncomeCents} showSign className="text-teal-700 dark:text-teal-400" />
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 text-right">
                        {pt.realExpenseCents > 0 ? (
                          <MoneyText cents={-pt.realExpenseCents} />
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 text-right hidden md:table-cell">
                        {plannedNet !== 0 ? (
                          <MoneyText cents={plannedNet} showSign className="text-zinc-500 dark:text-zinc-400" />
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="px-3 text-right">
                        <MoneyText
                          cents={pt.realBalanceCents}
                          className={pt.isOverdraftReal ? 'text-red-600 dark:text-red-400 font-semibold' : ''}
                        />
                      </td>
                      <td className="pl-3 pr-5 text-right font-medium">
                        <MoneyText
                          cents={pt.projectedBalanceCents}
                          className={pt.isOverdraftProjected ? 'text-red-600 dark:text-red-400 font-semibold' : ''}
                        />
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-zinc-50/70 dark:bg-zinc-950/60">
                        <td colSpan={6} className="px-8 py-3">
                          <div className="space-y-1.5">
                            {pt.transactions.map((tx) => {
                              const delta = getLiquidityDeltaCents(tx);
                              const isRealized = tx.status === 'realizado';
                              return (
                                <div key={tx.id} className="flex items-center justify-between gap-4 text-xs py-1">
                                  <div className="min-w-0 truncate">
                                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                      {tx.concept}
                                    </span>
                                    <span
                                      className={
                                        isRealized
                                          ? 'text-teal-700 dark:text-teal-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                      }
                                    >
                                      {' '}· {isRealized ? 'Realizado' : 'Planificado'}
                                    </span>
                                    <span className="text-zinc-500 dark:text-zinc-400">
                                      {' '}· {TRANSACTION_TYPE_LABELS[tx.type]} · {TRANSACTION_STATUS_LABELS[tx.status]}
                                    </span>
                                  </div>
                                  <MoneyText
                                    cents={delta}
                                    showSign
                                    className={
                                      delta > 0
                                        ? 'text-teal-700 dark:text-teal-400'
                                        : delta < 0
                                          ? 'text-zinc-900 dark:text-zinc-100'
                                          : 'text-zinc-400'
                                    }
                                  />
                                </div>
                              );
                            })}
                            {plannedCommitments.map((item) => (
                              <div
                                key={`${item.commitmentId}-${item.periodMonth}`}
                                className="flex items-center justify-between gap-4 text-xs py-1"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                    {item.title}
                                  </span>
                                  <span className="text-amber-600 dark:text-amber-400">
                                    {' '}· Planificado
                                  </span>
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    {' '}· {item.routingLabel}
                                    {item.installmentNumber && item.totalInstallments
                                      ? ` · Cuota ${item.installmentNumber}/${item.totalInstallments}`
                                      : ''}
                                  </span>
                                </div>
                                <MoneyText
                                  cents={-item.amountCents}
                                  showSign
                                  className="text-zinc-500 dark:text-zinc-400"
                                />
                              </div>
                            ))}
                            {plannedCardPayments.map((cp) => (
                              <div
                                key={`${cp.cardId}-${cp.periodMonth}`}
                                className="flex items-center justify-between gap-4 text-xs py-1"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                    Pago {cp.cardName}
                                  </span>
                                  <span className="text-indigo-600 dark:text-indigo-400">
                                    {' '}· Planificado · Pago TDC
                                  </span>
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    {' '}· Ciclo {cp.cycleKey}
                                    {cp.isPartial ? ' · Remanente' : ''}
                                  </span>
                                </div>
                                <MoneyText
                                  cents={-cp.projectedAmountCents}
                                  showSign
                                  className="text-indigo-600 dark:text-indigo-400 font-medium"
                                />
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {visiblePoints.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-zinc-500">
                    No hay días con movimientos registrados en este mes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* KPI Detail Modals */}
      <Modal
        open={activeKpiModal === 'opening'}
        onClose={() => setActiveKpiModal(null)}
        title="Detalle de saldo inicial"
        subtitle={`Arrastre efectivo al día 1 de ${monthLabelEs(selectedYear, selectedMonth)}.`}
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {openingBreakdown.accountsBeforeMonth.length === 0 ? (
              <p className="px-4 py-3 text-zinc-500">
                Ninguna cuenta activa tiene fecha de apertura efectiva anterior a este mes.
              </p>
            ) : (
              openingBreakdown.accountsBeforeMonth.map((acc) => (
                <div key={acc.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{acc.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      Apertura efectiva: {acc.effectiveOpen ? formatDateDMY(acc.effectiveOpen) : '—'}
                    </p>
                  </div>
                  <MoneyText cents={acc.initialBalanceCents} className="font-mono font-medium shrink-0" />
                </div>
              ))
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 p-4 border border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Saldo inicial de cuentas abiertas</span>
              <MoneyText cents={openingBreakdown.accountsInitialSum} className="font-mono" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Movimientos netos previos ({prevMonthLabel} y ant.)</span>
              <MoneyText cents={openingBreakdown.priorNetFlowCents} showSign className="font-mono" />
            </div>
            {flow.rpcOpeningCents !== flow.openingBalanceCents && (
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">Base RPC de referencia</span>
                <MoneyText cents={flow.rpcOpeningCents} className="font-mono text-zinc-600 dark:text-zinc-300" />
              </div>
            )}
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between font-semibold">
              <span>Saldo inicial (día 1)</span>
              <MoneyText cents={flow.openingBalanceCents} className="font-mono text-sky-700 dark:text-sky-400" />
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={activeKpiModal === 'income'}
        onClose={() => setActiveKpiModal(null)}
        title="Ingresos del mes"
        subtitle={`${monthLabelEs(selectedYear, selectedMonth)} · Realizado y planificado en liquidez.`}
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
              <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">Realizado (R)</p>
              <p className="mt-1 font-display text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <MoneyText cents={flow.totalRealIncomeCents} showSign />
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 p-3">
              <p className="text-[11px] text-zinc-500">Planificado (P)</p>
              <p className="mt-1 font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                <MoneyText cents={flow.totalPlannedIncomeCents} showSign />
              </p>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {incomeRows.length === 0 ? (
              <p className="py-6 text-center text-zinc-500">Sin ingresos registrados en este mes.</p>
            ) : (
              incomeRows.map((row) => (
                <div key={row.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{row.concept}</p>
                    <p className="text-[11px] text-zinc-500">
                      {formatDateDMY(row.date)} · {row.subtitle}
                    </p>
                  </div>
                  <MoneyText
                    cents={row.amountCents}
                    showSign
                    className={`font-mono font-medium shrink-0 ${
                      row.isRealized
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={activeKpiModal === 'expense'}
        onClose={() => setActiveKpiModal(null)}
        title="Gastos & obligaciones del mes"
        subtitle={`${monthLabelEs(selectedYear, selectedMonth)} · Excluye gasto desde ahorro para evitar doble conteo.`}
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 p-3">
              <p className="text-[11px] text-rose-800/80 dark:text-rose-300/80">Realizado (R)</p>
              <p className="mt-1 font-display text-base font-semibold text-rose-700 dark:text-rose-400">
                <MoneyText cents={-flow.totalRealExpenseCents} showSign />
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 p-3">
              <p className="text-[11px] text-zinc-500">Planificado (P)</p>
              <p className="mt-1 font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                <MoneyText cents={-flow.totalPlannedExpenseCents} showSign />
              </p>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {expenseRows.length === 0 ? (
              <p className="py-6 text-center text-zinc-500">Sin gastos ni obligaciones en este mes.</p>
            ) : (
              expenseRows.map((row) => (
                <div key={row.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{row.concept}</p>
                    <p className="text-[11px] text-zinc-500">
                      {formatDateDMY(row.date)} · {row.subtitle}
                    </p>
                  </div>
                  <MoneyText
                    cents={-row.amountCents}
                    showSign
                    className={`font-mono font-medium shrink-0 ${
                      row.isRealized
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={activeKpiModal === 'closing'}
        onClose={() => setActiveKpiModal(null)}
        title="Detalle de saldo final estimado"
        subtitle={`Continuidad proyectada hacia ${nextMonthLabel}.`}
      >
        <div className="space-y-3 text-xs">
          <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 p-4 border border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Saldo inicial (día 1)</span>
              <MoneyText cents={flow.openingBalanceCents} className="font-mono" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">+ Ingresos (R + P)</span>
              <MoneyText cents={totalIncomeProjectedCents} showSign className="font-mono text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">− Gastos &amp; obligaciones (R + P)</span>
              <MoneyText cents={-totalExpenseProjectedCents} showSign className="font-mono text-rose-700 dark:text-rose-400" />
            </div>
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between font-semibold">
              <span>Saldo final estimado (apertura {nextMonthLabel})</span>
              <MoneyText
                cents={flow.closingProjectedBalanceCents}
                className={`font-mono ${
                  flow.closingProjectedBalanceCents < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-indigo-700 dark:text-indigo-400'
                }`}
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Saldo real contabilizado al cierre</span>
              <MoneyText cents={flow.closingRealBalanceCents} className="font-mono" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Diferencia proyectado vs. real</span>
              <MoneyText cents={totalVarianceCents} showSign className="font-mono" />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
