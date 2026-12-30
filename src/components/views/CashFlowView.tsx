import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Plus } from 'lucide-react';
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
import { buildDailyCashFlow, getLiquidityDeltaCents } from '../../engine';
import { TRANSACTION_STATUS_LABELS, TRANSACTION_TYPE_LABELS } from '../../types/domain';
import { formatDateDMY } from '../../utils/date';
import { formatMoney, monthLabelEs } from '../../utils/format';
import { MoneyText } from '../shared/MoneyText';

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

  const isDark = theme === 'dark';
  const totalVarianceCents = flow.closingProjectedBalanceCents - flow.closingRealBalanceCents;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Saldo inicial</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={flow.openingBalanceCents} />
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {monthLabelEs(selectedYear, selectedMonth)}
            {flow.rpcOpeningCents !== flow.openingBalanceCents ? (
              <>
                {' '}· Base RPC: <MoneyText cents={flow.rpcOpeningCents} />
              </>
            ) : null}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Flujo real acumulado</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText
              cents={flow.totalRealIncomeCents - flow.totalRealExpenseCents}
              showSign
              className={
                flow.totalRealIncomeCents - flow.totalRealExpenseCents >= 0
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-red-600 dark:text-red-400'
              }
            />
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            +<MoneyText cents={flow.totalRealIncomeCents} /> · −<MoneyText cents={flow.totalRealExpenseCents} />
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Cierre proyectado</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText
              cents={flow.closingProjectedBalanceCents}
              className={flow.closingProjectedBalanceCents < 0 ? 'text-red-600 dark:text-red-400' : ''}
            />
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Variación vs real: <MoneyText cents={totalVarianceCents} showSign />
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Días en sobregiro</p>
          <p
            className={`mt-2 font-display text-xl font-semibold font-mono tabular-nums ${
              flow.overdraftDaysCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {flow.overdraftDaysCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Mínimo proyectado: <MoneyText cents={flow.minProjectedBalanceCents} />
          </p>
        </div>
      </div>

      {flow.overdraftDaysCount > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
          <span>
            Se detectan <strong>{flow.overdraftDaysCount}</strong> día(s) con liquidez negativa en{' '}
            {monthLabelEs(selectedYear, selectedMonth)}. El punto más bajo proyectado es{' '}
            <MoneyText cents={flow.minProjectedBalanceCents} className="font-semibold" />.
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
          <h2 className="font-display text-base font-semibold">Detalle día a día</h2>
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
                const plannedNet = pt.plannedIncomeCents - pt.plannedExpenseCents;
                const plannedCommitments = pt.plannedCommitments ?? [];
                const plannedCardPayments = pt.plannedCardPayments ?? [];
                const hasTx =
                  pt.transactions.length > 0 ||
                  plannedCommitments.length > 0 ||
                  plannedCardPayments.length > 0;
                return (
                  <React.Fragment key={pt.date}>
                    <tr
                      onClick={() => hasTx && setExpandedDate(isExpanded ? null : pt.date)}
                      className={`h-10 transition-colors ${
                        hasTx ? 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50' : ''
                      } ${pt.isOverdraftProjected ? 'bg-red-50/40 dark:bg-red-950/15' : ''}`}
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
                          <span>{formatDateDMY(pt.date)}</span>
                          {pt.isOverdraftProjected && (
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
    </div>
  );
};
