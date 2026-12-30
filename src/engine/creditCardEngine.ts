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
 * Tipos de transacción que SÍ representan cargos reales en una tarjeta de crédito.
 * Excluye explícitamente pago_tarjeta, transferencia, movimiento_planificado,
 * aporte_ahorro, retiro_ahorro, gasto_desde_ahorro e ingreso.
 */
const CARD_CHARGE_TYPES = new Set<Transaction['type']>([
  'gasto',
  'cuota_tarjeta',
  'cuota_prestamo',
  'suscripcion',
  'servicio',
  'ajuste',
]);

function isCardChargeTransaction(tx: Transaction): boolean {
  if (tx.origin === 'credit_card_statement') return false;
  if (!CARD_CHARGE_TYPES.has(tx.type)) return false;
  if (tx.type === 'ajuste' && tx.paymentMethod === 'ingreso') return false;
  return true;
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
 * Determina el único ciclo al que corresponde el saldo utilizado inicial (initial_used_balance_cents)
 * para evitar que se arrastre infinitamente en ciclos posteriores.
 */
function resolveInitialBalanceCycleKey(
  card: CreditCard,
  effectiveOpeningDate: string | null,
  cardTxs: Transaction[]
): string | null {
  if (card.initialUsedBalanceCents <= 0) return null;

  if (effectiveOpeningDate) {
    const { year, month } = parseISODate(effectiveOpeningDate);
    const openingCycle = cycleKeyFromYearMonth(year, month);
    const openingWindow = getCardCycleWindow(card, openingCycle);
    if (compareISO(openingWindow.dueDate, effectiveOpeningDate) >= 0) {
      return openingCycle;
    }
    const next = addMonths(year, month, 1);
    return cycleKeyFromYearMonth(next.year, next.month);
  }

  if (cardTxs.length > 0) {
    let earliest: string | null = null;
    for (const tx of cardTxs) {
      const c = tx.creditCardCycleKey || resolveCardCycleKey(card, getEffectiveTxDate(tx));
      if (!earliest || c < earliest) earliest = c;
    }
    return earliest;
  }

  return null;
}

/**
 * True cuando una transacción origin='commitment' (o cuota_tarjeta con commitment_id)
 * ya está explícitamente asignada a su credit_card_cycle_key y tiene un registro
 * commitment_payments en estado 'realizado' para ese periodo/ciclo.
 * Evita mostrarla como "Fuera de este ciclo" en meses anteriores.
 */
function isAssignedRealizedCommitmentForCycle(
  tx: Transaction,
  effectiveCycle: string,
  commitmentPayments: CommitmentPayment[]
): boolean {
  if (!tx.creditCardCycleKey) return false;
  const isCommitmentTx =
    tx.origin === 'commitment' || (Boolean(tx.commitmentId) && tx.type === 'cuota_tarjeta');
  if (!isCommitmentTx) return false;

  return commitmentPayments.some((cp) => {
    if (cp.status !== 'realizado') return false;
    if (cp.transactionId && cp.transactionId === tx.id) return true;
    if (!tx.commitmentId || cp.commitmentId !== tx.commitmentId) return false;
    return cp.cycleKey === effectiveCycle || cp.periodMonth.slice(0, 7) === effectiveCycle;
  });
}

/**
 * Calcula el remanente explícito no pagado del ciclo inmediatamente anterior SOLO si
 * hubo un pago_tarjeta parcial ('realizado') que no cubrió el total del corte previo.
 * Si no hay pago registrado (se asume cubierto/proyectado por project_month_cashflow), retorna 0.
 */
function computeUnpaidPreviousCycleRemainderCents(
  card: CreditCard,
  prevCycleKey: string,
  cardTxs: Transaction[],
  commitments: Commitment[],
  commitmentPayments: CommitmentPayment[],
  initialBalanceCycleKey: string | null
): number {
  const prevWindow = getCardCycleWindow(card, prevCycleKey);
  let prevGross = prevCycleKey === initialBalanceCycleKey ? card.initialUsedBalanceCents : 0;
  let prevPaidRealized = 0;

  const prevCycleTxs: Transaction[] = [];
  for (const tx of cardTxs) {
    const txDate = getEffectiveTxDate(tx);
    const effectiveCycle = tx.creditCardCycleKey || resolveCardCycleKey(card, txDate);

    if (tx.type === 'pago_tarjeta') {
      const isMatchingPrev = tx.creditCardCycleKey
        ? tx.creditCardCycleKey === prevCycleKey
        : compareISO(txDate, prevWindow.periodStart) >= 0 &&
          compareISO(txDate, addDaysISO(prevWindow.dueDate, 5)) <= 0;
      if (isMatchingPrev && tx.status === 'realizado') {
        prevPaidRealized += tx.amountCents;
      }
      continue;
    }

    if (effectiveCycle !== prevCycleKey) continue;
    if (tx.type === 'ingreso') {
      if (tx.status === 'realizado') prevPaidRealized += tx.amountCents;
      continue;
    }
    if (!isCardChargeTransaction(tx)) continue;
    prevCycleTxs.push(tx);
  }

  // Sin pago parcial registrado no se arrastra saldo al ciclo siguiente (evita bola de nieve $5 -> $10 -> $15)
  if (prevPaidRealized <= 0) return 0;

  const dedupPrevCharges = deduplicateCardTransactions(prevCycleTxs);
  prevGross += dedupPrevCharges.reduce((sum, tx) => sum + tx.amountCents, 0);

  if (commitments.length > 0) {
    const cardCommitments = commitments.filter((c) => c.creditCardId === card.id);
    if (cardCommitments.length > 0) {
      const startParts = parseISODate(prevWindow.periodStart);
      const endParts = parseISODate(prevWindow.periodEnd);
      const candidateMonths = [{ year: startParts.year, month: startParts.month }];
      if (startParts.year !== endParts.year || startParts.month !== endParts.month) {
        candidateMonths.push({ year: endParts.year, month: endParts.month });
      }
      const seen = new Set<string>();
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
          if (item.cardCycleKey !== prevCycleKey) continue;
          const k = `${item.commitmentId}:${item.periodMonth}`;
          if (seen.has(k)) continue;
          const covered = dedupPrevCharges.some((tx) => tx.commitmentId === item.commitmentId);
          if (covered) continue;
          seen.add(k);
          prevGross += item.amountCents;
        }
      }
    }
  }

  return prevPaidRealized < prevGross ? prevGross - prevPaidRealized : 0;
}

