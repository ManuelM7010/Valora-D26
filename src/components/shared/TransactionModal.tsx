import React, { useEffect, useMemo, useState } from 'react';
import { useValora } from '../../context/ValoraContext';
import { resolveCardCycleKey } from '../../engine';
import {
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
  type Transaction,
  type TransactionInput,
  type TransactionStatus,
  type TransactionType,
} from '../../types/domain';
import { getTodayISO } from '../../utils/date';
import { centsToInputString, parseCurrencyToCents } from '../../utils/format';
import { Modal } from './Modal';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  editing?: Transaction | null;
  preset?: Partial<TransactionInput> | null;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-teal-600 dark:focus:border-teal-400 transition-colors';

const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const TransactionModal: React.FC<TransactionModalProps> = ({ open, onClose, editing, preset }) => {
  const { data, createTransaction, updateTransaction } = useValora();

  const [type, setType] = useState<TransactionType>('gasto');
  const [status, setStatus] = useState<TransactionStatus>('realizado');
  const [date, setDate] = useState(getTodayISO());
  const [expectedDate, setExpectedDate] = useState('');
  const [concept, setConcept] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('debito');
  const [accountId, setAccountId] = useState('');
  const [transferToAccountId, setTransferToAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [creditCardCycleKey, setCreditCardCycleKey] = useState('');
  const [savingsAccountId, setSavingsAccountId] = useState('');
  const [commitmentId, setCommitmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [notes, setNotes] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    if (editing) {
      setType(editing.type);
      setStatus(editing.status);
      setDate(editing.date.slice(0, 10));
      setExpectedDate(editing.expectedDate?.slice(0, 10) ?? '');
      setConcept(editing.concept);
      setAmountInput(centsToInputString(editing.amountCents));
      setPaymentMethod(editing.paymentMethod || 'debito');
      setAccountId(editing.accountId || '');
      setTransferToAccountId(editing.transferToAccountId || '');
      setCreditCardId(editing.creditCardId || '');
      setCreditCardCycleKey(editing.creditCardCycleKey || '');
      setSavingsAccountId(editing.savingsAccountId || '');
      setCommitmentId(editing.commitmentId || '');
      setCategoryId(editing.categoryId || '');
      setSubcategory(editing.subcategory || '');
      setNotes(editing.notes || '');
      setExternalRef(editing.externalRef || '');
    } else {
      setType(preset?.type ?? 'gasto');
      setStatus(preset?.status ?? 'realizado');
      setDate(preset?.date?.slice(0, 10) ?? getTodayISO());
      setExpectedDate(preset?.expectedDate?.slice(0, 10) ?? '');
      setConcept(preset?.concept ?? '');
      setAmountInput(preset?.amountCents != null ? centsToInputString(preset.amountCents) : '');
      setPaymentMethod(preset?.paymentMethod ?? (preset?.creditCardId ? 'tarjeta_credito' : 'debito'));
      setAccountId(preset?.accountId ?? data.accounts[0]?.id ?? '');
      setTransferToAccountId(preset?.transferToAccountId ?? '');
      setCreditCardId(preset?.creditCardId ?? '');
      setCreditCardCycleKey(preset?.creditCardCycleKey ?? '');
      setSavingsAccountId(preset?.savingsAccountId ?? '');
      setCommitmentId(preset?.commitmentId ?? '');
      setCategoryId(preset?.categoryId ?? '');
      setSubcategory(preset?.subcategory ?? '');
      setNotes(preset?.notes ?? '');
      setExternalRef(preset?.externalRef ?? '');
    }
  }, [open, editing, preset, data.accounts]);

  // Autocalcular ciclo de tarjeta cuando cambia tarjeta o fecha
  useEffect(() => {
    if (!creditCardId || !date) return;
    const card = data.creditCards.find((c) => c.id === creditCardId);
    if (!card) return;
    if (!editing?.creditCardCycleKey) {
      setCreditCardCycleKey(resolveCardCycleKey(card, date));
    }
  }, [creditCardId, date, data.creditCards, editing?.creditCardCycleKey]);

  const selectedCategory = useMemo(
    () => data.categories.find((c) => c.id === categoryId),
    [data.categories, categoryId]
  );

  const filteredCategories = useMemo(() => {
    if (type === 'ingreso') return data.categories.filter((c) => c.type === 'ingreso');
    if (type === 'transferencia' || type === 'pago_tarjeta') return data.categories;
    return data.categories.filter((c) => c.type === 'gasto');
  }, [data.categories, type]);

  const showCardSelector =
    paymentMethod === 'tarjeta_credito' || type === 'pago_tarjeta' || type === 'cuota_tarjeta';
  const showAccountSelector = type !== 'cuota_tarjeta' && type !== 'gasto_desde_ahorro';
  const showSavingsSelector =
    type === 'aporte_ahorro' || type === 'retiro_ahorro' || type === 'gasto_desde_ahorro';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const amountCents = Math.abs(parseCurrencyToCents(amountInput));
    if (!concept.trim()) {
      setLocalError('Ingresa un concepto descriptivo.');
      return;
    }
    if (amountCents <= 0) {
      setLocalError('El monto debe ser mayor a cero.');
      return;
    }
    if (type === 'transferencia' && (!accountId || !transferToAccountId || accountId === transferToAccountId)) {
      setLocalError('Selecciona una cuenta de origen y una cuenta destino distintas.');
      return;
    }

    const payload: TransactionInput = {
      date,
      expectedDate: expectedDate || null,
      realDate: status === 'realizado' ? (editing?.realDate || date) : null,
      concept: concept.trim(),
      notes: notes.trim() || null,
      type,
      status,
      amountCents,
      paymentMethod: paymentMethod || null,
      accountId: showAccountSelector && accountId ? accountId : null,
      creditCardId: showCardSelector && creditCardId ? creditCardId : null,
      transferToAccountId: type === 'transferencia' && transferToAccountId ? transferToAccountId : null,
      savingsAccountId: showSavingsSelector && savingsAccountId ? savingsAccountId : null,
      commitmentId: commitmentId || null,
      categoryId: categoryId || null,
      subcategory: subcategory || null,
      creditCardCycleKey: showCardSelector && creditCardId && creditCardCycleKey ? creditCardCycleKey : null,
      origin: editing?.origin ?? 'manual',
      externalRef: externalRef.trim() || null,
      reviewedAt: editing?.reviewedAt ?? (status === 'realizado' ? new Date().toISOString() : null),
    };

    setSubmitting(true);
    try {
      if (editing) {
        await updateTransaction(editing.id, payload);
      } else {
        await createTransaction(payload);
      }
      onClose();
    } catch {
      // el contexto ya muestra notificación de error
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar movimiento' : 'Nuevo movimiento'}
      subtitle="Los montos ingresados se convierten exactamente a centavos enteros antes de guardarse."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {localError && (
          <div className="rounded-lg border border-red-500/30 bg-red-50 dark:bg-red-950/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {localError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL_CLASS}>Tipo de movimiento</label>
            <select
              value={type}
              onChange={(e) => {
                const nextType = e.target.value as TransactionType;
                setType(nextType);
                if (nextType === 'cuota_tarjeta') setPaymentMethod('tarjeta_credito');
              }}
              className={INPUT_CLASS}
            >
              {(Object.keys(TRANSACTION_TYPE_LABELS) as TransactionType[]).map((key) => (
                <option key={key} value={key}>
                  {TRANSACTION_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Estado</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TransactionStatus)}
              className={INPUT_CLASS}
            >
              {(Object.keys(TRANSACTION_STATUS_LABELS) as TransactionStatus[]).map((key) => (
                <option key={key} value={key}>
                  {TRANSACTION_STATUS_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className={LABEL_CLASS}>Concepto</label>
            <input
              type="text"
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Supermercado mensual, Nómina, Pago Visa"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Monto (USD)</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              className={`${INPUT_CLASS} font-mono tabular-nums text-right`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className={LABEL_CLASS}>Fecha</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={INPUT_CLASS} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Fecha esperada (opcional)</label>
            <input
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Método de pago</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={INPUT_CLASS}>
              <option value="debito">Débito</option>
              <option value="transferencia">Transferencia</option>
              <option value="efectivo">Efectivo</option>
              <option value="tarjeta_credito">Tarjeta de crédito</option>
              <option value="ahorro">Fondo de ahorro</option>
              <option value="otro">Otro</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {showAccountSelector && (
            <div>
              <label className={LABEL_CLASS}>
                {type === 'transferencia' ? 'Cuenta origen' : 'Cuenta (banco / efectivo)'}
              </label>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={INPUT_CLASS}>
                <option value="">Sin cuenta</option>
                {data.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} {acc.bankName ? `· ${acc.bankName}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {type === 'transferencia' && (
            <div>
              <label className={LABEL_CLASS}>Cuenta destino</label>
              <select
                value={transferToAccountId}
                onChange={(e) => setTransferToAccountId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Selecciona destino</option>
                {data.accounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} {acc.bankName ? `· ${acc.bankName}` : ''}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {showCardSelector && (
            <>
              <div>
                <label className={LABEL_CLASS}>Tarjeta de crédito</label>
                <select value={creditCardId} onChange={(e) => setCreditCardId(e.target.value)} className={INPUT_CLASS}>
                  <option value="">Selecciona tarjeta</option>
                  {data.creditCards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name} {card.last4Digits ? `•••• ${card.last4Digits}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Ciclo de tarjeta (YYYY-MM)</label>
                <input
                  type="month"
                  value={creditCardCycleKey}
                  onChange={(e) => setCreditCardCycleKey(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </>
          )}

          {showSavingsSelector && (
            <div>
              <label className={LABEL_CLASS}>Meta / Bolsillo de ahorro</label>
              <select
                value={savingsAccountId}
                onChange={(e) => setSavingsAccountId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Selecciona meta</option>
                {data.savingsAccounts
                  .filter((s) => !s.isArchived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL_CLASS}>Categoría</label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setSubcategory('');
              }}
              className={INPUT_CLASS}
            >
              <option value="">Sin categoría</option>
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Subcategoría</label>
            {selectedCategory && selectedCategory.subcategories.length > 0 ? (
              <select value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className={INPUT_CLASS}>
                <option value="">Sin subcategoría</option>
                {selectedCategory.subcategories.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder="Opcional"
                className={INPUT_CLASS}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL_CLASS}>Vincular compromiso (opcional)</label>
            <select value={commitmentId} onChange={(e) => setCommitmentId(e.target.value)} className={INPUT_CLASS}>
              <option value="">Ninguno</option>
              {data.commitments.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} {c.provider ? `· ${c.provider}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Referencia externa (opcional)</label>
            <input
              type="text"
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
              placeholder="ID único para conciliación"
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
        </div>

        <div>
          <label className={LABEL_CLASS}>Notas</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalles adicionales opcionales"
            className={INPUT_CLASS}
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-sm font-medium text-white dark:text-zinc-950 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Guardando...' : editing ? 'Guardar cambios' : 'Registrar movimiento'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
