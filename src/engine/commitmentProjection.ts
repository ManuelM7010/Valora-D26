import type {
  Commitment,
  CommitmentKind,
  CommitmentPayment,
  CreditCard,
  ProjectedCommitmentItem,
  Transaction,
  TransactionType,
} from '../types/domain';
import {
  addMonths,
  compareISO,
  cycleKeyFromYearMonth,
  daysInMonth,
  isSameMonth,
  parseISODate,
  toISODate,
} from '../utils/date';

export const COMMITMENT_PROJECTION_START_DATE = '2027-01-01';

export interface RecurringRuleGuard {
  commitmentId?: string | null;
  title?: string | null;
  amountCents?: number | null;
  billingDay?: number | null;
}

/** YYYY-MM-01 */
export function periodMonthFromYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

/**
 * True si el compromiso se carga a tarjeta de crédito (no impacta flujo bancario hasta pago_tarjeta).
 */
export function isCreditCardCommitment(commitment: Commitment): boolean {
  if (commitment.paymentMethod === 'tarjeta_credito') return true;
  if (!commitment.paymentMethod && Boolean(commitment.creditCardId)) return true;
  return false;
}

/**
 * Etiqueta clara de ruteo financiero para UI y proyecciones.
 */
export function getCommitmentRoutingLabel(
  commitment: Commitment,
  dueDay: number
): string {
  if (isCreditCardCommitment(commitment)) {
    return 'Suma a estado de cuenta TDC';
  }
  return `Impacta flujo banco el día ${dueDay}`;
}

export function findCommitmentPaymentForPeriod(
  commitmentId: string,
  periodMonth: string,
  commitmentPayments: CommitmentPayment[] = []
): CommitmentPayment | null {
  const prefix = periodMonth.slice(0, 7);
  return (
    commitmentPayments.find(
      (p) => p.commitmentId === commitmentId && p.periodMonth.slice(0, 7) === prefix
    ) ?? null
  );
}

/**
 * Infiere la clave de ciclo YYYY-MM para un cargo en una tarjeta dado su día de corte.
 */
export function resolveCardCycleKeyForDate(card: CreditCard, txDateISO: string): string {
  const { year, month, day } = parseISODate(txDateISO);
  if (day <= card.cutOffDay) {
    return cycleKeyFromYearMonth(year, month);
  }
  const next = addMonths(year, month, 1);
  return cycleKeyFromYearMonth(next.year, next.month);
}

/**
 * Resuelve la fecha de vencimiento esperada dentro de (year, month), respetando monthly_overrides.
 */
export function resolveCommitmentDueDate(
  commitment: Commitment,
  year: number,
  month: number
): string {
  const monthKey = cycleKeyFromYearMonth(year, month);
  const override = commitment.monthlyOverrides?.[monthKey];
  if (override?.dueDate) {
    return override.dueDate.slice(0, 10);
  }
  if (commitment.billingDay != null && commitment.billingDay > 0) {
    return toISODate(year, month, commitment.billingDay);
  }
  if (commitment.nextDueDate && isSameMonth(commitment.nextDueDate, year, month)) {
    return commitment.nextDueDate.slice(0, 10);
  }
  const startDay = parseISODate(commitment.startDate).day;
  return toISODate(year, month, startDay);
}

export function resolveCommitmentExpectedAmountCents(
  commitment: Commitment,
  year: number,
  month: number,
  paymentRecord?: CommitmentPayment | null
): number {
  const monthKey = cycleKeyFromYearMonth(year, month);
  const override = commitment.monthlyOverrides?.[monthKey];
  if (override?.skipped) return 0;
  if (override?.amountCents != null) return override.amountCents;
  if (paymentRecord?.status === 'realizado' && paymentRecord.amountCents != null) {
    return paymentRecord.amountCents;
  }
  return commitment.estimatedAmountCents;
}

function getFrequencyStepMonths(frequency: string): number | null {
  switch (frequency) {
    case 'mensual':
    case 'quincenal':
    case 'semanal':
      return 1;
    case 'bimestral':
      return 2;
    case 'trimestral':
      return 3;
    case 'anual':
      return 12;
    case 'unica':
      return 0;
    default:
      return 1;
  }
}