/**
 * Calcula el estado de cuenta completo de una tarjeta para un ciclo YYYY-MM en centavos enteros.
 * - Si el mes del ciclo es anterior a la fecha de apertura efectiva, retorna $0.00 sin arrastrar
 *   initial_used_balance_cents ni cargos futuros.
 * - No acumula infinitamente cargos de ciclos anteriores: initial_used_balance_cents aplica únicamente
 *   al ciclo de apertura, y cada ciclo siguiente refleja únicamente lo exigible de su propia ventana.
 * - Oculta de "Fuera de este ciclo" las transacciones origin='commitment' ya asignadas a su cycle_key
 *   con commitment_payments.status = 'realizado'.
 * - Evita proyectar compromisos duplicados por commitment_id o cycle_key.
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
  const prevYM = addMonths(year, month, -1);
  const previousCycleKey = cycleKeyFromYearMonth(prevYM.year, prevYM.month);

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
      previousCycleKey,
      unpaidPreviousRemainderCents: 0,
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

  const initialBalanceCycleKey = resolveInitialBalanceCycleKey(card, effectiveOpeningDate, cardTxs);
  const isInitialBalanceCycle = initialBalanceCycleKey === cycleKey;
  let previousPaymentsForInitialCents = 0;

  const rawCycleCharges: Transaction[] = [];
  const rawCyclePayments: Transaction[] = [];
  const rawCycleCredits: Transaction[] = [];
  const rawOutOfCycle: OutOfCycleCardTransaction[] = [];

  for (const tx of cardTxs) {
    const txDate = getEffectiveTxDate(tx);
    const effectiveCycle = tx.creditCardCycleKey || resolveCardCycleKey(card, txDate);

    if (tx.type === 'pago_tarjeta' || tx.origin === 'credit_card_statement') {
      // Un pago realizado resta del saldo del ciclo; un pago planificado es solo proyección de liquidez y nunca altera la deuda
      if (tx.status !== 'realizado' || tx.type !== 'pago_tarjeta') continue;
      const isMatchingCycle = tx.creditCardCycleKey
        ? tx.creditCardCycleKey === cycleKey
        : compareISO(txDate, periodStart) >= 0 && compareISO(txDate, addDaysISO(dueDate, 5)) <= 0;

      if (isInitialBalanceCycle && (tx.creditCardCycleKey ? tx.creditCardCycleKey < cycleKey : compareISO(txDate, periodStart) < 0)) {
        previousPaymentsForInitialCents += tx.amountCents;
      } else if (isMatchingCycle) {
        rawCyclePayments.push(tx);
      }
      continue;
    }

    if (tx.type === 'ingreso') {
      // Reembolso o nota de crédito a tarjeta: solo los realizados restan deuda
      if (tx.status !== 'realizado') continue;
      if (isInitialBalanceCycle && effectiveCycle < cycleKey) {
        previousPaymentsForInitialCents += tx.amountCents;
      } else if (effectiveCycle === cycleKey) {
        rawCycleCredits.push(tx);
      } else if (effectiveCycle > cycleKey) {
        rawOutOfCycle.push({ transaction: tx, targetCycleKey: effectiveCycle });
      }
      continue;
    }

    // Permitir únicamente cargos reales de tarjeta (nunca pagos, transferencias ni proyecciones de liquidez)
    if (!isCardChargeTransaction(tx)) continue;

    // Compras y cuotas con tarjeta acotadas estrictamente al ciclo (sin arrastre infinito de ciclos previos)
    if (effectiveCycle === cycleKey) {
      rawCycleCharges.push(tx);
    } else if (effectiveCycle > cycleKey) {
      // No mostrar en "Fuera de este ciclo" si es un compromiso ya asignado y realizado en su propio cycle_key
      if (!isAssignedRealizedCommitmentForCycle(tx, effectiveCycle, commitmentPayments)) {
        rawOutOfCycle.push({ transaction: tx, targetCycleKey: effectiveCycle });
      }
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

          // Suprimir proyección si ya existe commitment_payments realizado/omitido para este commitment_id y cycle_key/period_month
          const alreadySettledByPayment = commitmentPayments.some(
            (cp) =>
              cp.commitmentId === item.commitmentId &&
              (cp.status === 'realizado' || cp.status === 'omitido') &&
              (cp.cycleKey === cycleKey || cp.periodMonth.slice(0, 7) === item.periodMonth.slice(0, 7))
          );
          if (alreadySettledByPayment) continue;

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

  // Saldo previo controlado: initial_used_balance_cents únicamente en su ciclo de apertura (sin bola de nieve infinita)
  const previousBalanceCents = isInitialBalanceCycle
    ? Math.max(0, card.initialUsedBalanceCents - previousPaymentsForInitialCents)
    : 0;

  // Remanente explícito de ciclo previo solo informativo (si hubo pago parcial real) para no duplicar con su propia proyección de pago
  const unpaidPreviousRemainderCents = isInitialBalanceCycle
    ? 0
    : computeUnpaidPreviousCycleRemainderCents(
        card,
        previousCycleKey,
        cardTxs,
        commitments,
        commitmentPayments,
        initialBalanceCycleKey
      );

  const statementGrossCents =
    previousBalanceCents + purchasesCents + installmentsCents + projectedChargesCents;
  const statementBalanceCents = Math.max(0, statementGrossCents - paymentsAppliedCents);
  // Deuda del corte estrictamente acotada al ciclo (sin arrastrar ciclos futuros ni previos ya proyectados)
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
    previousCycleKey,
    unpaidPreviousRemainderCents,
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
