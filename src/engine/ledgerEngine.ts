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
import { compareISO, isSameMonth, parseISODate } from '../utils/date';
import { getEffectiveAccountOpeningDate } from './cashFlowEngine';
import {
  buildProjectedCommitmentsForMonth,
  COMMITMENT_PROJECTION_START_DATE,
  getScheduledInstallmentNumber,
  HISTORICAL_COMMITMENT_CUTOFF_DATE,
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
  installmentNumber?: number | null;
  totalInstallments?: number | null;
  isHistoricalCommitment?: boolean;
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

  let earliestAccountOpen: string | null = null;
  if (accounts && accounts.length > 0) {
    for (const acc of accounts) {
      if (!acc.isActive) continue;
      const d = getEffectiveAccountOpeningDate(acc);
      if (!d) continue;
      if (!earliestAccountOpen || compareISO(d, earliestAccountOpen) < 0) earliestAccountOpen = d;
    }
  }
  if (!earliestAccountOpen && liquidityStartDate) {
    earliestAccountOpen = liquidityStartDate.slice(0, 10);
  }

  const monthLinkedTxIds = new Set<string>();
  const linkedPeriodByTxId = new Map<string, string>();
  const linkedCommitmentIdByTxId = new Map<string, string>();
  const periodPrefix = periodMonth.slice(0, 7);
  for (const cp of commitmentPayments) {
    if (cp.transactionId) {
      linkedPeriodByTxId.set(cp.transactionId, cp.periodMonth);
      linkedCommitmentIdByTxId.set(cp.transactionId, cp.commitmentId);
    }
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

    const isCommitmentOrigin =
      tx.origin === 'commitment' || Boolean(tx.commitmentId) || monthLinkedTxIds.has(tx.id);
    const resolvedCommitmentId = tx.commitmentId || linkedCommitmentIdByTxId.get(tx.id) || null;
    const commitment = resolvedCommitmentId ? commitMap.get(resolvedCommitmentId) : undefined;
    const refPeriod = linkedPeriodByTxId.get(tx.id) || effectiveDate;
    const refYM = parseISODate(refPeriod.slice(0, 10));
    const installmentNumber = commitment
      ? getScheduledInstallmentNumber(commitment, refYM.year, refYM.month, commitmentPayments)
      : null;
    const totalInstallments =
      commitment && !commitment.isIndefinite ? commitment.totalInstallments : null;
    const isHistoricalCommitment =
      (isCommitmentOrigin || tx.type === 'cuota_prestamo') &&
      (compareISO(effectiveDate, HISTORICAL_COMMITMENT_CUTOFF_DATE) <= 0 ||
        (Boolean(earliestAccountOpen) && compareISO(effectiveDate, earliestAccountOpen!) < 0));

    entries.push({
      id: tx.id,
      rowKind: 'transaction',
      date: effectiveDate,
      concept: tx.concept,
      type: tx.type,
      status: tx.status,
      amountCents: tx.amountCents,
      isCreditCard: isCard,
      isCommitmentOrigin,
      paymentMethod: tx.paymentMethod,
      accountId: tx.accountId,
      creditCardId: tx.creditCardId,
      creditCardCycleKey: tx.creditCardCycleKey,
      categoryId: tx.categoryId,
      subcategory: tx.subcategory,
      origin: tx.origin,
      externalRef: tx.externalRef,
      installmentNumber,
      totalInstallments,
      isHistoricalCommitment,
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
      // Garantía extra: nunca duplicar cuota pendiente si commitment_payments ya registra realizado/omitido para el periodo
      const settledForPeriod = commitmentPayments.some(
        (cp) =>
          cp.commitmentId === item.commitmentId &&
          cp.periodMonth.slice(0, 7) === item.periodMonth.slice(0, 7) &&
          (cp.status === 'realizado' || cp.status === 'omitido')
      );
      if (settledForPeriod) continue;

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
        installmentNumber: item.installmentNumber,
        totalInstallments: item.totalInstallments,
        isHistoricalCommitment: false,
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