/**
 * Devuelve el número de cuota programado (1..totalInstallments) para (year, month),
 * o null si es indefinido o no aplica al mes.
 */
export function getScheduledInstallmentNumber(
  commitment: Commitment,
  year: number,
  month: number
): number | null {
  if (commitment.isIndefinite || commitment.totalInstallments == null || commitment.totalInstallments <= 0) {
    return null;
  }
  const start = parseISODate(commitment.startDate);
  const monthDiff = (year - start.year) * 12 + (month - start.month);
  if (monthDiff < 0) return null;

  const step = getFrequencyStepMonths(commitment.frequency);
  if (step === 0) {
    return monthDiff === 0 ? 1 : null;
  }
  if (!step || monthDiff % step !== 0) return null;

  return Math.floor(monthDiff / step) + 1;
}

export function matchesCommitmentFrequencyInMonth(
  commitment: Commitment,
  year: number,
  month: number
): boolean {
  const start = parseISODate(commitment.startDate);
  const monthDiff = (year - start.year) * 12 + (month - start.month);
  if (monthDiff < 0) return false;

  const step = getFrequencyStepMonths(commitment.frequency);
  if (step === 0) return monthDiff === 0;
  if (!step) return true;
  return monthDiff % step === 0;
}

/**
 * Determina si un compromiso debe mostrarse / proyectarse en (year, month),
 * respetando start_date, end_date, is_indefinite, total_installments, paid_installments,
 * estado y registros históricos del mes.
 */
export function isCommitmentActiveInMonth(
  commitment: Commitment,
  year: number,
  month: number,
  paymentRecord: CommitmentPayment | null = null,
  matchedTransactions: Transaction[] = []
): boolean {
  const hasMonthHistory = Boolean(paymentRecord) || matchedTransactions.length > 0;
  if (hasMonthHistory) return true;

  if (
    commitment.status === 'cancelado' ||
    commitment.status === 'pausado' ||
    commitment.status === 'pagado'
  ) {
    return false;
  }

  const monthStart = toISODate(year, month, 1);
  const monthEnd = toISODate(year, month, daysInMonth(year, month));
  const startDate = commitment.startDate.slice(0, 10);

  if (compareISO(startDate, monthEnd) > 0) {
    return false;
  }

  if (!commitment.isIndefinite && commitment.endDate) {
    const endDate = commitment.endDate.slice(0, 10);
    if (compareISO(endDate, monthStart) < 0) {
      return false;
    }
  }

  if (!matchesCommitmentFrequencyInMonth(commitment, year, month)) {
    return false;
  }

  if (!commitment.isIndefinite && commitment.totalInstallments != null && commitment.totalInstallments > 0) {
    if (commitment.paidInstallments >= commitment.totalInstallments) {
      return false;
    }
    const scheduledIndex = getScheduledInstallmentNumber(commitment, year, month);
    if (scheduledIndex == null || scheduledIndex > commitment.totalInstallments) {
      return false;
    }
  }

  return true;
}

export function getMatchedCommitmentTransactions(
  commitmentId: string,
  year: number,
  month: number,
  transactions: Transaction[],
  cardCycleKey?: string | null,
  paymentRecord?: CommitmentPayment | null
): Transaction[] {
  const monthKey = cycleKeyFromYearMonth(year, month);
  return transactions.filter((tx) => {
    if (tx.status === 'cancelado' || tx.status === 'borrador') return false;
    if (paymentRecord?.transactionId && tx.id === paymentRecord.transactionId) return true;
    if (tx.commitmentId !== commitmentId) return false;
    const txDate = tx.realDate || tx.date;
    if (isSameMonth(txDate, year, month)) return true;
    if (cardCycleKey && tx.creditCardCycleKey === cardCycleKey) return true;
    if (!cardCycleKey && tx.creditCardCycleKey === monthKey) return true;
    return false;
  });
}

export function mapCommitmentKindToTxType(
  kind: CommitmentKind,
  isCreditCard: boolean
): TransactionType {
  if (isCreditCard && kind === 'installment') return 'cuota_tarjeta';
  if (kind === 'installment') return 'cuota_tarjeta';
  if (kind === 'loan') return 'cuota_prestamo';
  if (kind === 'subscription') return 'suscripcion';
  return 'servicio';
}

