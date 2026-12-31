import type {
  Account,
  Commitment,
  CommitmentPayment,
  CreditCard,
  DailyCashFlowPoint,
  ProjectedCardPaymentItem,
  ProjectedCommitmentItem,
  SavingsAccount,
  Transaction,
} from '../types/domain';
import { compareISO, daysInMonth, formatShortDM, getTodayISO, toISODate } from '../utils/date';
import {
  buildProjectedCommitmentsForMonth,
  COMMITMENT_PROJECTION_START_DATE,
  HISTORICAL_COMMITMENT_CUTOFF_DATE,
  type RecurringRuleGuard,
} from './commitmentProjection';
import { buildProjectedCardPaymentsForMonth } from './creditCardEngine';

const LIQUID_INFLOW_TYPES = new Set(['ingreso', 'retiro_ahorro']);
const LIQUID_OUTFLOW_TYPES = new Set([
  'gasto',
  'pago_tarjeta',
  'cuota_prestamo',
  'suscripcion',
  'servicio',
  'aporte_ahorro',
]);

/**
 * Determina el impacto en centavos sobre la liquidez disponible (cuentas de efectivo/banco)
 * de una transacción individual.
 * - Compras con tarjeta de crédito (creditCardId sin pago_tarjeta) NO afectan caja hasta el pago.
 * - Transferencias internas entre cuentas activas tienen impacto neto 0 en liquidez consolidada.
 * - Gasto desde ahorro no descuenta de cuentas corrientes (descuenta del bolsillo).
 */
export function getLiquidityDeltaCents(tx: Transaction): number {
  if (tx.status === 'cancelado' || tx.status === 'borrador') return 0;

  const isCardCharge =
    Boolean(tx.creditCardId) &&
    tx.type !== 'pago_tarjeta' &&
    tx.type !== 'ingreso' &&
    tx.type !== 'transferencia';

  if (isCardCharge || tx.type === 'cuota_tarjeta') {
    return 0;
  }

  if (tx.type === 'gasto_desde_ahorro') {
    return 0;
  }

  if (tx.type === 'transferencia') {
    // Entre cuentas propias la liquidez consolidada no cambia
    return 0;
  }

  if (LIQUID_INFLOW_TYPES.has(tx.type)) {
    return tx.amountCents;
  }

  if (LIQUID_OUTFLOW_TYPES.has(tx.type)) {
    return -tx.amountCents;
  }

  if (tx.type === 'ajuste') {
    return tx.paymentMethod === 'ingreso' ? tx.amountCents : -tx.amountCents;
  }

  if (tx.type === 'movimiento_planificado') {
    return -tx.amountCents;
  }

  return 0;
}

function normalizeISODate(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : null;
}

/**
 * Fecha de apertura efectiva por cuenta: GREATEST(opening_date, initial_date).
 * Si solo existe una, retorna esa; si ambas son null/vacías, retorna null
 * (y la cuenta no aporta saldo inicial).
 */
export function getEffectiveAccountOpeningDate(account: Account): string | null {
  const opening = normalizeISODate(account.openingDate);
  const initial = normalizeISODate(account.initialDate);
  if (opening && initial) {
    return compareISO(opening, initial) >= 0 ? opening : initial;
  }
  return opening || initial || null;
}

/**
 * Retorna true si una transacción corresponde a una cuota/compromiso histórico
 * (<= 2026-11-30 o anterior a la fecha de apertura efectiva de la cuenta),
 * debiendo excluirse completamente de flujos, totales proyectados y running_cents.
 */
function isExcludedHistoricalCommitmentTx(
  tx: Transaction,
  txDate: string,
  effectiveOpenDate: string | null
): boolean {
  const isCommitmentTx =
    tx.origin === 'commitment' || Boolean(tx.commitmentId) || tx.type === 'cuota_prestamo';
  if (!isCommitmentTx) return false;
  if (compareISO(txDate, HISTORICAL_COMMITMENT_CUTOFF_DATE) <= 0) return true;
  if (effectiveOpenDate && compareISO(txDate, effectiveOpenDate) < 0) return true;
  return false;
}

function getEarliestActiveAccountOpeningDate(
  activeAccounts: Account[],
  liquidityStartDate?: string | null
): string | null {
  let earliest: string | null = null;
  for (const acc of activeAccounts) {
    const d = getEffectiveAccountOpeningDate(acc);
    if (!d) continue;
    if (!earliest || compareISO(d, earliest) < 0) earliest = d;
  }
  return earliest ?? normalizeISODate(liquidityStartDate);
}

