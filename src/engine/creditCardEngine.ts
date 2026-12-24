import type { CreditCard, CreditCardCycleStatement, Transaction } from '../types/domain';
import { addDaysISO, addMonths, compareISO, cycleKeyFromYearMonth, parseCycleKey, parseISODate, toISODate } from '../utils/date';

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
 */
export function computeCreditCardStatement(
  card: CreditCard,
  cycleKey: string,
  transactions: Transaction[]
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

  const previousBalanceCents = Math.max(0, previousChargesCents - previousPaymentsCents);
  const statementGrossCents = previousBalanceCents + purchasesCents + installmentsCents;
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
    paymentsAppliedCents,
    statementBalanceCents,
    totalDebtCents,
    availableCreditCents,
    utilizationPercent,
    isPaidInFull: statementGrossCents > 0 && statementBalanceCents === 0,
    cycleTransactions: cycleTransactions.sort((a, b) => compareISO(b.date, a.date)),
    paymentTransactions: paymentTransactions.sort((a, b) => compareISO(b.date, a.date)),
  };
}

/**
 * Calcula la deuda total consolidada actual de todas las tarjetas activas.
 */
export function computeTotalCardDebtCents(
  cards: CreditCard[],
  cycleKey: string,
  transactions: Transaction[]
): number {
  return cards
    .filter((c) => c.isActive)
    .reduce((sum, card) => sum + computeCreditCardStatement(card, cycleKey, transactions).totalDebtCents, 0);
}