function isDuplicatedByRecurringRule(
  commitment: Commitment,
  dueDay: number,
  amountCents: number,
  recurringRules: RecurringRuleGuard[] = []
): boolean {
  if (!recurringRules.length) return false;
  const normTitle = commitment.title.trim().toLowerCase();
  return recurringRules.some((rule) => {
    if (rule.commitmentId && rule.commitmentId === commitment.id) return true;
    if (!rule.title) return false;
    const sameTitle = rule.title.trim().toLowerCase() === normTitle;
    const sameAmount = rule.amountCents == null || rule.amountCents === amountCents;
    const sameDay = rule.billingDay == null || rule.billingDay === dueDay;
    return sameTitle && sameAmount && sameDay;
  });
}

/**
 * Construye los ítems de compromisos PENDIENTES proyectados para (year, month),
 * evitando doble conteo contra commitment_payments ('realizado' | 'omitido'),
 * monthly_overrides.skipped, transacciones ya vinculadas y recurring_rules opcionales.
 */
export function buildProjectedCommitmentsForMonth(
  year: number,
  month: number,
  commitments: Commitment[],
  transactions: Transaction[],
  commitmentPayments: CommitmentPayment[] = [],
  cards: CreditCard[] = [],
  options?: {
    onlyBankFlow?: boolean;
    onlyCreditCard?: boolean;
    recurringRules?: RecurringRuleGuard[];
  }
): ProjectedCommitmentItem[] {
  const periodMonth = periodMonthFromYearMonth(year, month);
  const monthKey = cycleKeyFromYearMonth(year, month);
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const items: ProjectedCommitmentItem[] = [];

  for (const commitment of commitments) {
    const isCard = isCreditCardCommitment(commitment);
    if (options?.onlyBankFlow && isCard) continue;
    if (options?.onlyCreditCard && !isCard) continue;

    const override = commitment.monthlyOverrides?.[monthKey];
    if (override?.skipped) continue;

    const paymentRecord = findCommitmentPaymentForPeriod(commitment.id, periodMonth, commitmentPayments);
    if (paymentRecord?.status === 'realizado' || paymentRecord?.status === 'omitido') {
      continue;
    }

    const dueDate = resolveCommitmentDueDate(commitment, year, month);
    const dueDay = parseISODate(dueDate).day;
    const card = commitment.creditCardId ? cardMap.get(commitment.creditCardId) : undefined;
    const resolvedCardCycle =
      isCard && card
        ? paymentRecord?.cycleKey || resolveCardCycleKeyForDate(card, dueDate)
        : isCard
          ? paymentRecord?.cycleKey || monthKey
          : null;

    const matchedTxs = getMatchedCommitmentTransactions(
      commitment.id,
      year,
      month,
      transactions,
      resolvedCardCycle,
      paymentRecord
    );

    if (!isCommitmentActiveInMonth(commitment, year, month, paymentRecord, matchedTxs)) {
      continue;
    }

    // Evitar doble conteo si ya existe una transacción realizada o planificada para este compromiso
    const hasActiveTx = matchedTxs.some(
      (tx) => tx.status === 'realizado' || tx.status === 'planificado'
    );
    if (hasActiveTx) continue;

    const amountCents = resolveCommitmentExpectedAmountCents(commitment, year, month, paymentRecord);
    if (amountCents <= 0) continue;

    if (
      !isCard &&
      isDuplicatedByRecurringRule(commitment, dueDay, amountCents, options?.recurringRules)
    ) {
      continue;
    }

    const installmentNumber = getScheduledInstallmentNumber(commitment, year, month);

    items.push({
      commitmentId: commitment.id,
      title: commitment.title,
      kind: commitment.kind,
      provider: commitment.provider,
      periodMonth,
      dueDate,
      amountCents,
      paymentMethod: commitment.paymentMethod,
      accountId: commitment.accountId,
      creditCardId: commitment.creditCardId,
      cardCycleKey: resolvedCardCycle,
      isCreditCard: isCard,
      installmentNumber,
      totalInstallments: commitment.isIndefinite ? null : commitment.totalInstallments,
      routingLabel: getCommitmentRoutingLabel(commitment, dueDay),
    });
  }

  return items.sort((a, b) => compareISO(a.dueDate, b.dueDate));
}
