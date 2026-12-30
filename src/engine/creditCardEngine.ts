import type {
  Account,
  Commitment,
  CommitmentPayment,
  CreditCard,
  CreditCardCycleStatement,
  OutOfCycleCardTransaction,
  ProjectedCardPaymentItem,
  ProjectedCommitmentItem,
  Transaction,
} from '../types/domain';
import {
  addDaysISO,
  addMonths,
  compareISO,
  cycleKeyFromYearMonth,
  daysInMonth,
  isSameMonth,
  parseCycleKey,
  parseISODate,
  toISODate,
} from '../utils/date';
import {
  buildProjectedCommitmentsForMonth,
  COMMITMENT_PROJECTION_START_DATE,
} from './commitmentProjection';

export interface CreditCardStatementOptions {
  /** Fecha de apertura efectiva explícita (YYYY-MM-DD). Si no se pasa, se deriva de accounts / liquidityStartDate. */
  effectiveOpeningDate?: string | null;
  accounts?: Account[];
  liquidityStartDate?: string | null;
}

function normalizeISODateLocal(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
}

function normalizeConcept(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function utcDayNumber(iso: string): number {
  const { year, month, day } = parseISODate(iso);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function absDayDiff(a: string, b: string): number {
  return Math.abs(utcDayNumber(a) - utcDayNumber(b));
}

function getEffectiveTxDate(tx: Transaction): string {
  return (tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date).slice(0, 10);
}

/**
 * Calcula la fecha de apertura efectiva de referencia para tarjetas usando
 * GREATEST(opening_date, initial_date) por cuenta activa (toma la más temprana entre cuentas activas).
 * Si ninguna cuenta activa tiene fecha definida, usa liquidityStartDate como respaldo.
 */
export function getEffectiveCardOpeningDate(
  accounts?: Account[],
  liquidityStartDate?: string | null
): string | null {
  let earliest: string | null = null;
  if (accounts && accounts.length > 0) {
    for (const acc of accounts) {
      if (!acc.isActive) continue;
      const opening = normalizeISODateLocal(acc.openingDate);
      const initial = normalizeISODateLocal(acc.initialDate);
      const effective =
        opening && initial ? (compareISO(opening, initial) >= 0 ? opening : initial) : opening || initial;
      if (!effective) continue;
      if (!earliest || compareISO(effective, earliest) < 0) {
        earliest = effective;
      }
    }
  }
  return earliest ?? normalizeISODateLocal(liquidityStartDate);
}

/**
 * Evita duplicados visuales cuando coexisten filas con el mismo commitment_id o
 * mismo concepto normalizado + monto dentro de una ventana de fecha cercana (<= 5 días).
 * Siempre prioriza 'realizado' sobre 'planificado'.
 */
function deduplicateCardTransactions(txs: Transaction[]): Transaction[] {
  if (txs.length <= 1) return txs;
  const sorted = [...txs].sort((a, b) => {
    const statusOrder = (s: Transaction['status']) => (s === 'realizado' ? 0 : s === 'planificado' ? 1 : 2);
    const diff = statusOrder(a.status) - statusOrder(b.status);
    if (diff !== 0) return diff;
    return compareISO(getEffectiveTxDate(b), getEffectiveTxDate(a));
  });

  const kept: Transaction[] = [];
  for (const candidate of sorted) {
    const candDate = getEffectiveTxDate(candidate);
    const candConcept = normalizeConcept(candidate.concept);
    const isDuplicate = kept.some((existing) => {
      if (existing.amountCents !== candidate.amountCents) return false;
      const exDate = getEffectiveTxDate(existing);
      if (absDayDiff(exDate, candDate) > 5) return false;

      if (existing.commitmentId && candidate.commitmentId && existing.commitmentId === candidate.commitmentId) {
        return true;
      }

      const exConcept = normalizeConcept(existing.concept);
      if (exConcept && candConcept && exConcept === candConcept) {
        const oneIsPlannedOrCommitment =
          existing.status !== candidate.status ||
          existing.origin === 'commitment' ||
          candidate.origin === 'commitment' ||
          Boolean(existing.commitmentId) ||
          Boolean(candidate.commitmentId);
        if (oneIsPlannedOrCommitment) return true;
      }

      return false;
    });

    if (!isDuplicate) kept.push(candidate);
  }
  return kept;
}

/**
 * Calcula las fechas exactas de inicio, cierre y vencimiento de pago para un ciclo YYYY-MM.
 * Ejemplo: si cutOffDay = 15 y paymentDueDay = 5, ciclo '2026-12' abarca del 16/11/2026 al 15/12/2026
 * y vence el 05/01/2027.
 */
export function getCardCycleWindow(card: CreditCard, cycleKey: string): {
  periodStart: string;
  periodEnd: string;
  dueDate: string;
} {
  const { year, month } = parseCycleKey(cycleKey);
  const prev = addMonths(year, month, -1);
  const periodEnd = toISODate(year, month, card.cutOffDay);
  const prevCutOff = toISODate(prev.year, prev.month, card.cutOffDay);
  const periodStart = addDaysISO(prevCutOff, 1);

  const dueMonth = card.paymentDueDay <= card.cutOffDay ? addMonths(year, month, 1) : { year, month };
  const dueDate = toISODate(dueMonth.year, dueMonth.month, card.paymentDueDay);

  return { periodStart, periodEnd, dueDate };
}

/**
 * Infiere la clave de ciclo (YYYY-MM) de una compra según el día de corte de la tarjeta.
 */
export function resolveCardCycleKey(card: CreditCard, txDateISO: string): string {
  const { year, month, day } = parseISODate(txDateISO);
  if (day <= card.cutOffDay) {
    return cycleKeyFromYearMonth(year, month);
  }
  const next = addMonths(year, month, 1);
  return cycleKeyFromYearMonth(next.year, next.month);
}

/**
 * Calcula el estado de cuenta completo de una tarjeta para un ciclo YYYY-MM en centavos enteros.
 * - Si el mes del ciclo es anterior a la fecha de apertura efectiva, retorna $0.00 sin arrastrar
 *   initial_used_balance_cents ni cargos futuros.
 * - Acota estrictamente el estado de cuenta y totalDebtCents a la ventana corte -> pago del ciclo.
 * - Separa cargos de ciclos futuros en outOfCycleTransactions (sin mezclarlos en el corte actual).
 * - Incluye compromisos pendientes con payment_method = 'tarjeta_credito' sin duplicar transacciones.
 */
export function computeCreditCardStatement(
  card: CreditCard,
  cycleKey: string,
  transactions: Transaction[],
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = [],
  options?: CreditCardStatementOptions
): CreditCardCycleStatement {
  const { periodStart, periodEnd, dueDate } = getCardCycleWindow(card, cycleKey);
  const { year, month } = parseCycleKey(cycleKey);
  const cycleMonthEnd = toISODate(year, month, daysInMonth(year, month));

  const effectiveOpeningDate =
    options?.effectiveOpeningDate !== undefined
      ? normalizeISODateLocal(options.effectiveOpeningDate)
      : getEffectiveCardOpeningDate(options?.accounts, options?.liquidityStartDate);

  // Mes anterior a la apertura efectiva: sin deuda ni arrastre de saldo inicial o ciclos futuros
  if (effectiveOpeningDate && compareISO(cycleMonthEnd, effectiveOpeningDate) < 0) {
    return {
      cardId: card.id,
      cycleKey,
      periodStart,
      periodEnd,
      dueDate,
      previousBalanceCents: 0,
      purchasesCents: 0,
      installmentsCents: 0,
      projectedChargesCents: 0,
      paymentsAppliedCents: 0,
      statementBalanceCents: 0,
      totalDebtCents: 0,
      availableCreditCents: card.limitCents,
      utilizationPercent: 0,
      isPaidInFull: false,
      isBeforeOpening: true,
      outOfCycleChargesCents: 0,
      outOfCycleTransactions: [],
      cycleTransactions: [],
      paymentTransactions: [],
      projectedCharges: [],
    };
  }

  const cardTxs = transactions.filter(
    (tx) => tx.creditCardId === card.id && tx.status !== 'cancelado' && tx.status !== 'borrador'
  );

  let previousChargesCents = card.initialUsedBalanceCents;
  let previousPaymentsCents = 0;

  const rawCycleCharges: Transaction[] = [];
  const rawCyclePayments: Transaction[] = [];
  const rawCycleCredits: Transaction[] = [];
  const rawOutOfCycle: OutOfCycleCardTransaction[] = [];

  for (const tx of cardTxs) {
    const txDate = getEffectiveTxDate(tx);
    const effectiveCycle = tx.creditCardCycleKey || resolveCardCycleKey(card, txDate);

    if (tx.type === 'pago_tarjeta') {
      // Un pago se aplica al ciclo si coincide su clave o si cayó dentro de la ventana corte -> vencimiento (+5 días gracia)
      const isMatchingCycle = tx.creditCardCycleKey
        ? tx.creditCardCycleKey === cycleKey
        : compareISO(txDate, periodStart) >= 0 && compareISO(txDate, addDaysISO(dueDate, 5)) <= 0;

      if (tx.creditCardCycleKey ? tx.creditCardCycleKey < cycleKey : compareISO(txDate, periodStart) < 0) {
        previousPaymentsCents += tx.amountCents;
      } else if (isMatchingCycle) {
        rawCyclePayments.push(tx);
      }
      continue;
    }

    if (tx.type === 'ingreso') {
      // Reembolso o nota de crédito a tarjeta
      if (effectiveCycle < cycleKey) previousPaymentsCents += tx.amountCents;
      else if (effectiveCycle === cycleKey) {
        rawCycleCredits.push(tx);
      } else {
        rawOutOfCycle.push({ transaction: tx, targetCycleKey: effectiveCycle });
      }
      continue;
    }

    // Compras y cuotas con tarjeta acotadas estrictamente al ciclo
    if (effectiveCycle < cycleKey) {
      previousChargesCents += tx.amountCents;
    } else if (effectiveCycle === cycleKey) {
      rawCycleCharges.push(tx);
    } else {
      rawOutOfCycle.push({ transaction: tx, targetCycleKey: effectiveCycle });
    }
  }

  const dedupCharges = deduplicateCardTransactions(rawCycleCharges);
  const dedupPayments = deduplicateCardTransactions(rawCyclePayments);
  const dedupCredits = deduplicateCardTransactions(rawCycleCredits);
  const cycleTransactions = [...dedupCharges, ...dedupCredits];
  const paymentTransactions = dedupPayments;

  let purchasesCents = 0;
  let installmentsCents = 0;
  for (const tx of dedupCharges) {
    if (tx.type === 'cuota_tarjeta') installmentsCents += tx.amountCents;
    else purchasesCents += tx.amountCents;
  }

  const paymentsAppliedCents =
    dedupPayments.reduce((sum, tx) => sum + tx.amountCents, 0) +
    dedupCredits.reduce((sum, tx) => sum + tx.amountCents, 0);

  // Deduplicar y ordenar movimientos fuera de ciclo / futuros (solo informativos, no suman al corte actual)
  const dedupOutOfCycleTxIds = new Set(
    deduplicateCardTransactions(rawOutOfCycle.map((o) => o.transaction)).map((tx) => tx.id)
  );
  const outOfCycleTransactions = rawOutOfCycle
    .filter((o) => dedupOutOfCycleTxIds.has(o.transaction.id))
    .sort((a, b) => compareISO(getEffectiveTxDate(a.transaction), getEffectiveTxDate(b.transaction)));

  const outOfCycleChargesCents = outOfCycleTransactions
    .filter((o) => o.transaction.type !== 'ingreso' && o.transaction.type !== 'pago_tarjeta')
    .reduce((sum, o) => sum + o.transaction.amountCents, 0);

  // Proyectar compromisos TDC pendientes que caigan dentro de este ciclo (evita doble conteo visual y numérico)
  const projectedCharges: ProjectedCommitmentItem[] = [];
  if (commitments.length > 0) {
    const cardCommitments = commitments.filter((c) => c.creditCardId === card.id);
    if (cardCommitments.length > 0) {
      const startParts = parseISODate(periodStart);
      const endParts = parseISODate(periodEnd);
      const candidateMonths: Array<{ year: number; month: number }> = [
        { year: startParts.year, month: startParts.month },
      ];
      if (startParts.year !== endParts.year || startParts.month !== endParts.month) {
        candidateMonths.push({ year: endParts.year, month: endParts.month });
      }
      const seenKeys = new Set<string>();
      for (const ym of candidateMonths) {
        const items = buildProjectedCommitmentsForMonth(
          ym.year,
          ym.month,
          cardCommitments,
          cardTxs,
          commitmentPayments,
          [card],
          { onlyCreditCard: true }
        );
        for (const item of items) {
          if (item.cardCycleKey !== cycleKey) continue;
          const dedupKey = `${item.commitmentId}:${item.periodMonth}`;
          if (seenKeys.has(dedupKey)) continue;

          // Evitar duplicados visuales si ya existe cargo en el ciclo con mismo commitment_id o concepto/monto cercano
          const itemConcept = normalizeConcept(item.title);
          const alreadyInCycle = cycleTransactions.some((tx) => {
            if (tx.commitmentId && tx.commitmentId === item.commitmentId) return true;
            if (
              tx.amountCents === item.amountCents &&
              itemConcept &&
              normalizeConcept(tx.concept) === itemConcept &&
              absDayDiff(getEffectiveTxDate(tx), item.dueDate) <= 5
            ) {
              return true;
            }
            return false;
          });
          if (alreadyInCycle) continue;

          seenKeys.add(dedupKey);
          projectedCharges.push(item);
        }
      }
    }
  }

  const projectedChargesCents = projectedCharges.reduce((sum, item) => sum + item.amountCents, 0);

  const previousBalanceCents = Math.max(0, previousChargesCents - previousPaymentsCents);
  const statementGrossCents =
    previousBalanceCents + purchasesCents + installmentsCents + projectedChargesCents;
  const statementBalanceCents = Math.max(0, statementGrossCents - paymentsAppliedCents);
  // Deuda del corte estrictamente acotada al ciclo (sin arrastrar cargos de ciclos futuros)
  const totalDebtCents = statementBalanceCents;
  const availableCreditCents = Math.max(0, card.limitCents - totalDebtCents);
  const utilizationPercent =
    card.limitCents > 0 ? Math.min(100, Math.round((totalDebtCents / card.limitCents) * 100)) : 0;

  return {
    cardId: card.id,
    cycleKey,
    periodStart,
    periodEnd,
    dueDate,
    previousBalanceCents,
    purchasesCents,
    installmentsCents,
    projectedChargesCents,
    paymentsAppliedCents,
    statementBalanceCents,
    totalDebtCents,
    availableCreditCents,
    utilizationPercent,
    isPaidInFull: statementGrossCents > 0 && statementBalanceCents === 0,
    isBeforeOpening: false,
    outOfCycleChargesCents,
    outOfCycleTransactions,
    cycleTransactions: cycleTransactions.sort((a, b) => compareISO(getEffectiveTxDate(b), getEffectiveTxDate(a))),
    paymentTransactions: paymentTransactions.sort((a, b) => compareISO(getEffectiveTxDate(b), getEffectiveTxDate(a))),
    projectedCharges: projectedCharges.sort((a, b) => compareISO(a.dueDate, b.dueDate)),
  };
}

/**
 * Calcula la deuda total consolidada de todas las tarjetas activas para el ciclo indicado,
 * respetando la fecha de apertura efectiva de las cuentas.
 */
export function computeTotalCardDebtCents(
  cards: CreditCard[],
  cycleKey: string,
  transactions: Transaction[],
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = [],
  options?: CreditCardStatementOptions
): number {
  return cards
    .filter((c) => c.isActive)
    .reduce(
      (sum, card) =>
        sum +
        computeCreditCardStatement(
          card,
          cycleKey,
          transactions,
          commitments,
          commitmentPayments,
          options
        ).totalDebtCents,
      0
    );
}

/**
 * Determina el ciclo YYYY-MM cuyo pago corresponde a (year, month) y su fecha de pago efectiva
 * usando COALESCE(usual_payment_day, payment_due_day), ajustada al último día del mes.
 */
export function resolveCardCycleDueInMonth(
  card: CreditCard,
  year: number,
  month: number
): { cycleKey: string; paymentDate: string; paymentDay: number } {
  const effectiveDay = card.usualPaymentDay ?? card.paymentDueDay;
  const paymentDate = toISODate(year, month, Math.max(1, effectiveDay));
  const paymentDay = parseISODate(paymentDate).day;
  const cycleYM =
    card.paymentDueDay <= card.cutOffDay ? addMonths(year, month, -1) : { year, month };
  return {
    cycleKey: cycleKeyFromYearMonth(cycleYM.year, cycleYM.month),
    paymentDate,
    paymentDay,
  };
}

/**
 * Calcula por cada tarjeta activa el pago proyectado pendiente para (year, month)
 * alineado con public.project_month_cashflow (solo meses >= 2027-01-01):
 *   remanente = initial_used_balance_cents + cargos realizados + compromisos TDC pendientes del ciclo - pago_tarjeta realizados
 * - Si ya existe pago_tarjeta realizado en el mes >= al saldo pendiente, no proyecta fila.
 * - Si el pago fue parcial, proyecta únicamente el remanente.
 */
export function buildProjectedCardPaymentsForMonth(
  year: number,
  month: number,
  cards: CreditCard[],
  transactions: Transaction[],
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = [],
  options?: CreditCardStatementOptions
): ProjectedCardPaymentItem[] {
  const periodMonth = toISODate(year, month, 1);
  if (compareISO(periodMonth, COMMITMENT_PROJECTION_START_DATE) < 0) {
    return [];
  }

  const results: ProjectedCardPaymentItem[] = [];

  for (const card of cards) {
    if (!card.isActive) continue;

    const { cycleKey, paymentDate, paymentDay } = resolveCardCycleDueInMonth(card, year, month);
    const statement = computeCreditCardStatement(
      card,
      cycleKey,
      transactions,
      commitments,
      commitmentPayments,
      options
    );
    if (statement.isBeforeOpening) continue;

    const countedPaymentIds = new Set(statement.paymentTransactions.map((tx) => tx.id));
    let extraRealizedInMonthCents = 0;
    let plannedCardPaymentsInMonthCents = 0;

    for (const tx of transactions) {
      if (tx.creditCardId !== card.id || tx.type !== 'pago_tarjeta') continue;
      if (tx.status === 'cancelado' || tx.status === 'borrador') continue;
      const txDate = (
        tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date
      ).slice(0, 10);
      if (!isSameMonth(txDate, year, month)) continue;

      if (tx.status === 'realizado') {
        if (!countedPaymentIds.has(tx.id)) {
          extraRealizedInMonthCents += tx.amountCents;
        }
      } else if (tx.status === 'planificado') {
        if (!countedPaymentIds.has(tx.id)) {
          plannedCardPaymentsInMonthCents += tx.amountCents;
        }
      }
    }

    const paidInMonthCents = statement.paymentsAppliedCents + extraRealizedInMonthCents;
    const remainingCents = Math.max(
      0,
      statement.statementBalanceCents - extraRealizedInMonthCents - plannedCardPaymentsInMonthCents
    );

    if (remainingCents <= 0) continue;

    results.push({
      cardId: card.id,
      cardName: card.name,
      bank: card.bank,
      last4Digits: card.last4Digits,
      cycleKey,
      periodMonth,
      paymentDate,
      paymentDay,
      statementBalanceCents: statement.statementBalanceCents,
      paidInMonthCents,
      projectedAmountCents: remainingCents,
      isPartial: paidInMonthCents > 0,
    });
  }

  return results.sort((a, b) => compareISO(a.paymentDate, b.paymentDate) || a.cardName.localeCompare(b.cardName));
}
