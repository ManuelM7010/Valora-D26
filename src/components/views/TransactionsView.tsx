import React, { useMemo, useState } from 'react';
import { Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import {
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
} from '../../types/domain';
import { formatDateDMY, isSameMonth } from '../../utils/date';
import { monthLabelEs } from '../../utils/format';
import { MoneyText } from '../shared/MoneyText';
import { TransactionModal } from '../shared/TransactionModal';

export const TransactionsView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    searchQuery,
    setSearchQuery,
    openQuickCreate,
    deleteTransaction,
  } = useValora();

  const [scopeAllDates, setScopeAllDates] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const accountMap = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const cardMap = useMemo(() => new Map(data.creditCards.map((c) => [c.id, c])), [data.creditCards]);
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.transactions.filter((tx) => {
      if (!scopeAllDates && !isSameMonth(tx.realDate || tx.date, selectedYear, selectedMonth)) return false;
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (q) {
        const catName = tx.categoryId ? catMap.get(tx.categoryId)?.name ?? '' : '';
        const haystack = `${tx.concept} ${tx.notes ?? ''} ${tx.externalRef ?? ''} ${catName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [data.transactions, scopeAllDates, selectedYear, selectedMonth, statusFilter, typeFilter, searchQuery, catMap]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.status === 'cancelado') continue;
      if (tx.type === 'ingreso' || tx.type === 'retiro_ahorro') income += tx.amountCents;
      else if (tx.type !== 'transferencia' && tx.type !== 'pago_tarjeta') expense += tx.amountCents;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* Search & Filters */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por concepto, nota, categoría o referencia externa..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 pl-9 pr-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TransactionStatus)}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
          >
            <option value="all">Todos los estados</option>
            {(Object.keys(TRANSACTION_STATUS_LABELS) as TransactionStatus[]).map((s) => (
              <option key={s} value={s}>
                {TRANSACTION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
          >
            <option value="all">Todos los tipos</option>
            {(Object.keys(TRANSACTION_TYPE_LABELS) as TransactionType[]).map((t) => (
              <option key={t} value={t}>
                {TRANSACTION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => openQuickCreate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScopeAllDates((v) => !v)}
              className="text-teal-700 dark:text-teal-400 font-medium hover:underline cursor-pointer"
            >
              {scopeAllDates ? 'Mostrar solo mes actual' : 'Buscar en todo el historial'}
            </button>
            <span className="text-zinc-400">·</span>
            <span className="text-zinc-500">
              {filtered.length} registro{filtered.length === 1 ? '' : 's'} (
              {scopeAllDates ? 'Histórico' : monthLabelEs(selectedYear, selectedMonth)})
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span>
              <span className="text-zinc-500">Ingresos:</span>{' '}
              <MoneyText cents={totals.income} className="text-teal-700 dark:text-teal-400 font-medium" />
            </span>
            <span>
              <span className="text-zinc-500">Gastos:</span> <MoneyText cents={totals.expense} className="font-medium" />
            </span>
            <span className="hidden sm:inline">
              <span className="text-zinc-500">Neto:</span>{' '}
              <MoneyText cents={totals.net} showSign className="font-semibold" />
            </span>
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
                <th className="py-3 px-3 hidden md:table-cell">Cuenta / Tarjeta</th>
                <th className="py-3 px-3 hidden lg:table-cell">Estado</th>
                <th className="py-3 px-3 text-right">Monto</th>
                <th className="py-3 pl-3 pr-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-zinc-500">
                    No se encontraron movimientos con los filtros actuales.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const isIncome = tx.type === 'ingreso' || tx.type === 'retiro_ahorro';
                  const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
                  const acc = tx.accountId ? accountMap.get(tx.accountId) : undefined;
                  const card = tx.creditCardId ? cardMap.get(tx.creditCardId) : undefined;
                  const sourceLabel = card ? card.name : acc ? acc.name : '—';

                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors ${
                        tx.status === 'cancelado' ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 font-mono whitespace-nowrap">
                        {formatDateDMY(tx.realDate || tx.date)}
                      </td>
                      <td className="py-3 px-3 max-w-[280px]">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{tx.concept}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {TRANSACTION_TYPE_LABELS[tx.type]}
                          {cat ? ` · ${cat.name}` : ''}
                          {tx.subcategory ? ` / ${tx.subcategory}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell text-zinc-600 dark:text-zinc-300 truncate max-w-[160px]">
                        {sourceLabel}
                        {tx.creditCardCycleKey ? ` (${tx.creditCardCycleKey})` : ''}
                      </td>
                      <td className="py-3 px-3 hidden lg:table-cell">
                        <span
                          className={
                            tx.status === 'borrador'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : tx.status === 'realizado'
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-zinc-500'
                          }
                        >
                          {TRANSACTION_STATUS_LABELS[tx.status]}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <MoneyText
                          cents={isIncome ? tx.amountCents : tx.type === 'transferencia' ? tx.amountCents : -tx.amountCents}
                          showSign={tx.type !== 'transferencia'}
                          className={`font-semibold ${
                            isIncome
                              ? 'text-teal-700 dark:text-teal-400'
                              : tx.type === 'transferencia'
                                ? 'text-zinc-500'
                                : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        />
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingTx(tx)}
                            aria-label="Editar movimiento"
                            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTransaction(tx.id)}
                            aria-label="Eliminar movimiento"
                            className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TransactionModal open={Boolean(editingTx)} editing={editingTx} onClose={() => setEditingTx(null)} />
    </div>
  );
};