/**
 * Devuelve true si la cuenta ya está abierta al cierre de un período dado (monthEnd >= effectiveOpeningDate).
 */
export function isAccountOpenAsOf(account: Account, asOfDate: string): boolean {
  const effectiveOpen = getEffectiveAccountOpeningDate(account);
  if (!effectiveOpen) return false;
  const cutoff = normalizeISODate(asOfDate);
  if (!cutoff) return false;
  return compareISO(cutoff, effectiveOpen) >= 0;
}

/**
 * Calcula el saldo real de una cuenta específica hasta una fecha de corte inclusive (ej. month_end).
 * Si la fecha de apertura efectiva es null o posterior a asOfDate, retorna 0.
 */
export function computeAccountBalanceCents(
  account: Account,
  transactions: Transaction[],
  asOfDate: string = getTodayISO()
): number {
  const effectiveOpen = getEffectiveAccountOpeningDate(account);
  const cutoff = normalizeISODate(asOfDate);
  if (!effectiveOpen || !cutoff || compareISO(cutoff, effectiveOpen) < 0) {
    return 0;
  }

  let balance = account.initialBalanceCents;
  for (const tx of transactions) {
    if (tx.status !== 'realizado') continue;
    const txDate = normalizeISODate(tx.realDate || tx.date);
    if (!txDate) continue;
    if (isExcludedHistoricalCommitmentTx(tx, txDate, effectiveOpen)) continue;
    if (compareISO(txDate, effectiveOpen) < 0) continue;
    if (compareISO(txDate, cutoff) > 0) continue;

    if (tx.type === 'transferencia') {
      if (tx.accountId === account.id) balance -= tx.amountCents;
      if (tx.transferToAccountId === account.id) balance += tx.amountCents;
      continue;
    }

    if (tx.accountId !== account.id) continue;
    if (tx.creditCardId && tx.type !== 'pago_tarjeta' && tx.type !== 'ingreso') continue;

    if (LIQUID_INFLOW_TYPES.has(tx.type)) balance += tx.amountCents;
    else if (LIQUID_OUTFLOW_TYPES.has(tx.type)) balance -= tx.amountCents;
    else if (tx.type === 'ajuste') balance -= tx.amountCents;
  }
  return balance;
}

/**
 * Calcula el saldo real consolidado de todas las cuentas activas hasta asOfDate (ej. month_end).
 * Respeta estrictamente la fecha de apertura efectiva de cada cuenta y el liquidityStartDate opcional.
 * Las transacciones con status = 'cancelado' o 'borrador' se ignoran siempre.
 */
export function computeTotalLiquidityCents(
  accounts: Account[],
  transactions: Transaction[],
  asOfDate: string = getTodayISO(),
  liquidityStartDate?: string | null
): number {
  const cutoff = normalizeISODate(asOfDate);
  if (!cutoff) return 0;

  const activeAccounts = accounts.filter((a) => a.isActive);
  const openDatesById = new Map<string, string>();
  let total = 0;

  for (const acc of activeAccounts) {
    const effectiveOpen = getEffectiveAccountOpeningDate(acc);
    if (!effectiveOpen) continue;
    openDatesById.set(acc.id, effectiveOpen);
    if (compareISO(cutoff, effectiveOpen) >= 0) {
      total += acc.initialBalanceCents;
    }
  }

  const effectiveStart = normalizeISODate(liquidityStartDate);
  const earliestAccountOpen = getEarliestActiveAccountOpeningDate(activeAccounts, liquidityStartDate);

  for (const tx of transactions) {
    if (tx.status !== 'realizado') continue;
    const txDate = normalizeISODate(tx.realDate || tx.date);
    if (!txDate) continue;
    if (isExcludedHistoricalCommitmentTx(tx, txDate, earliestAccountOpen)) continue;
    if (compareISO(txDate, cutoff) > 0) continue;
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;

    if (tx.accountId) {
      const accOpen = openDatesById.get(tx.accountId);
      if (!accOpen || compareISO(cutoff, accOpen) < 0 || compareISO(txDate, accOpen) < 0) {
        continue;
      }
    }

    total += getLiquidityDeltaCents(tx);
  }
  return total;
}

