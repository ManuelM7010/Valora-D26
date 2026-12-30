import type {
  Account,
  Category,
  Commitment,
  CommitmentPayment,
  CreditCard,
  ProjectedCardPaymentItem,
  ProjectedCommitmentItem,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '../types/domain';
import { compareISO, isSameMonth } from '../utils/date';
import {
  buildProjectedCommitmentsForMonth,
  COMMITMENT_PROJECTION_START_DATE,
  mapCommitmentKindToTxType,
  periodMonthFromYearMonth,
} from './commitmentProjection';
import { buildProjectedCardPaymentsForMonth } from './creditCardEngine';

export interface MonthlyLedgerEntry {
  id: string;
  rowKind: 'transaction' | 'planned_commitment' | 'planned_card_payment';
  date: string;
  concept: string;
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number;
  isCreditCard: boolean;
  isCommitmentOrigin: boolean;
  paymentMethod: string | null;
  accountId: string | null;
  creditCardId: string | null;
  creditCardCycleKey: string | null;
  categoryId: string | null;
  subcategory: string | null;
  origin: string | null;
  externalRef: string | null;
  transaction?: Transaction;
  plannedCommitment?: ProjectedCommitmentItem;
  plannedCardPayment?: ProjectedCardPaymentItem;
}

/**
 * Construye el listado unificado de Movimientos para el mes seleccionado:
 * - Incluye TODAS las transacciones del mes (sin ocultar origin='commitment', cuotas, suscripciones,
 *   servicios ni credit_card_cycle_key).
 * - En meses >= 2027-01-01 (y vista mensual) incluye:
 *   1) Compromisos pendientes "planificado" (Banco/Efectivo/Ahorro y TDC), evitando duplicados
 *      vía transaction_id / commitment_id + period_month.
 *   2) Pagos proyectados de tarjetas activas ("Pago TDC · Planificado") en COALESCE(usual_payment_day, payment_due_day),
 *      mostrando solo el remanente pendiente tras pago_tarjeta realizados en el mes.
 */
export function buildMonthlyLedgerEntries(params: {
  year: number;
  month: number;
  transactions: Transaction[];
  commitments: Commitment[];
  commitmentPayments: CommitmentPayment[];
  creditCards: CreditCard[];
  categories?: Category[];
  accounts?: Account[];
  liquidityStartDate?: string | null;
  scopeAllDates?: boolean;
  statusFilter?: 'all' | TransactionStatus;
  typeFilter?: 'all' | TransactionType;
  searchQuery?: string;
}): MonthlyLedgerEntry[] {
  const {
    year,
    month,
    transactions,
    commitments,
    commitmentPayments,
    creditCards,
    categories = [],
    accounts,
    liquidityStartDate,
    scopeAllDates = false,
    statusFilter = 'all',
    typeFilter = 'all',
    searchQuery = '',
  } = params;

  const periodMonth = periodMonthFromYearMonth(year, month);
  const q = searchQuery.trim().toLowerCase();
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const commitMap = new Map(commitments.map((c) => [c.id, c]));

  const monthLinkedTxIds = new Set<string>();
  const periodPrefix = periodMonth.slice(0, 7);
  for (const cp of commitmentPayments) {
    if (cp.periodMonth.slice(0, 7) === periodPrefix && cp.transactionId) {
      monthLinkedTxIds.add(cp.transactionId);
    }
  }

  const entries: MonthlyLedgerEntry[] = [];

  for (const tx of transactions) {
    const effectiveDate = (
      tx.status === 'planificado' ? tx.expectedDate || tx.date : tx.realDate || tx.date
    ).slice(0, 10);

    const belongsToMonth =
      isSameMonth(effectiveDate, year, month) ||
      isSameMonth(tx.date, year, month) ||
      monthLinkedTxIds.has(tx.id);

    if (!scopeAllDates && !belongsToMonth) continue;
    if (statusFilter !== 'all' && tx.status !== statusFilter) continue;
    if (typeFilter !== 'all' && tx.type !== typeFilter) continue;

    if (q) {
      const catName = tx.categoryId ? catMap.get(tx.categoryId)?.name ?? '' : '';
      const haystack = `${tx.concept} ${tx.notes ?? ''} ${tx.externalRef ?? ''} ${tx.origin ?? ''} ${tx.creditCardCycleKey ?? ''} ${catName}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const isCard =
      tx.type !== 'pago_tarjeta' &&
      tx.type !== 'ingreso' &&
      tx.type !== 'transferencia' &&
      tx.origin !== 'credit_card_statement' &&
      (tx.paymentMethod === 'tarjeta_credito' ||
        tx.type === 'cuota_tarjeta' ||
        Boolean(tx.creditCardId));

    entries.push({
      id: tx.id,
      rowKind: 'transaction',
      date: effectiveDate,
      concept: tx.concept,
      type: tx.type,
      status: tx.status,
      amountCents: tx.amountCents,
      isCreditCard: isCard,
      isCommitmentOrigin:
        tx.origin === 'commitment' || Boolean(tx.commitmentId) || monthLinkedTxIds.has(tx.id),
      paymentMethod: tx.paymentMethod,
      accountId: tx.accountId,
      creditCardId: tx.creditCardId,
      creditCardCycleKey: tx.creditCardCycleKey,
      categoryId: tx.categoryId,
      subcategory: tx.subcategory,
      origin: tx.origin,
      externalRef: tx.externalRef,
      transaction: tx,
    });
  }

  if (!scopeAllDates && compareISO(periodMonth, COMMITMENT_PROJECTION_START_DATE) >= 0) {
    // 1) Compromisos pendientes "planificado"
    const projectedCommitments = buildProjectedCommitmentsForMonth(
      year,
      month,
      commitments,
      transactions,
      commitmentPayments,
      creditCards
    );

    for (const item of projectedCommitments) {
      const mappedType = mapCommitmentKindToTxType(item.kind, item.isCreditCard);
      if (statusFilter !== 'all' && statusFilter !== 'planificado') continue;
      if (typeFilter !== 'all' && typeFilter !== mappedType) continue;

      const commitment = commitMap.get(item.commitmentId);
      const catId = commitment?.categoryId ?? null;

      if (q) {
        const catName = catId ? catMap.get(catId)?.name ?? '' : '';
        const haystack = `${item.title} ${item.provider ?? ''} ${item.routingLabel} ${item.cardCycleKey ?? ''} ${catName} compromiso planificado`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      entries.push({
        id: `planned:${item.commitmentId}:${item.periodMonth}`,
        rowKind: 'planned_commitment',
        date: item.dueDate,
        concept: item.title,
        type: mappedType,
        status: 'planificado',
        amountCents: item.amountCents,
        isCreditCard: item.isCreditCard,
        isCommitmentOrigin: true,
        paymentMethod: item.paymentMethod,
        accountId: item.accountId,
        creditCardId: item.creditCardId,
        creditCardCycleKey: item.cardCycleKey,
        categoryId: catId,
        subcategory: null,
        origin: 'commitment',
        externalRef: null,
        plannedCommitment: item,
      });
    }

    // 2) Pagos proyectados de tarjetas activas ("Pago TDC · Planificado")
    const projectedCardPayments = buildProjectedCardPaymentsForMonth(
      year,
      month,
      creditCards,
      transactions,
      commitments,
      commitmentPayments,
      { accounts, liquidityStartDate }
    );

    for (const cp of projectedCardPayments) {
      if (statusFilter !== 'all' && statusFilter !== 'planificado') continue;
      if (typeFilter !== 'all' && typeFilter !== 'pago_tarjeta') continue;

      const concept = cp.isPartial
        ? `Pago ${cp.cardName} (remanente ciclo ${cp.cycleKey})`
        : `Pago ${cp.cardName} (ciclo ${cp.cycleKey})`;

      if (q) {
        const haystack = `${concept} ${cp.cardName} ${cp.bank ?? ''} ${cp.cycleKey} ${cp.last4Digits ?? ''} pago tdc tarjeta planificado`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      entries.push({
        id: `planned-card:${cp.cardId}:${cp.periodMonth}`,
        rowKind: 'planned_card_payment',
        date: cp.paymentDate,
        concept,
        type: 'pago_tarjeta',
        status: 'planificado',
        amountCents: cp.projectedAmountCents,
        isCreditCard: false,
        isCommitmentOrigin: false,
        paymentMethod: 'transferencia',
        accountId: null,
        creditCardId: cp.cardId,
        creditCardCycleKey: cp.cycleKey,
        categoryId: null,
        subcategory: null,
        origin: 'credit_card_statement',
        externalRef: null,
        plannedCardPayment: cp,
      });
    }
  }

  return entries.sort((a, b) => {
    if (b.date !== a.date) return b.date > a.date ? 1 : -1;
    if (a.rowKind !== b.rowKind) {
      const order = { transaction: 0, planned_card_payment: 1, planned_commitment: 2 };
      return order[a.rowKind] - order[b.rowKind];
    }
    return a.concept.localeCompare(b.concept);
  });
}
