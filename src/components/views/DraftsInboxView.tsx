import React, { useMemo, useState } from 'react';
import { Check, Inbox, Plus, Trash2, X } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { resolveCardCycleKey } from '../../engine';
import { TRANSACTION_TYPE_LABELS, type Transaction, type TransactionInput } from '../../types/domain';
import { formatDateDMY } from '../../utils/date';
import { centsToInputString, parseCurrencyToCents } from '../../utils/format';

interface DraftEditState {
  concept: string;
  amount: string;
  date: string;
  categoryId: string;
  accountId: string;
  creditCardId: string;
  creditCardCycleKey: string;
  commitmentId: string;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100';

export const DraftsInboxView: React.FC = () => {
  const { data, approveDraft, discardDraft, openQuickCreate } = useValora();

  const drafts = useMemo(
    () =>
      data.transactions
        .filter((tx) => tx.status === 'borrador')
        .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)),
    [data.transactions]
  );

  const [edits, setEdits] = useState<Record<string, DraftEditState>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const getEditState = (tx: Transaction): DraftEditState => {
    const existing = edits[tx.id];
    if (existing) return existing;
    return {
      concept: tx.concept,
      amount: centsToInputString(tx.amountCents),
      date: tx.date.slice(0, 10),
      categoryId: tx.categoryId || '',
      accountId: tx.accountId || '',
      creditCardId: tx.creditCardId || '',
      creditCardCycleKey: tx.creditCardCycleKey || '',
      commitmentId: tx.commitmentId || '',
    };
  };

  const patchEdit = (tx: Transaction, partial: Partial<DraftEditState>) => {
    const current = getEditState(tx);
    const next = { ...current, ...partial };
    if (partial.creditCardId && !next.creditCardCycleKey) {
      const card = data.creditCards.find((c) => c.id === partial.creditCardId);
      if (card) next.creditCardCycleKey = resolveCardCycleKey(card, next.date);
    }
    setEdits((prev) => ({ ...prev, [tx.id]: next }));
  };

  const handleApprove = async (tx: Transaction) => {
    const st = getEditState(tx);
    const amountCents = Math.abs(parseCurrencyToCents(st.amount));
    if (amountCents <= 0 || !st.concept.trim()) return;

    const patch: Partial<TransactionInput> = {
      concept: st.concept.trim(),
      amountCents,
      date: st.date,
      realDate: st.date,
      categoryId: st.categoryId || null,
      accountId: st.accountId || null,
      creditCardId: st.creditCardId || null,
      creditCardCycleKey: st.creditCardId && st.creditCardCycleKey ? st.creditCardCycleKey : null,
      commitmentId: st.commitmentId || null,
    };

    setBusyId(tx.id);
    try {
      await approveDraft(tx.id, patch);
      setEdits((prev) => {
        const copy = { ...prev };
        delete copy[tx.id];
        return copy;
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDiscard = async (tx: Transaction, mode: 'cancel' | 'delete') => {
    setBusyId(tx.id);
    try {
      await discardDraft(tx.id, mode);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Revisión humana de movimientos con <code className="font-mono text-xs">status = 'borrador'</code>, listos
            para validar ingresos manuales o registros externos con <code className="font-mono text-xs">external_ref</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openQuickCreate({ status: 'borrador', origin: 'bandeja_manual' })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Crear borrador
        </button>
      </div>

      {drafts.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center">
          <Inbox className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold">Bandeja al día</h2>
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
            No hay borradores pendientes de revisión. Cuando registres un borrador manual o un agente externo escriba en{' '}
            <code className="font-mono">transactions</code> con estado borrador, aparecerá aquí para que lo apruebes o
            descartes.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {drafts.map((tx) => {
            const st = getEditState(tx);
            const busy = busyId === tx.id;

            return (
              <article
                key={tx.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium text-amber-700 dark:text-amber-400">Borrador</span>
                    <span aria-hidden="true">·</span>
                    <span>{TRANSACTION_TYPE_LABELS[tx.type]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateDMY(tx.date)}</span>
                    {tx.origin && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Origen: {tx.origin}</span>
                      </>
                    )}
                    {tx.externalRef && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Ref: {tx.externalRef}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-zinc-500 mb-1">Concepto</label>
                    <input
                      value={st.concept}
                      onChange={(e) => patchEdit(tx, { concept: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Monto (USD)</label>
                    <input
                      inputMode="decimal"
                      value={st.amount}
                      onChange={(e) => patchEdit(tx, { amount: e.target.value })}
                      className={`${INPUT_CLASS} font-mono text-right`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={st.date}
                      onChange={(e) => patchEdit(tx, { date: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Categoría</label>
                    <select
                      value={st.categoryId}
                      onChange={(e) => patchEdit(tx, { categoryId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      <option value="">Sin categoría</option>
                      {data.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Cuenta</label>
                    <select
                      value={st.accountId}
                      onChange={(e) => patchEdit(tx, { accountId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      <option value="">Sin cuenta</option>
                      {data.accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Tarjeta</label>
                    <select
                      value={st.creditCardId}
                      onChange={(e) => patchEdit(tx, { creditCardId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      <option value="">Ninguna</option>
                      {data.creditCards.map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Ciclo tarjeta</label>
                    <input
                      type="month"
                      value={st.creditCardCycleKey}
                      onChange={(e) => patchEdit(tx, { creditCardCycleKey: e.target.value })}
                      disabled={!st.creditCardId}
                      className={`${INPUT_CLASS} font-mono disabled:opacity-45`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-500 mb-1">Compromiso</label>
                    <select
                      value={st.commitmentId}
                      onChange={(e) => patchEdit(tx, { commitmentId: e.target.value })}
                      className={INPUT_CLASS}
                    >
                      <option value="">Ninguno</option>
                      {data.commitments.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {tx.notes && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">Nota: {tx.notes}</p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDiscard(tx, 'delete')}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDiscard(tx, 'cancel')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApprove(tx)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Aprobar y contabilizar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