/**
 * Calcula p_opening_cents para la RPC public.project_month_cashflow(p_user_id, p_month_start, p_opening_cents).
 * - Si month_end < fecha_apertura_efectiva de una cuenta: esa cuenta aporta 0.
 * - Si fecha_apertura_efectiva <= month_end: suma su saldo inicial más los movimientos previos al inicio del mes
 *   (excluyendo siempre status = 'cancelado' y 'borrador').
 */
export function computeRpcOpeningCentsForMonth(
  year: number,
  month: number,
  accounts: Account[],
  transactions: Transaction[],
  liquidityStartDate?: string | null
): number {
  const numDays = daysInMonth(year, month);
  const monthStart = toISODate(year, month, 1);
  const monthEnd = toISODate(year, month, numDays);
  const effectiveStart = normalizeISODate(liquidityStartDate);

  const activeAccounts = accounts.filter((a) => a.isActive);
  const openDatesById = new Map<string, string>();
  let openingCents = 0;

  for (const acc of activeAccounts) {
    const effectiveOpen = getEffectiveAccountOpeningDate(acc);
    if (!effectiveOpen) continue;
    openDatesById.set(acc.id, effectiveOpen);
    if (compareISO(monthEnd, effectiveOpen) >= 0) {
      openingCents += acc.initialBalanceCents;
    }
  }

  const earliestAccountOpen = getEarliestActiveAccountOpeningDate(activeAccounts, liquidityStartDate);

  for (const tx of transactions) {
    if (tx.status !== 'realizado') continue;
    const txDate = normalizeISODate(tx.realDate || tx.date);
    if (!txDate) continue;
    if (isExcludedHistoricalCommitmentTx(tx, txDate, earliestAccountOpen)) continue;
    if (compareISO(txDate, monthStart) >= 0) continue;
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;

    if (tx.accountId) {
      const accOpen = openDatesById.get(tx.accountId);
      if (!accOpen || compareISO(monthEnd, accOpen) < 0 || compareISO(txDate, accOpen) < 0) {
        continue;
      }
    }

    openingCents += getLiquidityDeltaCents(tx);
  }

  return openingCents;
}

/**
 * Calcula el saldo actual de un bolsillo de ahorro en función de su saldo inicial
 * y movimientos realizados vinculados.
 */
export function computeSavingsBalanceCents(
  savings: SavingsAccount,
  transactions: Transaction[]
): number {
  let hasLinkedTx = false;
  let balance = savings.initialBalanceCents;
  for (const tx of transactions) {
    if (tx.status !== 'realizado' || tx.savingsAccountId !== savings.id) continue;
    if (tx.type === 'aporte_ahorro') {
      hasLinkedTx = true;
      balance += tx.amountCents;
    } else if (tx.type === 'retiro_ahorro' || tx.type === 'gasto_desde_ahorro') {
      hasLinkedTx = true;
      balance -= tx.amountCents;
    }
  }
  return hasLinkedTx ? Math.max(0, balance) : Math.max(0, savings.currentBalanceCents);
}

/**
 * Construye la serie diaria de flujo de caja (real vs proyectado) para un mes determinado.
 * - Cuentas cuya fecha de apertura efectiva es null o posterior a month_end aportan 0 todo el mes.
 * - Cuentas abiertas antes de month_start suman su saldo inicial en la apertura del día 1.
 * - Cuentas cuya fecha de apertura efectiva cae dentro del mes suman su saldo inicial exactamente ese día.
 * - Transacciones con status = 'cancelado' o 'borrador' se excluyen siempre.
 * - Compromisos pendientes no-TDC se proyectan en meses >= 2027-01-01 evitando doble conteo.
 */
