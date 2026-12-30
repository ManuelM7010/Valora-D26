import React, { useMemo, useState } from 'react';
import { CreditCard as CardIcon, Edit3, Plus, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { computeCreditCardStatement } from '../../engine';
import type { CreditCard, CreditCardInput } from '../../types/domain';
import { cycleKeyFromYearMonth, formatDateDMY, getTodayISO } from '../../utils/date';
import { centsToInputString, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const CardsView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    openQuickCreate,
    createCreditCard,
    updateCreditCard,
    deleteCreditCard,
  } = useValora();

  const cycleKey = cycleKeyFromYearMonth(selectedYear, selectedMonth);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CreditCard | null>(null);

  const [form, setForm] = useState({
    name: '',
    bank: '',
    limit: '',
    initialUsed: '0',
    cutOffDay: '15',
    paymentDueDay: '5',
    network: 'Visa',
    last4Digits: '',
    color: '#1E293B',
  });

  const statements = useMemo(
    () =>
      data.creditCards.map((card) => ({
        card,
        statement: computeCreditCardStatement(
          card,
          cycleKey,
          data.transactions,
          data.commitments,
          data.commitmentPayments,
          {
            accounts: data.accounts,
            liquidityStartDate: data.settings?.liquidityStartDate,
          }
        ),
      })),
    [
      data.creditCards,
      data.accounts,
      data.settings?.liquidityStartDate,
      cycleKey,
      data.transactions,
      data.commitments,
      data.commitmentPayments,
    ]
  );

  const activeEntry = useMemo(() => {
    if (statements.length === 0) return null;
    return statements.find((s) => s.card.id === selectedCardId) ?? statements[0];
  }, [statements, selectedCardId]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      name: '',
      bank: '',
      limit: '',
      initialUsed: '0',
      cutOffDay: '15',
      paymentDueDay: '5',
      network: 'Visa',
      last4Digits: '',
      color: '#1E293B',
    });
    setModalOpen(true);
  };

  const openEditModal = (card: CreditCard) => {
    setEditing(card);
    setForm({
      name: card.name,
      bank: card.bank || '',
      limit: centsToInputString(card.limitCents),
      initialUsed: centsToInputString(card.initialUsedBalanceCents),
      cutOffDay: String(card.cutOffDay),
      paymentDueDay: String(card.paymentDueDay),
      network: card.network || 'Visa',
      last4Digits: card.last4Digits || '',
      color: card.color || '#1E293B',
    });
    setModalOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: CreditCardInput = {
      name: form.name.trim(),
      bank: form.bank.trim() || null,
      limitCents: Math.max(0, parseCurrencyToCents(form.limit)),
      initialUsedBalanceCents: Math.max(0, parseCurrencyToCents(form.initialUsed)),
      cutOffDay: Math.min(31, Math.max(1, parseInt(form.cutOffDay, 10) || 15)),
      paymentDueDay: Math.min(31, Math.max(1, parseInt(form.paymentDueDay, 10) || 5)),
      usualPaymentDay: editing?.usualPaymentDay ?? null,
      network: form.network.trim() || null,
      last4Digits: form.last4Digits.replace(/\D/g, '').slice(0, 4) || null,
      color: form.color || '#1E293B',
      isActive: editing?.isActive ?? true,
    };
    if (editing) await updateCreditCard(editing.id, payload);
    else await createCreditCard(payload);
    setModalOpen(false);
  };

  const handleDelete = async (card: CreditCard) => {
    await deleteCreditCard(card.id);
    if (selectedCardId === card.id) setSelectedCardId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Ciclo activo: <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{cycleKey}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nueva tarjeta
        </button>
      </div>

      {statements.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center">
          <CardIcon className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold">Sin tarjetas registradas</h2>
          <p className="mt-1 text-xs text-zinc-500 max-w-sm mx-auto">
            Agrega tus tarjetas con día de corte y fecha de pago para calcular automáticamente cada estado de cuenta y
            el pago para no generar intereses.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar primera tarjeta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cards Selector Column */}
          <div className="lg:col-span-4 space-y-3">
            {statements.map(({ card, statement }) => {
              const selected = activeEntry?.card.id === card.id;
              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedCardId(card.id)}
                  className={`rounded-2xl border p-4 cursor-pointer transition-colors ${
                    selected
                      ? 'border-teal-600/60 dark:border-teal-400/50 bg-white dark:bg-zinc-900'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold truncate">{card.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {card.bank || card.network || 'Crédito'}
                        {card.last4Digits ? ` · •••• ${card.last4Digits}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditModal(card)}
                        aria-label="Editar tarjeta"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(card)}
                        aria-label="Eliminar tarjeta"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-zinc-500">Pago del ciclo</p>
                      <p className="font-display text-lg font-semibold">
                        <MoneyText cents={statement.statementBalanceCents} />
                      </p>
                    </div>
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      {statement.utilizationPercent}% uso
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        statement.utilizationPercent >= 80
                          ? 'bg-red-500'
                          : statement.utilizationPercent >= 50
                            ? 'bg-amber-500'
                            : 'bg-teal-600 dark:bg-teal-400'
                      }`}
                      style={{ width: `${statement.utilizationPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Statement Detail */}
          {activeEntry && (
            <div className="lg:col-span-8 space-y-6">
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <h2 className="font-display text-xl font-semibold">{activeEntry.card.name}</h2>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Periodo {formatDateDMY(activeEntry.statement.periodStart)} –{' '}
                      {formatDateDMY(activeEntry.statement.periodEnd)} · Corte día {activeEntry.card.cutOffDay} · Vence{' '}
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">
                        {formatDateDMY(activeEntry.statement.dueDate)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickCreate({
                        type: 'pago_tarjeta',
                        creditCardId: activeEntry.card.id,
                        creditCardCycleKey: cycleKey,
                        amountCents: activeEntry.statement.statementBalanceCents,
                        concept: `Pago ${activeEntry.card.name} (${cycleKey})`,
                        date: getTodayISO(),
                        paymentMethod: 'transferencia',
                      })
                    }
                    className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Registrar abono
                  </button>
                </div>

                {activeEntry.statement.isBeforeOpening && (
                  <p className="mt-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Mes anterior a la fecha de apertura efectiva: la deuda y el saldo inicial se muestran en $0.00 sin
                    arrastrar movimientos futuros.
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <p className="text-xs text-zinc-500">Pago sin intereses</p>
                    <p className="mt-1 font-display text-lg font-semibold text-teal-700 dark:text-teal-400">
                      <MoneyText cents={activeEntry.statement.statementBalanceCents} />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500">Deuda del ciclo</p>
                    <p className="mt-1 font-display text-lg font-semibold">
                      <MoneyText cents={activeEntry.statement.totalDebtCents} />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500">Abonos aplicados</p>
                    <p className="mt-1 font-display text-lg font-semibold text-teal-700 dark:text-teal-400">
                      <MoneyText cents={activeEntry.statement.paymentsAppliedCents} />
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500">Disponible</p>
                    <p className="mt-1 font-display text-lg font-semibold">
                      <MoneyText cents={activeEntry.statement.availableCreditCents} />
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-xs">
                  <div>
                    <span className="text-zinc-500">Saldo previo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.previousBalanceCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Compras del ciclo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.purchasesCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Cuotas del ciclo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.installmentsCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Compromisos TDC:</span>{' '}
                    <MoneyText
                      cents={activeEntry.statement.projectedChargesCents ?? 0}
                      className="font-medium text-indigo-600 dark:text-indigo-400"
                    />
                  </div>
                </div>

                {!activeEntry.statement.isBeforeOpening &&
                  (activeEntry.statement.unpaidPreviousRemainderCents ?? 0) > 0 && (
                    <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                      El ciclo anterior ({activeEntry.statement.previousCycleKey}) registra un abono parcial con{' '}
                      <MoneyText
                        cents={activeEntry.statement.unpaidPreviousRemainderCents ?? 0}
                        className="font-semibold"
                      />{' '}
                      pendientes; se proyecta en la fecha de pago de ese ciclo para evitar doble conteo aquí.
                    </p>
                  )}
              </section>

              {/* Cycle Transactions & Projected TDC Commitments */}
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold">Movimientos y compromisos del ciclo</h3>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickCreate({
                        type: 'gasto',
                        paymentMethod: 'tarjeta_credito',
                        creditCardId: activeEntry.card.id,
                        creditCardCycleKey: cycleKey,
                      })
                    }
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    + Agregar compra
                  </button>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {[
                    ...activeEntry.statement.cycleTransactions,
                    ...activeEntry.statement.paymentTransactions,
                  ].length === 0 && (activeEntry.statement.projectedCharges?.length ?? 0) === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      Sin movimientos ni compromisos proyectados en este ciclo ({cycleKey}).
                    </p>
                  ) : (
                    <>
                      {[...activeEntry.statement.cycleTransactions, ...activeEntry.statement.paymentTransactions]
                        .sort((a, b) => (b.date > a.date ? 1 : -1))
                        .map((tx) => {
                          const isPayment = tx.type === 'pago_tarjeta' || tx.type === 'ingreso';
                          return (
                            <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                              <div className="min-w-0">
                                <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{tx.concept}</p>
                                <p className="text-zinc-500 dark:text-zinc-400">
                                  {formatDateDMY(tx.date)} ·{' '}
                                  {tx.type === 'pago_tarjeta'
                                    ? 'Pago aplicado (resta saldo)'
                                    : tx.type === 'ingreso'
                                      ? 'Reembolso / crédito (resta saldo)'
                                      : tx.type === 'cuota_tarjeta'
                                        ? 'Cuota registrada'
                                        : 'Compra'}
                                  {tx.status === 'planificado' ? ' · Planificado' : ' · Realizado'}
                                </p>
                              </div>
                              <MoneyText
                                cents={isPayment ? -tx.amountCents : tx.amountCents}
                                showSign={isPayment}
                                className={`font-semibold shrink-0 ${
                                  isPayment ? 'text-teal-700 dark:text-teal-400' : 'text-zinc-900 dark:text-zinc-100'
                                }`}
                              />
                            </div>
                          );
                        })}

                      {(activeEntry.statement.projectedCharges ?? []).map((item) => (
                        <div
                          key={`${item.commitmentId}-${item.periodMonth}`}
                          className="px-5 py-3 flex items-center justify-between gap-4 text-xs bg-indigo-50/30 dark:bg-indigo-950/15"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{item.title}</p>
                            <p className="text-indigo-600 dark:text-indigo-400">
                              {formatDateDMY(item.dueDate)} · Proyectado · compromiso TDC
                              {item.installmentNumber && item.totalInstallments
                                ? ` · Cuota ${item.installmentNumber}/${item.totalInstallments}`
                                : ''}
                            </p>
                          </div>
                          <MoneyText
                            cents={item.amountCents}
                            className="font-semibold shrink-0 text-indigo-700 dark:text-indigo-300"
                          />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </section>

              {!activeEntry.statement.isBeforeOpening &&
                (activeEntry.statement.outOfCycleTransactions?.length ?? 0) > 0 && (
                  <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
                    <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-semibold">
                          Fuera de este ciclo / próximos cortes
                        </h3>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Estos cargos pertenecen a otro corte y no suman al saldo de {cycleKey}.
                        </p>
                      </div>
                      <MoneyText
                        cents={activeEntry.statement.outOfCycleChargesCents ?? 0}
                        className="text-xs font-semibold text-zinc-600 dark:text-zinc-300"
                      />
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {(activeEntry.statement.outOfCycleTransactions ?? []).map(({ transaction: tx, targetCycleKey }) => {
                        const isCredit = tx.type === 'ingreso' || tx.type === 'pago_tarjeta';
                        const txDate = tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date;
                        return (
                          <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs opacity-80">
                            <div className="min-w-0">
                              <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{tx.concept}</p>
                              <p className="text-zinc-500 dark:text-zinc-400">
                                {formatDateDMY(txDate)} · Ciclo {targetCycleKey}
                                {tx.type === 'cuota_tarjeta' ? ' · Cuota' : isCredit ? ' · Abono' : ' · Compra'}
                                {tx.status === 'planificado' ? ' · Planificado' : ' · Realizado'}
                              </p>
                            </div>
                            <MoneyText
                              cents={isCredit ? -tx.amountCents : tx.amountCents}
                              showSign={isCredit}
                              className="font-medium shrink-0 text-zinc-600 dark:text-zinc-300"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Credit Card Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar tarjeta' : 'Nueva tarjeta de crédito'}
        subtitle="Define el límite, día de corte y día límite de pago."
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre de la tarjeta</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Visa Platinum"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Banco emisor</label>
              <input
                value={form.bank}
                onChange={(e) => setForm({ ...form, bank: e.target.value })}
                placeholder="Opcional"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Límite de crédito (USD)</label>
              <input
                required
                inputMode="decimal"
                value={form.limit}
                onChange={(e) => setForm({ ...form, limit: e.target.value })}
                placeholder="2000.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Saldo utilizado inicial (USD)</label>
              <input
                inputMode="decimal"
                value={form.initialUsed}
                onChange={(e) => setForm({ ...form, initialUsed: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className={LABEL_CLASS}>Día de corte</label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={form.cutOffDay}
                onChange={(e) => setForm({ ...form, cutOffDay: e.target.value })}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Día de pago</label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={form.paymentDueDay}
                onChange={(e) => setForm({ ...form, paymentDueDay: e.target.value })}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Red</label>
              <select
                value={form.network}
                onChange={(e) => setForm({ ...form, network: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="Visa">Visa</option>
                <option value="Mastercard">Mastercard</option>
                <option value="American Express">Amex</option>
                <option value="Otra">Otra</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Últimos 4</label>
              <input
                maxLength={4}
                value={form.last4Digits}
                onChange={(e) => setForm({ ...form, last4Digits: e.target.value.replace(/\D/g, '') })}
                placeholder="4242"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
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
              {editing ? 'Guardar cambios' : 'Crear tarjeta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
