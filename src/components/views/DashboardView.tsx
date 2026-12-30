import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  Inbox,
  PiggyBank,
  Plus,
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
  buildMonthlyLedgerEntries,
  computeAccountBalanceCents,
  computeSavingsBalanceCents,
  computeTotalCardDebtCents,
  computeTotalLiquidityCents,
  getEffectiveAccountOpeningDate,
  isAccountOpenAsOf,
  reconcileCommitmentsForMonth,
} from '../../engine';
import { TRANSACTION_TYPE_LABELS } from '../../types/domain';
import { cycleKeyFromYearMonth, daysInMonth, formatDateDMY, toISODate } from '../../utils/date';
import { formatMoney, monthLabelEs } from '../../utils/format';
import { MoneyText } from '../shared/MoneyText';

export const DashboardView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    setActiveView,
    openQuickCreate,
    draftCount,
    currencySymbol,
    theme,
    privacyMode,
  } = useValora();

  const cycleKey = cycleKeyFromYearMonth(selectedYear, selectedMonth);
  const monthEnd = toISODate(selectedYear, selectedMonth, daysInMonth(selectedYear, selectedMonth));

  const metrics = useMemo(() => {
    const liquidity = computeTotalLiquidityCents(
      data.accounts,
      data.transactions,
      monthEnd,
      data.settings?.liquidityStartDate
    );
    const cardDebt = computeTotalCardDebtCents(
      data.creditCards,
      cycleKey,
      data.transactions,
      data.commitments,
      data.commitmentPayments,
      {
        accounts: data.accounts,
        liquidityStartDate: data.settings?.liquidityStartDate,
      }
    );
    const savingsTotal = data.savingsAccounts
      .filter((s) => !s.isArchived)
      .reduce((sum, s) => sum + computeSavingsBalanceCents(s, data.transactions), 0);
    const netWorth = liquidity + savingsTotal - cardDebt;

    const cashFlow = buildDailyCashFlow(
      selectedYear,
      selectedMonth,
      data.accounts,
      data.transactions,
      data.settings?.liquidityStartDate,
      data.commitments,
      data.commitmentPayments,
      [],
      data.creditCards
    );

    const accountBalances = data.accounts
      .filter((a) => a.isActive)
      .map((account) => ({
        account,
        effectiveOpeningDate: getEffectiveAccountOpeningDate(account),
        isOpenInMonth: isAccountOpenAsOf(account, monthEnd),
        balanceCents: computeAccountBalanceCents(account, data.transactions, monthEnd),
      }));

    const openAccountsCount = accountBalances.filter((a) => a.isOpenInMonth).length;

    const reconciliations = reconcileCommitmentsForMonth(
      selectedYear,
      selectedMonth,
      data.commitments,
      data.transactions,
      data.commitmentPayments,
      data.creditCards
    );
    const pendingCommitments = reconciliations.filter(
      (r) => r.status === 'pendiente' || r.status === 'vencido' || r.status === 'parcial'
    );

    const recentEntries = buildMonthlyLedgerEntries({
      year: selectedYear,
      month: selectedMonth,
      transactions: data.transactions,
      commitments: data.commitments,
      commitmentPayments: data.commitmentPayments,
      creditCards: data.creditCards,
      categories: data.categories,
      accounts: data.accounts,
      liquidityStartDate: data.settings?.liquidityStartDate,
    })
      .filter((entry) => entry.status !== 'cancelado')
      .slice(0, 6);

    return {
      liquidity,
      cardDebt,
      savingsTotal,
      netWorth,
      cashFlow,
      accountBalances,
      openAccountsCount,
      pendingCommitments,
      recentEntries,
    };
  }, [data, selectedYear, selectedMonth, cycleKey, monthEnd]);

  const chartData = useMemo(
    () =>
      metrics.cashFlow.points.map((pt) => ({
        label: pt.label,
        date: pt.date,
        real: pt.realBalanceCents / 100,
        proyectado: pt.projectedBalanceCents / 100,
        cardPaymentsCents: (pt.plannedCardPayments ?? []).reduce(
          (sum, cp) => sum + cp.projectedAmountCents,
          0
        ),
        cardPaymentsCount: (pt.plannedCardPayments ?? []).length,
      })),
    [metrics.cashFlow.points]
  );

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272a' : '#e4e4e7';
  const tickColor = isDark ? '#a1a1aa' : '#71717a';

  const hasAnyData =
    data.accounts.length > 0 ||
    data.creditCards.length > 0 ||
    data.transactions.length > 0 ||
    data.savingsAccounts.length > 0;

  if (!hasAnyData) {
    return (
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
          <Wallet className="w-6 h-6" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-semibold tracking-tight">
          Bienvenido a Valora
        </h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
          Tu base de datos está conectada y limpia. Configura tu primera cuenta de efectivo o banco para comenzar a
          registrar movimientos y proyectar tu flujo diario de caja.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Configurar cuentas
          </button>
          <button
            type="button"
            onClick={() => openQuickCreate()}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 px-5 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Registrar movimiento
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Contextual Alerts (only when truly triggered) */}
      {(metrics.cashFlow.overdraftDaysCount > 0 || draftCount > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {metrics.cashFlow.overdraftDaysCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('cashflow')}
              className="flex items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-left transition-colors hover:bg-red-100/70 dark:hover:bg-red-950/50 cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-red-800 dark:text-red-200">
                    Alerta de sobregiro proyectado
                  </p>
                  <p className="text-xs text-red-700/80 dark:text-red-300/80 truncate">
                    {metrics.cashFlow.overdraftDaysCount} día(s) con saldo negativo en{' '}
                    {monthLabelEs(selectedYear, selectedMonth)} · mínimo{' '}
                    <MoneyText cents={metrics.cashFlow.minProjectedBalanceCents} />
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            </button>
          )}

          {draftCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('drafts')}
              className="flex items-center justify-between gap-4 rounded-xl border border-amber-500/30 bg-amber-50 dark:bg-amber-950/25 px-4 py-3 text-left transition-colors hover:bg-amber-100/70 dark:hover:bg-amber-950/45 cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Inbox className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {draftCount} borrador{draftCount === 1 ? '' : 'es'} esperando revisión
                  </p>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80 truncate">
                    Revisa, categoriza y aprueba para contabilizar en tu patrimonio.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Top 4 KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Patrimonio neto</p>
          <p className="mt-2 font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            <MoneyText cents={metrics.netWorth} />
          </p>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Liquidez + ahorros − tarjetas
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Liquidez disponible</p>
          <p
            className={`mt-2 font-display text-2xl sm:text-[26px] font-semibold tracking-tight ${
              metrics.liquidity < 0 ? 'text-red-600 dark:text-red-400' : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            <MoneyText cents={metrics.liquidity} />
          </p>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {metrics.openAccountsCount} de {metrics.accountBalances.length} cuenta
            {metrics.accountBalances.length === 1 ? '' : 's'} abierta{metrics.openAccountsCount === 1 ? '' : 's'} al{' '}
            {formatDateDMY(monthEnd)}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Deuda en tarjetas</p>
          <p className="mt-2 font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            <MoneyText cents={metrics.cardDebt} />
          </p>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Ciclo {cycleKey} · {data.creditCards.filter((c) => c.isActive).length} tarjeta(s)
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Ahorros acumulados</p>
          <p className="mt-2 font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            <MoneyText cents={metrics.savingsTotal} />
          </p>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {data.savingsAccounts.filter((s) => !s.isArchived).length} meta(s) activa(s)
          </p>
        </div>
      </div>

      {/* Main Chart + Accounts Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold">Flujo diario: real vs. proyectado</h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {monthLabelEs(selectedYear, selectedMonth)} · Cierre proyectado{' '}
                <MoneyText cents={metrics.cashFlow.closingProjectedBalanceCents} className="font-medium text-zinc-700 dark:text-zinc-300" />
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('cashflow')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver detalle
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={`h-64 sm:h-72 w-full ${privacyMode ? 'privacy-blur' : ''}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="valoraRealFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isDark ? '#2dd4bf' : '#0f766e'} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={isDark ? '#2dd4bf' : '#0f766e'} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: tickColor }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: tickColor }}
                  tickLine={false}
                  axisLine={false}
                  width={60}
                  tickFormatter={(v) => formatMoney(Math.round(Number(v) * 100), { symbol: currencySymbol, compact: true })}
                />
                <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 4" strokeOpacity={0.65} />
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
                          <span className="text-zinc-500">Saldo real</span>
                          <span className="font-mono font-medium text-teal-700 dark:text-teal-400">
                            {formatMoney(Math.round(row.real * 100), { symbol: currencySymbol })}
                          </span>
                        </p>
                        <p className="flex items-center justify-between gap-4">
                          <span className="text-zinc-500">Saldo proyectado</span>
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
                  fill="url(#valoraRealFill)"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Accounts Balance Panel */}
        <section className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-base font-semibold">Cuentas activas</h2>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Gestionar
            </button>
          </div>

          {metrics.accountBalances.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <Wallet className="w-6 h-6 text-zinc-400 mb-2" />
              <p className="text-xs text-zinc-500">No hay cuentas configuradas aún.</p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 flex-1">
              {metrics.accountBalances.map(({ account, effectiveOpeningDate, isOpenInMonth, balanceCents }) => (
                <div
                  key={account.id}
                  className={`py-3 flex items-center justify-between gap-3 first:pt-1 ${
                    isOpenInMonth ? '' : 'opacity-65'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {account.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {account.type === 'efectivo' ? 'Efectivo' : account.bankName || 'Banco'}
                      {!isOpenInMonth && effectiveOpeningDate
                        ? ` · Apertura ${formatDateDMY(effectiveOpeningDate)}`
                        : !effectiveOpeningDate
                          ? ' · Sin fecha de apertura'
                          : ''}
                    </p>
                  </div>
                  <MoneyText
                    cents={balanceCents}
                    className={`text-sm font-semibold shrink-0 ${
                      balanceCents < 0
                        ? 'text-red-600 dark:text-red-400'
                        : isOpenInMonth
                          ? 'text-zinc-900 dark:text-zinc-100'
                          : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveView('cards')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Tarjetas
            </button>
            <button
              type="button"
              onClick={() => setActiveView('savings')}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <PiggyBank className="w-3.5 h-3.5" />
              Ahorros
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Split: Pending Commitments + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold">Compromisos del mes</h2>
            <button
              type="button"
              onClick={() => setActiveView('commitments')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Conciliar
            </button>
          </div>

          {metrics.pendingCommitments.length === 0 ? (
            <div className="py-8 text-center">
              <CalendarClock className="w-6 h-6 text-zinc-400 mx-auto mb-2" />
              <p className="text-xs text-zinc-500">
                {data.commitments.length === 0
                  ? 'Aún no has registrado compromisos fijos.'
                  : 'Todos los compromisos del mes están conciliados.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {metrics.pendingCommitments.slice(0, 5).map((rec) => (
                <div key={rec.commitment.id} className="py-3 flex items-center justify-between gap-3 first:pt-1">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{rec.commitment.title}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Vence {formatDateDMY(rec.dueDate)}
                      {rec.installmentLabel ? ` · ${rec.installmentLabel}` : ''}
                      {' · '}
                      <span
                        className={
                          rec.status === 'vencido'
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {rec.status === 'vencido' ? 'Vencido' : rec.status === 'parcial' ? 'Pago parcial' : 'Pendiente'}
                      </span>
                      {' · '}
                      <span className={rec.isCreditCard ? 'text-indigo-600 dark:text-indigo-400' : 'text-teal-700 dark:text-teal-400'}>
                        {rec.isCreditCard ? 'TDC' : 'Flujo banco'}
                      </span>
                    </p>
                  </div>
                  <MoneyText cents={Math.max(0, rec.expectedAmountCents - rec.paidAmountCents)} className="text-sm font-medium shrink-0" />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold">Movimientos recientes</h2>
            <button
              type="button"
              onClick={() => setActiveView('transactions')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Ver libro
            </button>
          </div>

          {metrics.recentEntries.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-zinc-500">
                Sin movimientos en {monthLabelEs(selectedYear, selectedMonth)}.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {metrics.recentEntries.map((entry) => {
                const isIncome = entry.type === 'ingreso' || entry.type === 'retiro_ahorro';
                const isPlanned = entry.status === 'planificado';
                return (
                  <div key={entry.id} className="py-3 flex items-center justify-between gap-3 first:pt-1">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{entry.concept}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {formatDateDMY(entry.date)} ·{' '}
                        {entry.rowKind === 'planned_card_payment'
                          ? 'Pago TDC · Planificado (flujo banco)'
                          : entry.rowKind === 'planned_commitment'
                            ? `Planificado · Compromiso${entry.isCreditCard ? ' (TDC)' : ''}`
                            : `${TRANSACTION_TYPE_LABELS[entry.type]}${
                                entry.status === 'borrador'
                                  ? ' · Borrador'
                                  : isPlanned
                                    ? ' · Planificado'
                                    : ''
                              }`}
                        {entry.installmentNumber && entry.totalInstallments
                          ? ` · Cuota ${entry.installmentNumber}/${entry.totalInstallments}`
                          : ''}
                      </p>
                    </div>
                    <MoneyText
                      cents={isIncome ? entry.amountCents : -entry.amountCents}
                      showSign
                      className={`text-sm font-semibold shrink-0 ${
                        isIncome
                          ? 'text-teal-700 dark:text-teal-400'
                          : isPlanned
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