export function buildDailyCashFlow(
  year: number,
  month: number,
  accounts: Account[],
  transactions: Transaction[],
  liquidityStartDate?: string | null,
  commitments: Commitment[] = [],
  commitmentPayments: CommitmentPayment[] = [],
  recurringRules: RecurringRuleGuard[] = [],
  creditCards: CreditCard[] = []
): {
  points: DailyCashFlowPoint[];
  openingBalanceCents: number;
  rpcOpeningCents: number;
  closingRealBalanceCents: number;
  closingProjectedBalanceCents: number;
  totalRealIncomeCents: number;
  totalRealExpenseCents: number;
  totalPlannedIncomeCents: number;
  totalPlannedExpenseCents: number;
  overdraftDaysCount: number;
  minProjectedBalanceCents: number;
} {
  const numDays = daysInMonth(year, month);
  const firstDay = toISODate(year, month, 1);
  const monthEnd = toISODate(year, month, numDays);
  const monthPrefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  const activeAccounts = accounts.filter((a) => a.isActive);
  const effectiveStart = normalizeISODate(liquidityStartDate);

  const openDatesById = new Map<string, string>();
  const openingInjectionsByDay = new Map<string, number>();

  // Saldo de apertura al día 1 (solo cuentas abiertas estrictamente antes de firstDay)
  let openingBalance = 0;

  for (const acc of activeAccounts) {
    const effectiveOpen = getEffectiveAccountOpeningDate(acc);
    if (!effectiveOpen) continue;
    openDatesById.set(acc.id, effectiveOpen);

    if (compareISO(effectiveOpen, firstDay) < 0) {
      openingBalance += acc.initialBalanceCents;
    } else if (compareISO(effectiveOpen, monthEnd) <= 0) {
      // Cae dentro del mes seleccionado: se incorpora en su fecha efectiva exacta
      openingInjectionsByDay.set(
        effectiveOpen,
        (openingInjectionsByDay.get(effectiveOpen) ?? 0) + acc.initialBalanceCents
      );
    }
    // Si effectiveOpen > monthEnd: aporta 0 en este mes
  }

  let openingProjected = openingBalance;

  const earliestAccountOpen = getEarliestActiveAccountOpeningDate(activeAccounts, liquidityStartDate);

  // Acumular movimientos previos a firstDay solo para cuentas ya abiertas antes de firstDay
  for (const tx of transactions) {
    if (tx.status === 'cancelado' || tx.status === 'borrador') continue;
    const txDate = normalizeISODate(tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date);
    if (!txDate) continue;
    if (isExcludedHistoricalCommitmentTx(tx, txDate, earliestAccountOpen)) continue;
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;
    if (compareISO(txDate, firstDay) >= 0) continue;

    if (tx.accountId) {
      const accOpen = openDatesById.get(tx.accountId);
      if (!accOpen || compareISO(accOpen, firstDay) >= 0 || compareISO(txDate, accOpen) < 0) {
        continue;
      }
    }

    const delta = getLiquidityDeltaCents(tx);
    if (tx.status === 'realizado') openingBalance += delta;
    openingProjected += delta;
  }

  // Agrupar transacciones del mes por día efectivo
  const byDay = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.status === 'cancelado' || tx.status === 'borrador') continue;
    const txDate = normalizeISODate(tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date);
    if (!txDate || !txDate.startsWith(monthPrefix)) continue;
    if (isExcludedHistoricalCommitmentTx(tx, txDate, earliestAccountOpen)) continue;
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;

    if (tx.accountId) {
      const accOpen = openDatesById.get(tx.accountId);
      if (!accOpen || compareISO(monthEnd, accOpen) < 0 || compareISO(txDate, accOpen) < 0) {
        continue;
      }
    }

    const list = byDay.get(txDate) ?? [];
    list.push(tx);
    byDay.set(txDate, list);
  }

  // Proyectar compromisos pendientes banco/efectivo/ahorros en meses >= 2027-01-01 (sin TDC)
  const plannedCommitmentsByDay = new Map<string, ProjectedCommitmentItem[]>();
  const plannedCardPaymentsByDay = new Map<string, ProjectedCardPaymentItem[]>();
  const hasOpenAccountInMonth = Array.from(openDatesById.values()).some(
    (openDate) => compareISO(monthEnd, openDate) >= 0
  );

  if (compareISO(firstDay, COMMITMENT_PROJECTION_START_DATE) >= 0 && hasOpenAccountInMonth) {
    if (commitments.length > 0) {
      const projectedItems = buildProjectedCommitmentsForMonth(
        year,
        month,
        commitments,
        transactions,
        commitmentPayments,
        creditCards,
        { onlyBankFlow: true, recurringRules }
      );
      for (const item of projectedItems) {
        const list = plannedCommitmentsByDay.get(item.dueDate) ?? [];
        list.push(item);
        plannedCommitmentsByDay.set(item.dueDate, list);
      }
    }

    // Proyectar remanente de pago TDC en su fecha de pago efectiva (COALESCE(usual_payment_day, payment_due_day))
    if (creditCards.length > 0) {
      const projectedCardPays = buildProjectedCardPaymentsForMonth(
        year,
        month,
        creditCards,
        transactions,
        commitments,
        commitmentPayments,
        { accounts, liquidityStartDate }
      );
      for (const cp of projectedCardPays) {
        const list = plannedCardPaymentsByDay.get(cp.paymentDate) ?? [];
        list.push(cp);
        plannedCardPaymentsByDay.set(cp.paymentDate, list);
      }
    }
  }

  const points: DailyCashFlowPoint[] = [];
  let runningReal = openingBalance;
  let runningProjected = openingProjected;
  let totalRealIncomeCents = 0;
  let totalRealExpenseCents = 0;
  let totalPlannedIncomeCents = 0;
  let totalPlannedExpenseCents = 0;
  let overdraftDaysCount = 0;
  let minProjectedBalanceCents = openingProjected;

  for (let d = 1; d <= numDays; d++) {
    const iso = toISODate(year, month, d);
    const dayInjection = openingInjectionsByDay.get(iso) ?? 0;
    if (dayInjection !== 0) {
      runningReal += dayInjection;
      runningProjected += dayInjection;
    }

    const dayTxs = byDay.get(iso) ?? [];
    const dayPlannedCommitments = plannedCommitmentsByDay.get(iso) ?? [];
    const dayPlannedCardPayments = plannedCardPaymentsByDay.get(iso) ?? [];

    let realIncome = 0;
    let realExpense = 0;
    let plannedIncome = 0;
    let plannedExpense = 0;

    for (const tx of dayTxs) {
      const delta = getLiquidityDeltaCents(tx);
      if (delta === 0) continue;
      if (tx.status === 'realizado') {
        if (delta > 0) realIncome += delta;
        else realExpense += Math.abs(delta);
        runningReal += delta;
      } else if (tx.status === 'planificado') {
        if (delta > 0) plannedIncome += delta;
        else plannedExpense += Math.abs(delta);
      }
      runningProjected += delta;
    }

    // Sumar compromisos bancarios/efectivo/ahorros pendientes únicamente a la proyección
    for (const item of dayPlannedCommitments) {
      plannedExpense += item.amountCents;
      runningProjected -= item.amountCents;
    }

    // Sumar remanentes proyectados de pago TDC en su día de pago únicamente a la proyección
    for (const cp of dayPlannedCardPayments) {
      plannedExpense += cp.projectedAmountCents;
      runningProjected -= cp.projectedAmountCents;
    }

    totalRealIncomeCents += realIncome;
    totalRealExpenseCents += realExpense;
    totalPlannedIncomeCents += plannedIncome;
    totalPlannedExpenseCents += plannedExpense;

    const isOverdraftReal = runningReal < 0;
    const isOverdraftProjected = runningProjected < 0;
    if (isOverdraftProjected || isOverdraftReal) overdraftDaysCount += 1;
    if (runningProjected < minProjectedBalanceCents) minProjectedBalanceCents = runningProjected;

    points.push({
      date: iso,
      dayNumber: d,
      label: formatShortDM(iso),
      realIncomeCents: realIncome,
      realExpenseCents: realExpense,
      plannedIncomeCents: plannedIncome,
      plannedExpenseCents: plannedExpense,
      realBalanceCents: runningReal,
      projectedBalanceCents: runningProjected,
      varianceCents: runningProjected - runningReal,
      isOverdraftReal,
      isOverdraftProjected,
      transactions: dayTxs,
      plannedCommitments: dayPlannedCommitments,
      plannedCardPayments: dayPlannedCardPayments,
    });
  }

  const rpcOpeningCents = computeRpcOpeningCentsForMonth(
    year,
    month,
    accounts,
    transactions,
    liquidityStartDate
  );

  return {
    points,
    openingBalanceCents: openingBalance,
    rpcOpeningCents,
    closingRealBalanceCents: runningReal,
    closingProjectedBalanceCents: runningProjected,
    totalRealIncomeCents,
    totalRealExpenseCents,
    totalPlannedIncomeCents,
    totalPlannedExpenseCents,
    overdraftDaysCount,
    minProjectedBalanceCents,
  };
}
