import type {
  Commitment,
  CommitmentPayment,
  CreditCard,
  CreditCardCycleStatement,
  ProjectedCardPaymentItem,
  ProjectedCommitmentItem,
  Transaction,
} from '../types/domain';
import {
  addDaysISO,
  addMonths,
  compareISO,
  cycleKeyFromYearMonth,
  isSameMonth,
  parseCycleKey,
  parseISODate,
  toISODate,
} from '../utils/date';
import {
  buildProjectedCommitmentsForMonth,
  COMMITMENT_PROJECTION_START_DATE,
} from './commitmentProjection';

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
 * Incluye compromisos pendientes con payment_method = 'tarjeta_credito' del ciclo correspondiente
 * sin duplicar los ya registrados como transacciones (cuota_tarjeta / commitment_id) y sin afectar caja bancaria.
 */
export function computeCreditCardStatement(
  card: CreditCard,
  cycleKey: string,
  transactions: Transaction[],
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = []
): CreditCardCycleStatement {
  const { periodStart, periodEnd, dueDate } = getCardCycleWindow(card, cycleKey);

  const cardTxs = transactions.filter(
    (tx) => tx.creditCardId === card.id && tx.status !== 'cancelado' && tx.status !== 'borrador'
  );

  let previousChargesCents = card.initialUsedBalanceCents;
  let previousPaymentsCents = 0;
  let purchasesCents = 0;
  let installmentsCents = 0;
  let paymentsAppliedCents = 0;
  let futureChargesCents = 0;

  const cycleTransactions: Transaction[] = [];
  const paymentTransactions: Transaction[] = [];

  for (const tx of cardTxs) {
    const txDate = (tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date).slice(0, 10);
    const effectiveCycle = tx.creditCardCycleKey || resolveCardCycleKey(card, txDate);

    if (tx.type === 'pago_tarjeta') {
      // Un pago se aplica al ciclo si coincide su clave o si cayó después del corte y antes del vencimiento (+5 días gracia)
      const isMatchingCycle = tx.creditCardCycleKey
        ? tx.creditCardCycleKey === cycleKey
        : compareISO(txDate, periodStart) >= 0 && compareISO(txDate, addDaysISO(dueDate, 5)) <= 0;

      if (tx.creditCardCycleKey ? tx.creditCardCycleKey < cycleKey : compareISO(txDate, periodStart) < 0) {
        previousPaymentsCents += tx.amountCents;
      } else if (isMatchingCycle) {
        paymentsAppliedCents += tx.amountCents;
        paymentTransactions.push(tx);
      }
      continue;
    }

    if (tx.type === 'ingreso') {
      // Reembolso o nota de crédito a tarjeta
      if (effectiveCycle < cycleKey) previousPaymentsCents += tx.amountCents;
      else if (effectiveCycle === cycleKey) {
        paymentsAppliedCents += tx.amountCents;
        cycleTransactions.push(tx);
      }
      continue;
    }

    // Compras y cuotas con tarjeta
    if (effectiveCycle < cycleKey) {
      previousChargesCents += tx.amountCents;
    } else if (effectiveCycle === cycleKey) {
      if (tx.type === 'cuota_tarjeta') installmentsCents += tx.amountCents;
      else purchasesCents += tx.amountCents;
      cycleTransactions.push(tx);
    } else {
      futureChargesCents += tx.amountCents;
    }
  }

  // Proyectar compromisos TDC pendientes que caigan dentro de este ciclo (evita doble conteo)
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
  const totalDebtCents = Math.max(0, statementBalanceCents + futureChargesCents);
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
    cycleTransactions: cycleTransactions.sort((a, b) => compareISO(b.date, a.date)),
    paymentTransactions: paymentTransactions.sort((a, b) => compareISO(b.date, a.date)),
    projectedCharges: projectedCharges.sort((a, b) => compareISO(a.dueDate, b.dueDate)),
  };
}

/**
 * Calcula la deuda total consolidada actual de todas las tarjetas activas.
 */
export function computeTotalCardDebtCents(
  cards: CreditCard[],
  cycleKey: string,
  transactions: Transaction[],
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = []
): number {
  return cards
    .filter((c) => c.isActive)
    .reduce(
      (sum, card) =>
        sum +
        computeCreditCardStatement(card, cycleKey, transactions, commitments, commitmentPayments)
          .totalDebtCents,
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
  commitmentPayments: CommitmentPayment[] = []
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
      commitmentPayments
    );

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
