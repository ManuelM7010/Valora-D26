import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Edit3, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { computeSavingsBalanceCents } from '../../engine';
import type { SavingsAccount, SavingsAccountInput } from '../../types/domain';
import { formatDateDMY, getTodayISO } from '../../utils/date';
import { centsToInputString, formatPercent, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const SavingsView: React.FC = () => {
  const { data, createSavings, updateSavings, deleteSavings, openQuickCreate } = useValora();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsAccount | null>(null);

  const [form, setForm] = useState({
    name: '',
    category: 'Reserva',
    targetAmount: '',
    initialBalance: '0',
    monthlyContribution: '0',
    targetDate: '',
    notes: '',
  });

  const activeGoals = useMemo(
    () =>
      data.savingsAccounts
        .filter((s) => !s.isArchived)
        .map((s) => ({
          goal: s,
          balanceCents: computeSavingsBalanceCents(s, data.transactions),
        })),
    [data.savingsAccounts, data.transactions]
  );

  const totalSaved = activeGoals.reduce((sum, g) => sum + g.balanceCents, 0);
  const totalTarget = activeGoals.reduce((sum, g) => sum + g.goal.targetAmountCents, 0);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'Reserva',
      targetAmount: '',
      initialBalance: '0',
      monthlyContribution: '0',
      targetDate: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (g: SavingsAccount) => {
    setEditing(g);
    setForm({
      name: g.name,
      category: g.category || '',
      targetAmount: centsToInputString(g.targetAmountCents),
      initialBalance: centsToInputString(g.initialBalanceCents),
      monthlyContribution: centsToInputString(g.monthlyPlannedContributionCents),
      targetDate: g.targetDate?.slice(0, 10) || '',
      notes: g.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const initialCents = Math.max(0, parseCurrencyToCents(form.initialBalance));
    const payload: SavingsAccountInput = {
      name: form.name.trim(),
      category: form.category.trim() || null,
      targetAmountCents: Math.max(0, parseCurrencyToCents(form.targetAmount)),
      initialBalanceCents: initialCents,
      currentBalanceCents: editing ? editing.currentBalanceCents : initialCents,
      monthlyPlannedContributionCents: Math.max(0, parseCurrencyToCents(form.monthlyContribution)),
      targetDate: form.targetDate || null,
      color: editing?.color ?? '#0284C7',
      icon: editing?.icon ?? 'piggy-bank',
      notes: form.notes.trim() || null,
      isArchived: editing?.isArchived ?? false,
    };
    if (editing) await updateSavings(editing.id, payload);
    else await createSavings(payload);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div>
            <p className="text-xs text-zinc-500">Total acumulado</p>
            <p className="font-display text-2xl font-semibold text-teal-700 dark:text-teal-400">
              <MoneyText cents={totalSaved} />
            </p>
          </div>
          {totalTarget > 0 && (
            <div>
              <p className="text-xs text-zinc-500">Meta global</p>
              <p className="font-display text-2xl font-semibold">
                <MoneyText cents={totalTarget} />{' '}
                <span className="font-mono text-sm font-normal text-zinc-500">
                  ({formatPercent(totalSaved, totalTarget)})
                </span>
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nueva meta
        </button>
      </div>

      {activeGoals.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center">
          <PiggyBank className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold">Crea tu primera meta de ahorro</h2>
          <p className="mt-1 text-xs text-zinc-500 max-w-sm mx-auto">
            Separa tu fondo de emergencia, vacaciones o inversiones en bolsillos con aportes planificados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {activeGoals.map(({ goal, balanceCents }) => {
            const pct =
              goal.targetAmountCents > 0
                ? Math.min(100, Math.round((balanceCents / goal.targetAmountCents) * 100))
                : 0;
            return (
              <article
                key={goal.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold truncate">{goal.name}</h3>
                      <p className="text-xs text-zinc-500">
                        {goal.category || 'Ahorro'}
                        {goal.targetDate ? ` · Meta ${formatDateDMY(goal.targetDate)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(goal)}
                        aria-label="Editar meta"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSavings(goal.id)}
                        aria-label="Eliminar meta"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <p className="font-display text-2xl font-semibold">
                      <MoneyText cents={balanceCents} />
                    </p>
                    <span className="font-mono text-xs text-zinc-500">{pct}%</span>
                  </div>

                  <div className="mt-2 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div className="h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: `${pct}%` }} />
                  </div>

                  <p className="mt-2 text-xs text-zinc-500">
                    Objetivo: <MoneyText cents={goal.targetAmountCents} /> · Aporte mensual:{' '}
                    <MoneyText cents={goal.monthlyPlannedContributionCents} />
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() =>
                      openQuickCreate({
                        type: 'aporte_ahorro',
                        savingsAccountId: goal.id,
                        concept: `Aporte a ${goal.name}`,
                        amountCents: goal.monthlyPlannedContributionCents || undefined,
                        date: getTodayISO(),
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-50 dark:bg-teal-500/10 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-500/20 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Aportar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickCreate({
                        type: 'retiro_ahorro',
                        savingsAccountId: goal.id,
                        concept: `Retiro de ${goal.name}`,
                        date: getTodayISO(),
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    Retirar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar meta de ahorro' : 'Nueva meta de ahorro'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre de la meta</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Fondo de emergencia"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Categoría</label>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="Reserva, Viaje, Inversión..."
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={LABEL_CLASS}>Objetivo (USD)</label>
              <input
                required
                inputMode="decimal"
                value={form.targetAmount}
                onChange={(e) => setForm({ ...form, targetAmount: e.target.value })}
                placeholder="5000.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Saldo inicial (USD)</label>
              <input
                inputMode="decimal"
                value={form.initialBalance}
                onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Aporte mensual (USD)</label>
              <input
                inputMode="decimal"
                value={form.monthlyContribution}
                onChange={(e) => setForm({ ...form, monthlyContribution: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Fecha objetivo (opcional)</label>
            <input
              type="date"
              value={form.targetDate}
              onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Notas</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              {editing ? 'Guardar cambios' : 'Crear meta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
