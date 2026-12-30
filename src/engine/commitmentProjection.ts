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
export const HISTORICAL_COMMITMENT_CUTOFF_DATE = '2026-11-30';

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
 * Cuenta filas de commitment_payments en estado 'realizado' con period_month >= 2027-01-01.
 */
export function getRealizedPaymentsFrom2027Count(
  commitmentId: string,
  commitmentPayments: CommitmentPayment[] = []
): number {
  return commitmentPayments.filter(
    (cp) =>
      cp.commitmentId === commitmentId &&
      cp.status === 'realizado' &&
      cp.periodMonth.slice(0, 7) >= '2027-01'
  ).length;
}

/**
 * Base histórica acumulada previa a enero 2027 (N).
 * - Trata commitments.paid_installments como el piso histórico previo a 2027-01 (ej. N = 5).
 * - NUNCA suma paid_installments + paid_rows_count como cuotas históricas adicionales.
 * - Si start_date < 2027-01-01 y el RPC ya incrementó paid_installments por encima del tope
 *   posible pre-2027, descuenta las filas >= 2027-01-01 para evitar doble conteo.
 */
export function getHistoricalInstallmentsBase(
  commitment: Commitment,
  commitmentPayments: CommitmentPayment[] = []
): number {
  const rawPaid = Math.max(0, commitment.paidInstallments || 0);
  if (commitment.isIndefinite) return rawPaid;

  const step = getFrequencyStepMonths(commitment.frequency) || 1;
  const realizedFrom2027 = getRealizedPaymentsFrom2027Count(commitment.id, commitmentPayments);

  const startStr = commitment.startDate?.slice(0, 10);
  if (startStr && startStr < COMMITMENT_PROJECTION_START_DATE) {
    const start = parseISODate(startStr);
    const pre2027Months = (2026 - start.year) * 12 + (12 - start.month);
    if (pre2027Months >= 0) {
      const maxPre2027 = Math.floor(pre2027Months / step) + 1;
      if (rawPaid > maxPre2027 && realizedFrom2027 > 0) {
        return Math.max(0, Math.min(maxPre2027, rawPaid - realizedFrom2027));
      }
    }
  }

  return rawPaid;
}

/**
 * Total efectivo de cuotas pagadas (informativo): base histórica previa a 2027 + realizadas >= 2027-01-01.
 */
export function getEffectivePaidInstallments(
  commitment: Commitment,
  commitmentPayments: CommitmentPayment[] = []
): number {
  const base = getHistoricalInstallmentsBase(commitment, commitmentPayments);
  const realizedFrom2027 = getRealizedPaymentsFrom2027Count(commitment.id, commitmentPayments);
  const total = base + realizedFrom2027;
  if (!commitment.isIndefinite && commitment.totalInstallments != null && commitment.totalInstallments > 0) {
    return Math.min(commitment.totalInstallments, total);
  }
  return total;
}

/**
 * Devuelve el número de cuota correlativo (1..totalInstallments) para (year, month),
 * o null si es indefinido o no aplica al mes.
 * - Desde 2027-01 en adelante, ancla en max(2027-01, start_date) usando la base histórica N
 *   (sin depender de que start_date figure en 2027-01-01):
 *     2027-01 -> (N + 1)/total, 2027-02 -> (N + 2)/total, 2027-03 -> (N + 3)/total.
 * - En meses históricos <= 2026-12, calcula en reversa respecto a N para referencia informativa.
 */
export function getScheduledInstallmentNumber(
  commitment: Commitment,
  year: number,
  month: number,
  commitmentPayments: CommitmentPayment[] = []
): number | null {
  if (commitment.isIndefinite || commitment.totalInstallments == null || commitment.totalInstallments <= 0) {
    return null;
  }

  const step = getFrequencyStepMonths(commitment.frequency);
  const monthStart = toISODate(year, month, 1);
  const monthEnd = toISODate(year, month, daysInMonth(year, month));
  const startDate = commitment.startDate.slice(0, 10);
  if (compareISO(startDate, monthEnd) > 0) return null;

  if (step === 0) {
    const start = parseISODate(startDate);
    return start.year === year && start.month === month ? 1 : null;
  }
  if (!step) return null;

  const baseN = getHistoricalInstallmentsBase(commitment, commitmentPayments);

  // Meses >= 2027-01: numeración correlativa desde N + 1 (o 1 si inicia después de 2027-01)
  if (compareISO(monthStart, COMMITMENT_PROJECTION_START_DATE) >= 0) {
    const startsAfter2027 = compareISO(startDate, '2027-01-31') > 0;
    const anchor = startsAfter2027 ? parseISODate(startDate) : { year: 2027, month: 1 };
    const monthDiff = (year - anchor.year) * 12 + (month - anchor.month);
    if (monthDiff < 0 || monthDiff % step !== 0) return null;

    const seq = baseN + Math.floor(monthDiff / step) + 1;
    if (seq < 1 || seq > commitment.totalInstallments) return null;
    return seq;
  }

  // Meses históricos <= 2026-12: cálculo informativo hacia atrás desde base histórica N
  const monthsBefore2027 = (2027 - year) * 12 + (1 - month);
  if (monthsBefore2027 <= 0) return null;
  if ((monthsBefore2027 - 1) % step !== 0) return null;

  const histNum = baseN - Math.floor((monthsBefore2027 - 1) / step);
  if (histNum < 1 || histNum > baseN || histNum > commitment.totalInstallments) return null;
  return histNum;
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
  matchedTransactions: Transaction[] = [],
  commitmentPayments: CommitmentPayment[] = []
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
    const scheduledIndex = getScheduledInstallmentNumber(commitment, year, month, commitmentPayments);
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

    if (!isCommitmentActiveInMonth(commitment, year, month, paymentRecord, matchedTxs, commitmentPayments)) {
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

    const installmentNumber = getScheduledInstallmentNumber(commitment, year, month, commitmentPayments);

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
