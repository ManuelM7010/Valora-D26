import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Edit3,
  Filter,
  Landmark,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { buildMonthlyLedgerEntries, type MonthlyLedgerEntry } from '../../engine';
import {
  PAYMENT_METHOD_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
  type ProjectedCommitmentItem,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
} from '../../types/domain';
import { compareISO, formatDateDMY, formatShortDM, getTodayISO } from '../../utils/date';
import { centsToInputString, monthLabelEs, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';
import { TransactionModal } from '../shared/TransactionModal';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';
const SELECT_CLASS =
  'rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200';

type MethodGroup = 'all' | 'banco' | 'tarjeta_credito' | 'efectivo';
type DateFilterMode = 'none' | 'single' | 'range';

function getPaymentMethodBadgeText(entry: MonthlyLedgerEntry, accountName?: string, cardName?: string): string {
  if (entry.isCreditCard) {
    return cardName ? `TDC · ${cardName}` : 'TDC';
  }
  if (accountName) return accountName;
  if (entry.paymentMethod === 'efectivo') return 'Efectivo';
  if (entry.paymentMethod === 'ahorro') return 'Ahorros';
  if (entry.paymentMethod && PAYMENT_METHOD_LABELS[entry.paymentMethod]) {
    return PAYMENT_METHOD_LABELS[entry.paymentMethod];
  }
  return 'Banco';
}

export const TransactionsView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    searchQuery,
    setSearchQuery,
    setActiveView,
    openQuickCreate,
    deleteTransaction,
    payCommitmentPeriod,
  } = useValora();

  const [scopeAllDates, setScopeAllDates] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [methodGroup, setMethodGroup] = useState<MethodGroup>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [dateFilterMode, setDateFilterMode] = useState<DateFilterMode>('none');
  const [dateSingle, setDateSingle] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const calendarRef = useRef<HTMLDivElement | null>(null);

  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [payTarget, setPayTarget] = useState<ProjectedCommitmentItem | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [payForm, setPayForm] = useState({
    paidDate: getTodayISO(),
    amount: '',
    cycleKey: '',
    notes: '',
  });

  useEffect(() => {
    if (!calendarOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [calendarOpen]);

  const todayIso = getTodayISO();
  const accountMap = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const cardMap = useMemo(() => new Map(data.creditCards.map((c) => [c.id, c])), [data.creditCards]);
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  const sortedCategories = useMemo(
    () => [...data.categories].sort((a, b) => a.name.localeCompare(b.name)),
    [data.categories]
  );

  const activeMonthPrefix = `${String(selectedYear).padStart(4, '0')}-${String(selectedMonth).padStart(2, '0')}`;
  // Solo expandimos a todo el historial si el usuario lo pide o si la fecha/rango seleccionado cae fuera del mes activo,
  // para conservar los compromisos y pagos TDC planificados del mes cuando se filtra por un día o rango dentro del mismo mes.
  const dateFilterOutsideActiveMonth =
    (dateFilterMode === 'single' &&
      Boolean(dateSingle) &&
      !dateSingle.startsWith(activeMonthPrefix)) ||
    (dateFilterMode === 'range' &&
      ((Boolean(dateFrom) && !dateFrom.startsWith(activeMonthPrefix)) ||
        (Boolean(dateTo) && !dateTo.startsWith(activeMonthPrefix))));

  const effectiveScopeAllDates = scopeAllDates || dateFilterOutsideActiveMonth;

  const baseEntries = useMemo(
    () =>
      buildMonthlyLedgerEntries({
        year: selectedYear,
        month: selectedMonth,
        transactions: data.transactions,
        commitments: data.commitments,
        commitmentPayments: data.commitmentPayments,
        creditCards: data.creditCards,
        categories: data.categories,
        accounts: data.accounts,
        liquidityStartDate: data.settings?.liquidityStartDate,
        scopeAllDates: effectiveScopeAllDates,
        statusFilter,
        typeFilter,
        searchQuery,
      }),
    [
      selectedYear,
      selectedMonth,
      data.transactions,
      data.commitments,
      data.commitmentPayments,
      data.creditCards,
      data.categories,
      data.accounts,
      data.settings?.liquidityStartDate,
      effectiveScopeAllDates,
      statusFilter,
      typeFilter,
      searchQuery,
    ]
  );

  const classifyMethodGroup = (entry: MonthlyLedgerEntry): Exclude<MethodGroup, 'all'> => {
    if (entry.isCreditCard || entry.rowKind === 'planned_card_payment' || entry.paymentMethod === 'tarjeta_credito') {
      return 'tarjeta_credito';
    }
    if (entry.paymentMethod === 'efectivo') {
      return 'efectivo';
    }
    return 'banco';
  };

  // Counts for the quick payment method selector chips (reflect current search/status/type/category/source/date filters)
  const matchesNonMethodFilters = (entry: MonthlyLedgerEntry): boolean => {
    if (categoryFilter !== 'all') {
      if (categoryFilter === '__none__') {
        if (entry.categoryId) return false;
      } else if (entry.categoryId !== categoryFilter) {
        return false;
      }
    }

    if (sourceFilter !== 'all') {
      if (sourceFilter.startsWith('account:')) {
        const targetId = sourceFilter.slice('account:'.length);
        if (entry.accountId !== targetId) return false;
      } else if (sourceFilter.startsWith('card:')) {
        const targetId = sourceFilter.slice('card:'.length);
        const cardMatch =
          entry.creditCardId === targetId || entry.plannedCardPayment?.cardId === targetId;
        if (!cardMatch) return false;
      }
    }

    const entryDate = (entry.date || '').slice(0, 10);
    if (dateFilterMode === 'single' && dateSingle) {
      if (entryDate !== dateSingle) return false;
    } else if (dateFilterMode === 'range') {
      if (dateFrom && compareISO(entryDate, dateFrom) < 0) return false;
      if (dateTo && compareISO(entryDate, dateTo) > 0) return false;
    }

    return true;
  };

  const { entries, methodCounts } = useMemo(() => {
    const counts = { banco: 0, tarjeta_credito: 0, efectivo: 0 };
    const result: MonthlyLedgerEntry[] = [];

    for (const entry of baseEntries) {
      if (!matchesNonMethodFilters(entry)) continue;
      const group = classifyMethodGroup(entry);
      counts[group] += 1;
      if (methodGroup !== 'all' && group !== methodGroup) continue;
      result.push(entry);
    }

    return { entries: result, methodCounts: counts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseEntries, categoryFilter, sourceFilter, methodGroup, dateFilterMode, dateSingle, dateFrom, dateTo]);

  // Subtotales calculados EXCLUSIVAMENTE sobre las filas mostradas actualmente
  const totals = useMemo(() => {
    let shownRealizedCount = 0;
    let shownPlannedCount = 0;
    let totalIncome = 0;
    let totalExpense = 0;
    let realIncome = 0;
    let realExpense = 0;
    let plannedCommitmentsBank = 0;
    let plannedCardCharges = 0;
    let plannedCardPayments = 0;

    for (const entry of entries) {
      if (entry.status === 'realizado') shownRealizedCount += 1;
      else if (entry.status === 'planificado' || entry.rowKind === 'planned_commitment' || entry.rowKind === 'planned_card_payment') {
        shownPlannedCount += 1;
      }

      if (entry.status === 'cancelado' || entry.status === 'borrador') continue;
      if (entry.isHistoricalCommitment) continue;

      if (entry.rowKind === 'planned_card_payment') {
        plannedCardPayments += entry.amountCents;
        continue;
      }

      if (entry.type === 'transferencia') continue;

      if (entry.type === 'pago_tarjeta') {
        if (entry.status === 'planificado') plannedCardPayments += entry.amountCents;
        continue;
      }

      if (entry.type === 'gasto_desde_ahorro') continue;

      const isIncome = entry.type === 'ingreso' || entry.type === 'retiro_ahorro';
      if (isIncome) {
        totalIncome += entry.amountCents;
        if (entry.status === 'realizado') realIncome += entry.amountCents;
      } else {
        totalExpense += entry.amountCents;
        if (entry.status === 'realizado') {
          realExpense += entry.amountCents;
        } else if (entry.status === 'planificado') {
          if (entry.isCreditCard) plannedCardCharges += entry.amountCents;
          else plannedCommitmentsBank += entry.amountCents;
        }
      }
    }

    return {
      shownRealizedCount,
      shownPlannedCount,
      totalIncome,
      totalExpense,
      netShown: totalIncome - totalExpense,
      realIncome,
      realExpense,
      realNet: realIncome - realExpense,
      plannedCommitmentsBank,
      plannedCardCharges,
      plannedCardPayments,
    };
  }, [entries]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    methodGroup !== 'all' ||
    sourceFilter !== 'all' ||
    dateFilterMode !== 'none' ||
    Boolean(searchQuery.trim());

  const clearAllFilters = () => {
    setStatusFilter('all');
    setTypeFilter('all');
    setCategoryFilter('all');
    setMethodGroup('all');
    setSourceFilter('all');
    setDateFilterMode('none');
    setDateSingle('');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
  };

  const dateButtonLabel = (() => {
    if (dateFilterMode === 'single' && dateSingle) {
      return dateSingle === todayIso ? `Hoy (${formatShortDM(dateSingle)})` : formatDateDMY(dateSingle);
    }
    if (dateFilterMode === 'range' && (dateFrom || dateTo)) {
      if (dateFrom && dateTo) return `${formatShortDM(dateFrom)} – ${formatShortDM(dateTo)}`;
      if (dateFrom) return `Desde ${formatShortDM(dateFrom)}`;
      return `Hasta ${formatShortDM(dateTo)}`;
    }
    return 'Filtrar por Día';
  })();

  const openPayModal = (item: ProjectedCommitmentItem) => {
    const today = getTodayISO();
    const defaultPaidDate = item.periodMonth.slice(0, 7) > today.slice(0, 7) ? item.dueDate : today;
    setPayTarget(item);
    setPayForm({
      paidDate: defaultPaidDate,
      amount: centsToInputString(item.amountCents),
      cycleKey: item.isCreditCard ? item.cardCycleKey || item.periodMonth.slice(0, 7) : '',
      notes: '',
    });
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amountCents = Math.max(0, parseCurrencyToCents(payForm.amount));
    if (amountCents <= 0) return;

    setIsPaying(true);
    try {
      await payCommitmentPeriod({
        commitmentId: payTarget.commitmentId,
        periodMonth: payTarget.periodMonth,
        paidDate: payForm.paidDate,
        amountCents,
        cycleKey: payTarget.isCreditCard ? payForm.cycleKey || payTarget.cardCycleKey : null,
        notes: payForm.notes.trim() || null,
      });
      setPayTarget(null);
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Filters Toolbar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
        {/* Row 1: Search & Primary Action */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por concepto, notas, comercio o referencia..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}

          <button
            type="button"
            onClick={() => openQuickCreate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo movimiento
          </button>
        </div>

        {/* Row 2: Payment Method Quick Selector */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
          <span className="text-zinc-500 dark:text-zinc-400 mr-1">Medio de Pago:</span>

          <button
            type="button"
            onClick={() => {
              setMethodGroup('all');
              setSourceFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              methodGroup === 'all'
                ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-zinc-950'
                : 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            Todos
          </button>

          <button
            type="button"
            onClick={() => {
              setMethodGroup('banco');
              if (sourceFilter.startsWith('card:')) setSourceFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              methodGroup === 'banco'
                ? 'border-sky-500/70 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <Landmark className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Cuentas Bancarias</span>
            <span className="font-mono text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-zinc-600 dark:text-zinc-300 tabular-nums">
              {methodCounts.banco}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMethodGroup('tarjeta_credito');
              if (sourceFilter.startsWith('account:')) setSourceFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              methodGroup === 'tarjeta_credito'
                ? 'border-rose-500/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Tarjetas de Crédito</span>
            <span className="font-mono text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-zinc-600 dark:text-zinc-300 tabular-nums">
              {methodCounts.tarjeta_credito}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMethodGroup('efectivo');
              setSourceFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors cursor-pointer ${
              methodGroup === 'efectivo'
                ? 'border-emerald-500/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Efectivo</span>
            {methodCounts.efectivo > 0 && (
              <span className="font-mono text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-zinc-600 dark:text-zinc-300 tabular-nums">
                {methodCounts.efectivo}
              </span>
            )}
          </button>
        </div>

        {/* Row 3: Additional Filters + Calendar Day/Range Button */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
          <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 mr-1">
            <Filter className="w-3.5 h-3.5" />
            Otros Filtros:
          </span>

          <select
            aria-label="Filtrar por tipo"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            className={SELECT_CLASS}
          >
            <option value="all">Todos los tipos</option>
            {(Object.keys(TRANSACTION_TYPE_LABELS) as TransactionType[]).map((t) => (
              <option key={t} value={t}>
                {TRANSACTION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por categoría"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="all">Todas las categorías</option>
            {sortedCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__none__">Sin categoría</option>
          </select>

          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TransactionStatus)}
            className={SELECT_CLASS}
          >
            <option value="all">Todos los estados</option>
            {(Object.keys(TRANSACTION_STATUS_LABELS) as TransactionStatus[]).map((s) => (
              <option key={s} value={s}>
                {TRANSACTION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por cuenta o tarjeta"
            value={sourceFilter}
            onChange={(e) => {
              const val = e.target.value;
              setSourceFilter(val);
              if (val.startsWith('card:')) setMethodGroup('tarjeta_credito');
              else if (val.startsWith('account:')) setMethodGroup('banco');
            }}
            className={SELECT_CLASS}
          >
            <option value="all">Todas las cuentas / TDC</option>
            {data.accounts.length > 0 && (
              <optgroup label="Cuentas bancarias">
                {data.accounts.map((acc) => (
                  <option key={acc.id} value={`account:${acc.id}`}>
                    {acc.name}
                  </option>
                ))}
              </optgroup>
            )}
            {data.creditCards.length > 0 && (
              <optgroup label="Tarjetas de crédito">
                {data.creditCards.map((card) => (
                  <option key={card.id} value={`card:${card.id}`}>
                    {card.name}
                    {card.last4Digits ? ` (•••• ${card.last4Digits})` : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          {/* Calendar Day / Range Popover Button */}
          <div className="relative" ref={calendarRef}>
            <button
              type="button"
              onClick={() => setCalendarOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                dateFilterMode !== 'none'
                  ? 'border-sky-500/70 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200'
                  : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>{dateButtonLabel}</span>
            </button>

            {calendarOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-2 w-72 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 shadow-lg space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Filtrar por fecha
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilterMode('single');
                      setDateSingle(todayIso);
                      setDateFrom('');
                      setDateTo('');
                      setCalendarOpen(false);
                    }}
                    className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Solo hoy
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilterMode('single');
                      if (!dateSingle) setDateSingle(todayIso);
                    }}
                    className={`rounded-md py-1 text-[11px] font-medium cursor-pointer ${
                      dateFilterMode !== 'range'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-500'
                    }`}
                  >
                    Un día
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateFilterMode('range')}
                    className={`rounded-md py-1 text-[11px] font-medium cursor-pointer ${
                      dateFilterMode === 'range'
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-500'
                    }`}
                  >
                    Rango
                  </button>
                </div>

                {dateFilterMode === 'range' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-zinc-500 mb-1">Desde</label>
                      <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => {
                          setDateFilterMode('range');
                          setDateFrom(e.target.value);
                        }}
                        className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 text-[11px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-zinc-500 mb-1">Hasta</label>
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => {
                          setDateFilterMode('range');
                          setDateTo(e.target.value);
                        }}
                        className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5 text-[11px] font-mono"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[10px] font-medium text-zinc-500 mb-1">Día exacto</label>
                    <input
                      type="date"
                      value={dateSingle}
                      onChange={(e) => {
                        setDateSingle(e.target.value);
                        setDateFilterMode(e.target.value ? 'single' : 'none');
                      }}
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilterMode('none');
                      setDateSingle('');
                      setDateFrom('');
                      setDateTo('');
                      setCalendarOpen(false);
                    }}
                    className="text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    Quitar fecha
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen(false)}
                    className="rounded-lg bg-teal-700 dark:bg-teal-500 px-3 py-1 text-[11px] font-semibold text-white dark:text-zinc-950 cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 4: Subtotals Strictly for Currently Shown Rows */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-700 dark:text-zinc-300">
              Mostrando <strong className="font-mono tabular-nums">{entries.length}</strong> movimiento
              {entries.length === 1 ? '' : 's'}
            </span>
            <span className="text-zinc-400">·</span>
            <span className="text-teal-700 dark:text-teal-400 font-medium tabular-nums">
              {totals.shownRealizedCount} realizado{totals.shownRealizedCount === 1 ? '' : 's'}
            </span>
            <span className="text-zinc-400">·</span>
            <span className="text-amber-600 dark:text-amber-400 font-medium tabular-nums">
              {totals.shownPlannedCount} planificado{totals.shownPlannedCount === 1 ? '' : 's'}
            </span>
            <span className="text-zinc-400">·</span>
            <button
              type="button"
              onClick={() => setScopeAllDates((v) => !v)}
              className="text-teal-700 dark:text-teal-400 font-medium hover:underline cursor-pointer"
            >
              {scopeAllDates
                ? `Solo ${monthLabelEs(selectedYear, selectedMonth)}`
                : 'Todo el historial'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <span className="text-zinc-500">Total Gastos:</span>{' '}
              <MoneyText
                cents={-totals.totalExpense}
                showSign
                className="font-mono font-semibold text-rose-700 dark:text-rose-400 tabular-nums"
              />
            </span>
            <span>
              <span className="text-zinc-500">Total Ingresos:</span>{' '}
              <MoneyText
                cents={totals.totalIncome}
                showSign
                className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums"
              />
            </span>
            <span className="pl-3 border-l border-zinc-200 dark:border-zinc-700">
              <span className="text-zinc-500">Neto:</span>{' '}
              <MoneyText
                cents={totals.netShown}
                showSign
                className={`font-mono font-semibold tabular-nums ${
                  totals.netShown >= 0
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              />
            </span>
            {totals.plannedCardPayments > 0 && (
              <span className="text-[11px]">
                <span className="text-zinc-500">Pago TDC plan.:</span>{' '}
                <MoneyText
                  cents={totals.plannedCardPayments}
                  className="font-mono font-medium text-indigo-600 dark:text-indigo-400 tabular-nums"
                />
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <th className="py-3 pl-5 pr-3">Fecha</th>
                <th className="py-3 px-3">Concepto</th>
                <th className="py-3 px-3 hidden md:table-cell">Método / Cuenta</th>
                <th className="py-3 px-3 hidden lg:table-cell">Estado</th>
                <th className="py-3 px-3 text-right">Monto</th>
                <th className="py-3 pl-3 pr-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-zinc-500">
                    No se encontraron movimientos con los filtros actuales.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const isPlannedCommitment = entry.rowKind === 'planned_commitment';
                  const isPlannedCardPay = entry.rowKind === 'planned_card_payment';
                  const isPlannedRow = isPlannedCommitment || isPlannedCardPay;
                  const isIncome = entry.type === 'ingreso' || entry.type === 'retiro_ahorro';
                  const cat = entry.categoryId ? catMap.get(entry.categoryId) : undefined;
                  const acc = entry.accountId ? accountMap.get(entry.accountId) : undefined;
                  const card = entry.creditCardId ? cardMap.get(entry.creditCardId) : undefined;
                  const sourceLabel = isPlannedCardPay
                    ? card
                      ? `TDC · ${card.name}`
                      : entry.plannedCardPayment?.cardName
                        ? `TDC · ${entry.plannedCardPayment.cardName}`
                        : 'TDC'
                    : getPaymentMethodBadgeText(entry, acc?.name, card?.name);

                  const isTodayRow = (entry.date || '').slice(0, 10) === todayIso;
                  return (
                    <tr
                      key={entry.id}
                      className={`hover:brightness-97 dark:hover:brightness-110 transition-colors ${
                        entry.status === 'cancelado' || entry.isHistoricalCommitment
                          ? 'opacity-55'
                          : isTodayRow
                            ? 'bg-gradient-to-r from-sky-100/80 via-sky-50/45 to-transparent dark:from-sky-950/50 dark:via-sky-950/20 dark:to-transparent'
                            : isPlannedCardPay
                              ? 'bg-indigo-50/25 dark:bg-indigo-950/15'
                              : isPlannedCommitment && entry.isCreditCard
                                ? 'bg-indigo-50/15 dark:bg-indigo-950/10'
                                : isPlannedCommitment
                                  ? 'bg-amber-50/20 dark:bg-amber-950/10'
                                  : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 font-mono whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={isTodayRow ? 'font-semibold text-sky-900 dark:text-sky-200' : ''}>
                            {formatDateDMY(entry.date)}
                          </span>
                          {isTodayRow && (
                            <span className="rounded-full bg-sky-600 dark:bg-sky-500 px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-white">
                              Hoy
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-3 max-w-[300px]">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{entry.concept}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {isPlannedCardPay ? (
                            <>
                              Estado de cuenta TDC
                              {entry.plannedCardPayment?.isPartial ? ' · Remanente tras abono parcial' : ''}
                              {entry.plannedCardPayment?.last4Digits ? ` · •••• ${entry.plannedCardPayment.last4Digits}` : ''}
                            </>
                          ) : (
                            <>
                              {TRANSACTION_TYPE_LABELS[entry.type]}
                              {entry.isCommitmentOrigin && !isPlannedRow ? ' · Compromiso' : ''}
                              {cat ? ` · ${cat.name}` : ''}
                              {entry.subcategory ? ` / ${entry.subcategory}` : ''}
                              {entry.installmentNumber && entry.totalInstallments
                                ? ` · Cuota ${entry.installmentNumber}/${entry.totalInstallments}`
                                : entry.plannedCommitment?.installmentNumber && entry.plannedCommitment?.totalInstallments
                                  ? ` · Cuota ${entry.plannedCommitment.installmentNumber}/${entry.plannedCommitment.totalInstallments}`
                                  : ''}
                              {entry.isHistoricalCommitment ? ' · Histórico (fuera de flujo)' : ''}
                            </>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell text-zinc-600 dark:text-zinc-300 max-w-[200px]">
                        <span
                          className={`inline-flex items-center gap-1 truncate ${
                            entry.isCreditCard || isPlannedCardPay ? 'text-indigo-600 dark:text-indigo-400' : ''
                          }`}
                        >
                          {entry.isCreditCard || isPlannedCardPay ? (
                            <CreditCard className="w-3 h-3 shrink-0" />
                          ) : (
                            <Landmark className="w-3 h-3 shrink-0 text-zinc-400" />
                          )}
                          <span className="truncate">
                            {sourceLabel}
                            {entry.creditCardCycleKey ? ` (${entry.creditCardCycleKey})` : ''}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-3 hidden lg:table-cell whitespace-nowrap">
                        {isPlannedCardPay ? (
                          <span className="font-medium text-indigo-600 dark:text-indigo-400">
                            Pago TDC · Planificado
                          </span>
                        ) : isPlannedCommitment ? (
                          <span
                            className={`font-medium ${
                              entry.isCreditCard
                                ? 'text-indigo-600 dark:text-indigo-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            Planificado · Compromiso
                          </span>
                        ) : (
                          <span
                            className={
                              entry.status === 'borrador'
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : entry.status === 'realizado'
                                  ? 'text-teal-700 dark:text-teal-400 font-medium'
                                  : 'text-zinc-500'
                            }
                          >
                            {TRANSACTION_STATUS_LABELS[entry.status]}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <MoneyText
                          cents={
                            isIncome
                              ? entry.amountCents
                              : entry.type === 'transferencia'
                                ? entry.amountCents
                                : -entry.amountCents
                          }
                          showSign={entry.type !== 'transferencia'}
                          className={`font-semibold ${
                            isIncome
                              ? 'text-teal-700 dark:text-teal-400'
                              : entry.type === 'transferencia'
                                ? 'text-zinc-500'
                                : isPlannedCardPay || (isPlannedCommitment && entry.isCreditCard)
                                  ? 'text-indigo-700 dark:text-indigo-300'
                                  : isPlannedCommitment
                                    ? 'text-zinc-600 dark:text-zinc-300'
                                    : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        />
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        {isPlannedCardPay && entry.plannedCardPayment ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const cp = entry.plannedCardPayment!;
                                openQuickCreate({
                                  type: 'pago_tarjeta',
                                  creditCardId: cp.cardId,
                                  creditCardCycleKey: cp.cycleKey,
                                  amountCents: cp.projectedAmountCents,
                                  concept: `Pago ${cp.cardName} (${cp.cycleKey})`,
                                  date: cp.paymentDate,
                                  paymentMethod: 'transferencia',
                                });
                              }}
                              title="Registrar pago de tarjeta"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Pagar tarjeta</span>
                            </button>
                          </div>
                        ) : isPlannedCommitment && entry.plannedCommitment ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openPayModal(entry.plannedCommitment!)}
                              title="Registrar pago del compromiso"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Pagar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveView('commitments')}
                              title="Ver en Compromisos"
                              aria-label="Ver en Compromisos"
                              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : entry.transaction ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingTx(entry.transaction!)}
                              aria-label="Editar movimiento"
                              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteTransaction(entry.transaction!.id)}
                              aria-label="Eliminar movimiento"
                              className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Pay Modal for planned commitments */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => !isPaying && setPayTarget(null)}
        title="Confirmar pago del compromiso"
        subtitle={
          payTarget
            ? `${payTarget.title} · Periodo ${monthLabelEs(selectedYear, selectedMonth)}`
            : ''
        }
      >
        {payTarget && (
          <form onSubmit={handleConfirmPay} className="space-y-4">
            <p
              className={`text-xs font-medium ${
                payTarget.isCreditCard
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-teal-700 dark:text-teal-400'
              }`}
            >
              {payTarget.routingLabel}
              {payTarget.installmentNumber && payTarget.totalInstallments
                ? ` · Cuota ${payTarget.installmentNumber}/${payTarget.totalInstallments}`
                : ''}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Fecha de pago</label>
                <input
                  type="date"
                  required
                  value={payForm.paidDate}
                  onChange={(e) => setPayForm({ ...payForm, paidDate: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Monto (USD)</label>
                <input
                  required
                  inputMode="decimal"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  placeholder="0.00"
                  className={`${INPUT_CLASS} font-mono text-right`}
                />
              </div>
            </div>

            {payTarget.isCreditCard && (
              <div>
                <label className={LABEL_CLASS}>Ciclo de tarjeta (YYYY-MM)</label>
                <input
                  required
                  pattern="\d{4}-\d{2}"
                  value={payForm.cycleKey}
                  onChange={(e) => setPayForm({ ...payForm, cycleKey: e.target.value })}
                  placeholder="2027-01"
                  className={`${INPUT_CLASS} font-mono`}
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  El cargo se registra en el estado de cuenta de la tarjeta sin restar liquidez bancaria hasta el pago
                  de la TDC.
                </p>
              </div>
            )}

            <div>
              <label className={LABEL_CLASS}>Notas (opcional)</label>
              <input
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                placeholder="Referencia, recibo o comentario"
                className={INPUT_CLASS}
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                disabled={isPaying}
                onClick={() => setPayTarget(null)}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isPaying}
                className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer disabled:opacity-60"
              >
                {isPaying ? 'Registrando…' : 'Confirmar pago'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <TransactionModal open={Boolean(editingTx)} editing={editingTx} onClose={() => setEditingTx(null)} />
    </div>
  );
};
