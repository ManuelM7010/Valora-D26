import React, { useMemo, useState } from 'react';
import { Ban, CalendarClock, CheckCircle2, CreditCard, Edit3, Landmark, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import {
  getEffectivePaidInstallments,
  getHistoricalInstallmentsBase,
  getRealizedPaymentsFrom2027Count,
  reconcileCommitmentsForMonth,
} from '../../engine';
import {
  COMMITMENT_KIND_LABELS,
  PAYMENT_METHOD_LABELS,
  type Commitment,
  type CommitmentInput,
  type CommitmentKind,
  type CommitmentReconciliation,
} from '../../types/domain';
import { formatDateDMY, getTodayISO } from '../../utils/date';
import { centsToInputString, monthLabelEs, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const CommitmentsView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    createCommitment,
    updateCommitment,
    deleteCommitment,
    payCommitmentPeriod,
    updateCommitmentPaymentStatus,
  } = useValora();

  const [kindFilter, setKindFilter] = useState<'all' | CommitmentKind>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Commitment | null>(null);

  const [payTarget, setPayTarget] = useState<CommitmentReconciliation | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [payForm, setPayForm] = useState({
    paidDate: getTodayISO(),
    amount: '',
    cycleKey: '',
    notes: '',
  });

  const [form, setForm] = useState({
    kind: 'service' as CommitmentKind,
    title: '',
    provider: '',
    categoryId: '',
    paymentMethod: 'transferencia',
    accountId: '',
    creditCardId: '',
    frequency: 'mensual',
    billingDay: '15',
    estimatedAmount: '',
    totalInstallments: '',
    paidInstallments: '0',
    startDate: getTodayISO(),
    endDate: '',
    isIndefinite: true,
    notes: '',
  });

  const reconciliations = useMemo(() => {
    const all = reconcileCommitmentsForMonth(
      selectedYear,
      selectedMonth,
      data.commitments,
      data.transactions,
      data.commitmentPayments,
      data.creditCards
    );
    if (kindFilter === 'all') return all;
    return all.filter((r) => r.commitment.kind === kindFilter);
  }, [selectedYear, selectedMonth, data.commitments, data.transactions, data.commitmentPayments, data.creditCards, kindFilter]);

  const totals = useMemo(() => {
    const expected = reconciliations.reduce((s, r) => s + r.expectedAmountCents, 0);
    const paid = reconciliations.reduce((s, r) => s + r.paidAmountCents, 0);
    const bankPending = reconciliations
      .filter((r) => !r.isCreditCard && r.status !== 'conciliado' && r.status !== 'omitido')
      .reduce((s, r) => s + Math.max(0, r.expectedAmountCents - r.paidAmountCents), 0);
    const cardPending = reconciliations
      .filter((r) => r.isCreditCard && r.status !== 'conciliado' && r.status !== 'omitido')
      .reduce((s, r) => s + Math.max(0, r.expectedAmountCents - r.paidAmountCents), 0);
    return { expected, paid, pending: Math.max(0, expected - paid), bankPending, cardPending };
  }, [reconciliations]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      kind: 'service',
      title: '',
      provider: '',
      categoryId: '',
      paymentMethod: 'transferencia',
      accountId: data.accounts[0]?.id ?? '',
      creditCardId: '',
      frequency: 'mensual',
      billingDay: '15',
      estimatedAmount: '',
      totalInstallments: '',
      paidInstallments: '0',
      startDate: getTodayISO(),
      endDate: '',
      isIndefinite: true,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: Commitment) => {
    setEditing(c);
    setForm({
      kind: c.kind,
      title: c.title,
      provider: c.provider || '',
      categoryId: c.categoryId || '',
      paymentMethod: c.paymentMethod || (c.creditCardId ? 'tarjeta_credito' : 'transferencia'),
      accountId: c.accountId || '',
      creditCardId: c.creditCardId || '',
      frequency: c.frequency || 'mensual',
      billingDay: String(c.billingDay ?? 1),
      estimatedAmount: centsToInputString(c.estimatedAmountCents),
      totalInstallments: c.totalInstallments ? String(c.totalInstallments) : '',
      paidInstallments: String(c.paidInstallments),
      startDate: c.startDate.slice(0, 10),
      endDate: c.endDate ? c.endDate.slice(0, 10) : '',
      isIndefinite: c.isIndefinite,
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const openPayModal = (rec: CommitmentReconciliation) => {
    const remainingCents = Math.max(0, rec.expectedAmountCents - rec.paidAmountCents);
    const today = getTodayISO();
    const defaultPaidDate = rec.periodMonth.slice(0, 7) > today.slice(0, 7) ? rec.dueDate : today;
    setPayTarget(rec);
    setPayForm({
      paidDate: defaultPaidDate,
      amount: centsToInputString(remainingCents > 0 ? remainingCents : rec.expectedAmountCents),
      cycleKey: rec.isCreditCard ? rec.cardCycleKey || rec.periodMonth.slice(0, 7) : '',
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
        commitmentId: payTarget.commitment.id,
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

  const handleToggleOmit = async (rec: CommitmentReconciliation) => {
    const nextStatus = rec.paymentStatus === 'omitido' ? 'pendiente' : 'omitido';
    await updateCommitmentPaymentStatus({
      commitmentId: rec.commitment.id,
      periodMonth: rec.periodMonth,
      status: nextStatus,
      cycleKey: rec.cardCycleKey,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const estCents = Math.max(0, parseCurrencyToCents(form.estimatedAmount));
    const totalInst = !form.isIndefinite && form.totalInstallments ? Math.max(1, parseInt(form.totalInstallments, 10)) : null;
    const isCardMethod = form.paymentMethod === 'tarjeta_credito';

    const payload: CommitmentInput = {
      kind: form.kind,
      title: form.title.trim(),
      provider: form.provider.trim() || null,
      categoryId: form.categoryId || null,
      paymentMethod: form.paymentMethod || null,
      accountId: isCardMethod ? null : form.accountId || null,
      creditCardId: isCardMethod ? form.creditCardId || null : null,
      frequency: form.frequency,
      billingDay: Math.min(31, Math.max(1, parseInt(form.billingDay, 10) || 1)),
      estimatedAmountCents: estCents,
      totalAmountCents: totalInst ? estCents * totalInst : editing?.totalAmountCents ?? null,
      remainingBalanceCents: editing?.remainingBalanceCents ?? null,
      totalInstallments: totalInst,
      paidInstallments: Math.max(0, parseInt(form.paidInstallments, 10) || 0),
      startDate: form.startDate,
      endDate: form.isIndefinite ? null : form.endDate || null,
      nextDueDate: editing?.nextDueDate ?? null,
      status: editing?.status ?? 'activo',
      isIndefinite: form.isIndefinite,
      monthlyOverrides: editing?.monthlyOverrides ?? {},
      notes: form.notes.trim() || null,
    };

    if (editing) await updateCommitment(editing.id, payload);
    else await createCommitment(payload);
    setModalOpen(false);
  };

  const statusMeta = (rec: CommitmentReconciliation) => {
    if (rec.paymentStatus === 'realizado' || rec.status === 'conciliado') {
      return { text: 'Realizado', cls: 'text-teal-700 dark:text-teal-400' };
    }
    if (rec.paymentStatus === 'omitido' || rec.status === 'omitido') {
      return { text: 'Omitido', cls: 'text-zinc-400' };
    }
    if (rec.status === 'parcial') {
      return { text: 'Parcial', cls: 'text-amber-600 dark:text-amber-400' };
    }
    if (rec.status === 'vencido') {
      return { text: 'Pendiente · vencido', cls: 'text-red-600 dark:text-red-400' };
    }
    return { text: 'Pendiente', cls: 'text-zinc-600 dark:text-zinc-400' };
  };

  const cardMap = useMemo(() => new Map(data.creditCards.map((c) => [c.id, c])), [data.creditCards]);

  return (
    <div className="space-y-6">
      {/* Totals Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Previsto ({monthLabelEs(selectedYear, selectedMonth)})</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={totals.expected} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {reconciliations.length} compromiso{reconciliations.length === 1 ? '' : 's'} activo{reconciliations.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Realizado</p>
          <p className="mt-2 font-display text-xl font-semibold text-teal-700 dark:text-teal-400">
            <MoneyText cents={totals.paid} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Conciliado en el mes</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Pendiente flujo banco</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={totals.bankPending} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Impacta liquidez proyectada</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Pendiente en TDC</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={totals.cardPending} />
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">No afecta caja hasta pagar TDC</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-x-auto">
          {(['all', 'installment', 'loan', 'subscription', 'service'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                kindFilter === k
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {k === 'all' ? 'Todos' : COMMITMENT_KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Nuevo compromiso
        </button>
      </div>

      {reconciliations.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center">
          <CalendarClock className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold">Sin compromisos proyectados en este mes</h2>
          <p className="mt-1 text-xs text-zinc-500 max-w-md mx-auto">
            Define tus cuotas, préstamos, suscripciones o servicios una sola vez y Valora los proyecta según plazo,
            fechas y método de pago sin recrearlos cada mes.
          </p>
        </div>
      ) : (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 pl-5 pr-3">Compromiso y ruteo</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Vencimiento</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3 text-right">Previsto</th>
                  <th className="py-3 px-3 text-right">Pagado</th>
                  <th className="py-3 pl-3 pr-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                {reconciliations.map((rec) => {
                  const st = statusMeta(rec);
                  const c = rec.commitment;
                  const cardName = c.creditCardId ? cardMap.get(c.creditCardId)?.name : null;
                  const canPay = rec.paymentStatus !== 'realizado' && rec.paymentStatus !== 'omitido' && rec.status !== 'conciliado';
                  return (
                    <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">{c.title}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {COMMITMENT_KIND_LABELS[c.kind]}
                          {c.provider ? ` · ${c.provider}` : ''}
                          {rec.installmentLabel ? ` · ${rec.installmentLabel}` : ''}
                          {!c.isIndefinite && c.totalInstallments != null && c.totalInstallments > 0
                            ? ` · Base hist. ${getHistoricalInstallmentsBase(c, data.commitmentPayments)}`
                            : ''}
                        </p>
                        <p
                          className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium ${
                            rec.isCreditCard
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {rec.isCreditCard ? (
                            <CreditCard className="w-3 h-3 shrink-0" />
                          ) : (
                            <Landmark className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            {rec.routingLabel}
                            {rec.isCreditCard && cardName ? ` (${cardName})` : ''}
                            {rec.isCreditCard && rec.cardCycleKey ? ` · Ciclo ${rec.cardCycleKey}` : ''}
                          </span>
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono hidden sm:table-cell whitespace-nowrap">
                        {formatDateDMY(rec.dueDate)}
                      </td>
                      <td className={`py-3 px-3 font-medium whitespace-nowrap ${st.cls}`}>{st.text}</td>
                      <td className="py-3 px-3 text-right">
                        <MoneyText cents={rec.expectedAmountCents} />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <MoneyText
                          cents={rec.paidAmountCents}
                          className={
                            rec.paidAmountCents > 0
                              ? 'text-teal-700 dark:text-teal-400 font-medium'
                              : 'text-zinc-400'
                          }
                        />
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canPay && (
                            <button
                              type="button"
                              onClick={() => openPayModal(rec)}
                              title="Registrar pago del periodo"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Pagar</span>
                            </button>
                          )}
                          {rec.paymentStatus !== 'realizado' && rec.status !== 'conciliado' && (
                            <button
                              type="button"
                              onClick={() => handleToggleOmit(rec)}
                              title={rec.paymentStatus === 'omitido' ? 'Restaurar a pendiente' : 'Omitir este mes'}
                              aria-label={rec.paymentStatus === 'omitido' ? 'Restaurar compromiso' : 'Omitir compromiso'}
                              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              {rec.paymentStatus === 'omitido' ? (
                                <RotateCcw className="w-3.5 h-3.5" />
                              ) : (
                                <Ban className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label="Editar compromiso"
                            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCommitment(c.id)}
                            aria-label="Eliminar compromiso"
                            className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Quick Pay Modal (invokes pay_commitment_period RPC) */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => !isPaying && setPayTarget(null)}
        title="Confirmar pago del compromiso"
        subtitle={
          payTarget
            ? `${payTarget.commitment.title} · Periodo ${monthLabelEs(selectedYear, selectedMonth)}`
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
              {payTarget.installmentLabel ? ` · ${payTarget.installmentLabel}` : ''}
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
                  El cargo se registra en el estado de cuenta de la tarjeta sin descontar liquidez bancaria hasta el pago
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

      {/* Create / Edit Commitment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar compromiso' : 'Nuevo compromiso'}
        subtitle="Configúralo una sola vez: Valora proyecta cada mes según plazo y método de pago."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Tipo</label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as CommitmentKind })}
                className={INPUT_CLASS}
              >
                {(Object.keys(COMMITMENT_KIND_LABELS) as CommitmentKind[]).map((k) => (
                  <option key={k} value={k}>
                    {COMMITMENT_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Frecuencia</label>
              <select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="mensual">Mensual</option>
                <option value="quincenal">Quincenal</option>
                <option value="semanal">Semanal</option>
                <option value="bimestral">Bimestral</option>
                <option value="trimestral">Trimestral</option>
                <option value="anual">Anual</option>
                <option value="unica">Única</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Título</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ej. Internet hogar, Crédito auto"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Proveedor</label>
              <input
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value })}
                placeholder="Opcional"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={LABEL_CLASS}>Monto estimado (USD)</label>
              <input
                required
                inputMode="decimal"
                value={form.estimatedAmount}
                onChange={(e) => setForm({ ...form, estimatedAmount: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Día de cobro</label>
              <input
                type="number"
                min={1}
                max={31}
                value={form.billingDay}
                onChange={(e) => setForm({ ...form, billingDay: e.target.value })}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Método de pago</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className={INPUT_CLASS}
              >
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {form.paymentMethod === 'tarjeta_credito' ? (
              <div>
                <label className={LABEL_CLASS}>Tarjeta vinculada (TDC)</label>
                <select
                  value={form.creditCardId}
                  onChange={(e) => setForm({ ...form, creditCardId: e.target.value })}
                  className={INPUT_CLASS}
                >
                  <option value="">Selecciona tarjeta</option>
                  {data.creditCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className={LABEL_CLASS}>Cuenta predeterminada</label>
                <select
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                  className={INPUT_CLASS}
                >
                  <option value="">Ninguna</option>
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className={LABEL_CLASS}>Categoría</label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className={LABEL_CLASS}>Fecha inicio</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 mt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isIndefinite}
                onChange={(e) => setForm({ ...form, isIndefinite: e.target.checked })}
                className="rounded border-zinc-300 dark:border-zinc-700"
              />
              Compromiso indefinido (sin fecha fin ni total de cuotas)
            </label>
          </div>

          {!form.isIndefinite && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={LABEL_CLASS}>Fecha fin (opcional)</label>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Total de cuotas</label>
                <input
                  type="number"
                  min={1}
                  value={form.totalInstallments}
                  onChange={(e) => setForm({ ...form, totalInstallments: e.target.value })}
                  placeholder="12"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Cuotas pagadas (base ≤ 12/2026)</label>
                <input
                  type="number"
                  min={0}
                  value={form.paidInstallments}
                  onChange={(e) => setForm({ ...form, paidInstallments: e.target.value })}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </div>
          )}

          {editing && !editing.isIndefinite && editing.totalInstallments != null && editing.totalInstallments > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-3.5 text-xs space-y-1">
              <p className="font-medium text-zinc-800 dark:text-zinc-200">Referencia histórica</p>
              <p className="text-zinc-600 dark:text-zinc-400">
                Base previa a 2027:{' '}
                <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                  {getHistoricalInstallmentsBase(editing, data.commitmentPayments)}
                </span>{' '}
                · Realizadas desde 01/2027:{' '}
                <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                  {getRealizedPaymentsFrom2027Count(editing.id, data.commitmentPayments)}
                </span>{' '}
                · Avance efectivo:{' '}
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                  {getEffectivePaidInstallments(editing, data.commitmentPayments)}/{editing.totalInstallments}
                </span>
              </p>
              <p className="text-[11px] text-zinc-500">
                Las cuotas históricas (≤ 11/2026 o previas a la apertura efectiva) son solo referencia y están excluidas
                del flujo de caja y cierre mensual.
              </p>
            </div>
          )}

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
              {editing ? 'Guardar cambios' : 'Crear compromiso'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
