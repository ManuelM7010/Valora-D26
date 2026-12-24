import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Edit3, Plus, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { reconcileCommitmentsForMonth } from '../../engine';
import {
  COMMITMENT_KIND_LABELS,
  type Commitment,
  type CommitmentInput,
  type CommitmentKind,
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
    openQuickCreate,
    createCommitment,
    updateCommitment,
    deleteCommitment,
  } = useValora();

  const [kindFilter, setKindFilter] = useState<'all' | CommitmentKind>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Commitment | null>(null);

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
    isIndefinite: true,
    notes: '',
  });

  const reconciliations = useMemo(() => {
    const all = reconcileCommitmentsForMonth(selectedYear, selectedMonth, data.commitments, data.transactions);
    if (kindFilter === 'all') return all;
    return all.filter((r) => r.commitment.kind === kindFilter);
  }, [selectedYear, selectedMonth, data.commitments, data.transactions, kindFilter]);

  const totals = useMemo(() => {
    const expected = reconciliations.reduce((s, r) => s + r.expectedAmountCents, 0);
    const paid = reconciliations.reduce((s, r) => s + r.paidAmountCents, 0);
    return { expected, paid, pending: Math.max(0, expected - paid) };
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
      paymentMethod: c.paymentMethod || 'transferencia',
      accountId: c.accountId || '',
      creditCardId: c.creditCardId || '',
      frequency: c.frequency || 'mensual',
      billingDay: String(c.billingDay ?? 1),
      estimatedAmount: centsToInputString(c.estimatedAmountCents),
      totalInstallments: c.totalInstallments ? String(c.totalInstallments) : '',
      paidInstallments: String(c.paidInstallments),
      startDate: c.startDate.slice(0, 10),
      isIndefinite: c.isIndefinite,
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const estCents = Math.max(0, parseCurrencyToCents(form.estimatedAmount));
    const totalInst = form.totalInstallments ? Math.max(1, parseInt(form.totalInstallments, 10)) : null;

    const payload: CommitmentInput = {
      kind: form.kind,
      title: form.title.trim(),
      provider: form.provider.trim() || null,
      categoryId: form.categoryId || null,
      paymentMethod: form.paymentMethod || null,
      accountId: form.accountId || null,
      creditCardId: form.creditCardId || null,
      frequency: form.frequency,
      billingDay: Math.min(31, Math.max(1, parseInt(form.billingDay, 10) || 1)),
      estimatedAmountCents: estCents,
      totalAmountCents: totalInst ? estCents * totalInst : editing?.totalAmountCents ?? null,
      remainingBalanceCents: editing?.remainingBalanceCents ?? null,
      totalInstallments: totalInst,
      paidInstallments: Math.max(0, parseInt(form.paidInstallments, 10) || 0),
      startDate: form.startDate,
      endDate: editing?.endDate ?? null,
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

  const statusLabel = (s: string) => {
    switch (s) {
      case 'conciliado':
        return { text: 'Conciliado', cls: 'text-teal-700 dark:text-teal-400' };
      case 'parcial':
        return { text: 'Parcial', cls: 'text-amber-600 dark:text-amber-400' };
      case 'vencido':
        return { text: 'Vencido', cls: 'text-red-600 dark:text-red-400' };
      case 'omitido':
        return { text: 'Omitido', cls: 'text-zinc-400' };
      default:
        return { text: 'Pendiente', cls: 'text-zinc-600 dark:text-zinc-400' };
    }
  };

  const mapKindToTxType = (k: CommitmentKind) => {
    if (k === 'installment') return 'cuota_tarjeta' as const;
    if (k === 'loan') return 'cuota_prestamo' as const;
    if (k === 'subscription') return 'suscripcion' as const;
    return 'servicio' as const;
  };

  return (
    <div className="space-y-6">
      {/* Totals Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Total previsto ({monthLabelEs(selectedYear, selectedMonth)})</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={totals.expected} />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Conciliado (pagado)</p>
          <p className="mt-2 font-display text-xl font-semibold text-teal-700 dark:text-teal-400">
            <MoneyText cents={totals.paid} />
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
          <p className="text-xs font-medium text-zinc-500">Saldo pendiente</p>
          <p className="mt-2 font-display text-xl font-semibold">
            <MoneyText cents={totals.pending} />
          </p>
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
          <h2 className="font-display text-lg font-semibold">Sin compromisos en esta categoría</h2>
          <p className="mt-1 text-xs text-zinc-500 max-w-md mx-auto">
            Registra cuotas, préstamos, suscripciones o servicios para conciliar automáticamente cada pago vinculado vía{' '}
            <code className="font-mono">commitment_id</code>.
          </p>
        </div>
      ) : (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <th className="py-3 pl-5 pr-3">Compromiso</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Vencimiento</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3 text-right">Previsto</th>
                  <th className="py-3 px-3 text-right">Pagado</th>
                  <th className="py-3 pl-3 pr-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                {reconciliations.map((rec) => {
                  const st = statusLabel(rec.status);
                  const c = rec.commitment;
                  return (
                    <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">{c.title}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {COMMITMENT_KIND_LABELS[c.kind]}
                          {c.provider ? ` · ${c.provider}` : ''}
                          {c.totalInstallments ? ` · Cuota ${c.paidInstallments}/${c.totalInstallments}` : ''}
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
                        <MoneyText cents={rec.paidAmountCents} className={rec.paidAmountCents > 0 ? 'text-teal-700 dark:text-teal-400 font-medium' : 'text-zinc-400'} />
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {rec.status !== 'conciliado' && rec.status !== 'omitido' && (
                            <button
                              type="button"
                              onClick={() =>
                                openQuickCreate({
                                  type: mapKindToTxType(c.kind),
                                  concept: c.title,
                                  amountCents: Math.max(0, rec.expectedAmountCents - rec.paidAmountCents),
                                  date: getTodayISO(),
                                  commitmentId: c.id,
                                  categoryId: c.categoryId,
                                  accountId: c.accountId,
                                  creditCardId: c.creditCardId,
                                  paymentMethod: c.paymentMethod || 'transferencia',
                                })
                              }
                              title="Registrar pago"
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">Pagar</span>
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

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar compromiso' : 'Nuevo compromiso'}
        subtitle="Vincula pagos mediante commitment_id para conciliación automática."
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
              <label className={LABEL_CLASS}>Fecha inicio</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            <div>
              <label className={LABEL_CLASS}>Tarjeta predeterminada</label>
              <select
                value={form.creditCardId}
                onChange={(e) => setForm({ ...form, creditCardId: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="">Ninguna</option>
                {data.creditCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(form.kind === 'installment' || form.kind === 'loan') && (
            <div className="grid grid-cols-2 gap-4">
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
                <label className={LABEL_CLASS}>Cuotas pagadas</label>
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
