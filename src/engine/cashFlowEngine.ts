import type {
  Account,
  DailyCashFlowPoint,
  SavingsAccount,
  Transaction,
} from '../types/domain';
import { compareISO, daysInMonth, formatShortDM, getTodayISO, toISODate } from '../utils/date';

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

/**
 * Calcula el saldo actual real de una cuenta específica hasta una fecha de corte inclusive.
 */
export function computeAccountBalanceCents(
  account: Account,
  transactions: Transaction[],
  asOfDate: string = getTodayISO()
): number {
  let balance = account.initialBalanceCents;
  for (const tx of transactions) {
    if (tx.status !== 'realizado') continue;
    const txDate = (tx.realDate || tx.date).slice(0, 10);
    if (compareISO(txDate, account.initialDate.slice(0, 10)) < 0) continue;
    if (compareISO(txDate, asOfDate.slice(0, 10)) > 0) continue;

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
 * Calcula el saldo real consolidado de todas las cuentas activas hasta una fecha dada.
 */
export function computeTotalLiquidityCents(
  accounts: Account[],
  transactions: Transaction[],
  asOfDate: string = getTodayISO(),
  liquidityStartDate?: string | null
): number {
  const activeAccounts = accounts.filter((a) => a.isActive);
  let total = activeAccounts.reduce((acc, a) => acc + a.initialBalanceCents, 0);
  const effectiveStart = liquidityStartDate?.slice(0, 10) || null;

  for (const tx of transactions) {
    if (tx.status !== 'realizado') continue;
    const txDate = (tx.realDate || tx.date).slice(0, 10);
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;
    if (compareISO(txDate, asOfDate.slice(0, 10)) > 0) continue;
    total += getLiquidityDeltaCents(tx);
  }
  return total;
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
    hasLinkedTx = true;
    if (tx.type === 'aporte_ahorro') balance += tx.amountCents;
    else if (tx.type === 'retiro_ahorro' || tx.type === 'gasto_desde_ahorro') balance -= tx.amountCents;
  }
  return hasLinkedTx ? Math.max(0, balance) : Math.max(0, savings.currentBalanceCents);
}

/**
 * Construye la serie diaria de flujo de caja (real vs proyectado) para un mes determinado.
 */
export function buildDailyCashFlow(
  year: number,
  month: number,
  accounts: Account[],
  transactions: Transaction[],
  liquidityStartDate?: string | null
): {
  points: DailyCashFlowPoint[];
  openingBalanceCents: number;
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
  const activeAccounts = accounts.filter((a) => a.isActive);
  const effectiveStart = liquidityStartDate?.slice(0, 10) || null;

  // Saldo de apertura al día 1 del mes (incluye realizados previos + base inicial)
  let openingBalance = activeAccounts.reduce((sum, a) => sum + a.initialBalanceCents, 0);
  let openingProjected = openingBalance;

  for (const tx of transactions) {
    if (tx.status === 'cancelado' || tx.status === 'borrador') continue;
    const txDate = (tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date).slice(0, 10);
    if (effectiveStart && compareISO(txDate, effectiveStart) < 0) continue;
    if (compareISO(txDate, firstDay) < 0) {
      const delta = getLiquidityDeltaCents(tx);
      if (tx.status === 'realizado') openingBalance += delta;
      openingProjected += delta;
    }
  }

  // Agrupar transacciones del mes por día efectivo
  const byDay = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.status === 'cancelado' || tx.status === 'borrador') continue;
    const txDate = (tx.status === 'realizado' ? tx.realDate || tx.date : tx.expectedDate || tx.date).slice(0, 10);
    const prefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    if (!txDate.startsWith(prefix)) continue;
    const list = byDay.get(txDate) ?? [];
    list.push(tx);
    byDay.set(txDate, list);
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
    const dayTxs = byDay.get(iso) ?? [];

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
    });
  }

  return {
    points,
    openingBalanceCents: openingBalance,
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
