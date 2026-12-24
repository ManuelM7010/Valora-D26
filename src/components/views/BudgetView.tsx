import React, { useMemo, useState } from 'react';
import { Lock, Plus, Trash2, Unlock } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useValora } from '../../context/ValoraContext';
import { buildMonthlyCloseSummary, computeBudgetExecution } from '../../engine';
import type { CategoryType } from '../../types/domain';
import { formatDateDMY } from '../../utils/date';
import { formatMoney, monthLabelEs, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const BudgetView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    currencySymbol,
    theme,
    privacyMode,
    createBudget,
    deleteBudget,
    createItemBudget,
    deleteItemBudget,
    saveMonthlyClose,
  } = useValora();

  const alertThreshold = data.settings?.budgetAlertThreshold ?? 80;

  const execution = useMemo(
    () =>
      computeBudgetExecution(
        selectedYear,
        selectedMonth,
        data.budgets,
        data.categories,
        data.transactions,
        alertThreshold
      ),
    [selectedYear, selectedMonth, data.budgets, data.categories, data.transactions, alertThreshold]
  );

  const monthItems = useMemo(
    () => data.itemBudgets.filter((i) => i.year === selectedYear && i.month === selectedMonth),
    [data.itemBudgets, selectedYear, selectedMonth]
  );

  const currentClose = useMemo(
    () => data.monthlyCloses.find((c) => c.year === selectedYear && c.month === selectedMonth) ?? null,
    [data.monthlyCloses, selectedYear, selectedMonth]
  );

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);

  const [bForm, setBForm] = useState({ categoryId: '', subcategory: '', amount: '', notes: '' });
  const [iForm, setIForm] = useState({
    name: '',
    type: 'gasto' as CategoryType,
    categoryId: '',
    budgeted: '',
    projected: '',
    notes: '',
  });

  const chartData = useMemo(
    () =>
      execution.rows.slice(0, 8).map((r) => ({
        name: (r.category?.name || 'Categoría').slice(0, 14),
        presupuestado: r.budget.budgetedAmountCents / 100,
        ejecutado: r.spentCents / 100,
      })),
    [execution.rows]
  );

  const isDark = theme === 'dark';

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bForm.categoryId) return;
    await createBudget({
      year: selectedYear,
      month: selectedMonth,
      categoryId: bForm.categoryId,
      subcategory: bForm.subcategory.trim() || null,
      budgetedAmountCents: Math.max(0, parseCurrencyToCents(bForm.amount)),
      notes: bForm.notes.trim() || null,
    });
    setBForm({ categoryId: '', subcategory: '', amount: '', notes: '' });
    setBudgetModalOpen(false);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iForm.name.trim()) return;
    const budgetedCents = Math.max(0, parseCurrencyToCents(iForm.budgeted));
    const projectedCents = iForm.projected ? Math.max(0, parseCurrencyToCents(iForm.projected)) : budgetedCents;
    await createItemBudget({
      year: selectedYear,
      month: selectedMonth,
      name: iForm.name.trim(),
      type: iForm.type,
      categoryId: iForm.categoryId || null,
      budgetedAmountCents: budgetedCents,
      projectedAmountCents: projectedCents,
      notes: iForm.notes.trim() || null,
    });
    setIForm({ name: '', type: 'gasto', categoryId: '', budgeted: '', projected: '', notes: '' });
    setItemModalOpen(false);
  };

  const handleToggleCloseMonth = async () => {
    const isClosing = !currentClose?.isClosed;
    const summary = buildMonthlyCloseSummary(
      selectedYear,
      selectedMonth,
      data.accounts,
      data.creditCards,
      data.savingsAccounts,
      data.transactions,
      data.settings?.liquidityStartDate
    );
    await saveMonthlyClose({
      year: selectedYear,
      month: selectedMonth,
      isClosed: isClosing,
      closedAt: isClosing ? new Date().toISOString() : null,
      summary,
      notes: currentClose?.notes ?? null,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Summary + Monthly Close Action */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Presupuestado</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={execution.totalBudgetedCents} />
          </p>
          <p className="mt-1 text-xs text-zinc-500">{monthLabelEs(selectedYear, selectedMonth)}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Ejecutado real</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={execution.totalSpentCents} />
          </p>
          <p className="mt-1 text-xs text-zinc-500">Alerta en {alertThreshold}%</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Disponible del mes</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText
              cents={execution.totalRemainingCents}
              className={
                execution.totalRemainingCents < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-teal-700 dark:text-teal-400'
              }
            />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-500">Cierre mensual</p>
            <p className="mt-1 text-sm font-semibold">
              {currentClose?.isClosed
                ? `Cerrado ${currentClose.closedAt ? formatDateDMY(currentClose.closedAt) : ''}`
                : 'Periodo abierto'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleToggleCloseMonth}
            className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            {currentClose?.isClosed ? (
              <>
                <Unlock className="w-3.5 h-3.5" /> Reabrir mes
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" /> Cerrar mes
              </>
            )}
          </button>
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold mb-4">Presupuesto vs. ejecutado</h2>
          <div className={`h-60 w-full ${privacyMode ? 'privacy-blur' : ''}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#27272a' : '#e4e4e7'} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tickFormatter={(v) => formatMoney(Math.round(Number(v) * 100), { symbol: currencySymbol, compact: true })}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#18181b' : '#ffffff',
                    borderColor: isDark ? '#27272a' : '#e4e4e7',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(v, name) => [
                    formatMoney(Math.round(Number(v) * 100), { symbol: currencySymbol }),
                    name === 'presupuestado' ? 'Presupuesto' : 'Ejecutado',
                  ]}
                />
                <Bar dataKey="presupuestado" fill={isDark ? '#3f3f46' : '#cbd5e1'} radius={[4, 4, 0, 0]} />
                <Bar dataKey="ejecutado" fill={isDark ? '#2dd4bf' : '#0f766e'} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Category Budgets */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold">Por categoría y subcategoría</h2>
          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Asignar
          </button>
        </div>

        {execution.rows.length === 0 ? (
          <p className="py-10 text-center text-xs text-zinc-500">
            Sin presupuestos asignados para {monthLabelEs(selectedYear, selectedMonth)}.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {execution.rows.map((row) => (
              <div key={row.budget.id} className="px-5 py-4 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {row.category?.name || 'Categoría'}
                      {row.budget.subcategory ? ` / ${row.budget.subcategory}` : ''}
                    </p>
                    <p className="text-xs text-zinc-500">
                      <MoneyText cents={row.spentCents} /> de <MoneyText cents={row.budget.budgetedAmountCents} /> ·{' '}
                      <span
                        className={
                          row.isOverBudget
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : row.isWarning
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-teal-700 dark:text-teal-400'
                        }
                      >
                        {row.utilizationPercent}%
                        {row.isOverBudget ? ' · Excedido' : row.isWarning ? ' · Alerta' : ''}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <MoneyText
                      cents={row.remainingCents}
                      showSign
                      className={`text-xs font-semibold ${
                        row.remainingCents < 0 ? 'text-red-600 dark:text-red-400' : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => deleteBudget(row.budget.id)}
                      aria-label="Eliminar presupuesto"
                      className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.isOverBudget
                        ? 'bg-red-500'
                        : row.isWarning
                          ? 'bg-amber-500'
                          : 'bg-teal-600 dark:bg-teal-400'
                    }`}
                    style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Item Budgets */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Presupuesto por ítem o concepto</h2>
            <p className="text-xs text-zinc-500">Partidas específicas con monto presupuestado y proyectado.</p>
          </div>
          <button
            type="button"
            onClick={() => setItemModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Nuevo ítem
          </button>
        </div>

        {monthItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500">Sin ítems específicos para este mes.</p>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {monthItems.map((item) => (
              <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-medium truncate">{item.name}</p>
                  <p className="text-zinc-500">
                    {item.type === 'ingreso' ? 'Ingreso' : 'Gasto'}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <p className="font-medium">
                      <MoneyText cents={item.budgetedAmountCents} />
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Proy: <MoneyText cents={item.projectedAmountCents} />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteItemBudget(item.id)}
                    aria-label="Eliminar ítem"
                    className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Budget Modal */}
      <Modal
        open={budgetModalOpen}
        onClose={() => setBudgetModalOpen(false)}
        title="Asignar presupuesto mensual"
        subtitle={monthLabelEs(selectedYear, selectedMonth)}
      >
        <form onSubmit={handleSaveBudget} className="space-y-4">
          <div>
            <label className={LABEL_CLASS}>Categoría</label>
            <select
              required
              value={bForm.categoryId}
              onChange={(e) => setBForm({ ...bForm, categoryId: e.target.value })}
              className={INPUT_CLASS}
            >
              <option value="">Selecciona categoría</option>
              {data.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Subcategoría (opcional)</label>
              <input
                value={bForm.subcategory}
                onChange={(e) => setBForm({ ...bForm, subcategory: e.target.value })}
                placeholder="Ej. Supermercado"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Monto mensual (USD)</label>
              <input
                required
                inputMode="decimal"
                value={bForm.amount}
                onChange={(e) => setBForm({ ...bForm, amount: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Notas</label>
            <input
              value={bForm.notes}
              onChange={(e) => setBForm({ ...bForm, notes: e.target.value })}
              placeholder="Opcional"
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setBudgetModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              Guardar presupuesto
            </button>
          </div>
        </form>
      </Modal>

      {/* Item Budget Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title="Nuevo ítem presupuestado"
        subtitle={monthLabelEs(selectedYear, selectedMonth)}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre del concepto</label>
              <input
                required
                value={iForm.name}
                onChange={(e) => setIForm({ ...iForm, name: e.target.value })}
                placeholder="Ej. Mantenimiento vehículo"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Tipo</label>
              <select
                value={iForm.type}
                onChange={(e) => setIForm({ ...iForm, type: e.target.value as CategoryType })}
                className={INPUT_CLASS}
              >
                <option value="gasto">Gasto</option>
                <option value="ingreso">Ingreso</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Presupuestado (USD)</label>
              <input
                required
                inputMode="decimal"
                value={iForm.budgeted}
                onChange={(e) => setIForm({ ...iForm, budgeted: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Proyectado (USD)</label>
              <input
                inputMode="decimal"
                value={iForm.projected}
                onChange={(e) => setIForm({ ...iForm, projected: e.target.value })}
                placeholder="Igual al presupuestado"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Categoría vinculada</label>
            <select
              value={iForm.categoryId}
              onChange={(e) => setIForm({ ...iForm, categoryId: e.target.value })}
              className={INPUT_CLASS}
            >
              <option value="">Ninguna</option>
              {data.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              Guardar ítem
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
