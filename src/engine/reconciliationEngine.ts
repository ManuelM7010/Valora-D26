import type {
  Account,
  Budget,
  Category,
  Commitment,
  CommitmentReconciliation,
  CreditCard,
  MonthlyCloseSummary,
  SavingsAccount,
  Transaction,
} from '../types/domain';
import { compareISO, cycleKeyFromYearMonth, getTodayISO, isSameMonth, toISODate } from '../utils/date';
import { computeSavingsBalanceCents, computeTotalLiquidityCents } from './cashFlowEngine';
import { computeTotalCardDebtCents } from './creditCardEngine';

/**
 * Concilia los compromisos (cuotas, préstamos, suscripciones, servicios) de un mes
 * contra las transacciones registradas vía commitment_id.
 */
export function reconcileCommitmentsForMonth(
  year: number,
  month: number,
  commitments: Commitment[],
  transactions: Transaction[]
): CommitmentReconciliation[] {
  const cycleKey = cycleKeyFromYearMonth(year, month);
  const today = getTodayISO();

  return commitments
    .filter((c) => c.status !== 'cancelado')
    .map((commitment) => {
      const override = commitment.monthlyOverrides?.[cycleKey];
      const expectedAmountCents = override?.amountCents ?? commitment.estimatedAmountCents;
      const dueDate =
        override?.dueDate ||
        (commitment.billingDay
          ? toISODate(year, month, commitment.billingDay)
          : commitment.nextDueDate || toISODate(year, month, 1));

      if (override?.skipped) {
        return {
          commitment,
          expectedAmountCents: 0,
          paidAmountCents: 0,
          differenceCents: 0,
          dueDate,
          status: 'omitido' as const,
          matchedTransactions: [],
        };
      }

      const matched = transactions.filter((tx) => {
        if (tx.commitmentId !== commitment.id) return false;
        if (tx.status === 'cancelado' || tx.status === 'borrador') return false;
        const txDate = tx.realDate || tx.date;
        return isSameMonth(txDate, year, month) || tx.creditCardCycleKey === cycleKey;
      });

      const paidAmountCents = matched
        .filter((tx) => tx.status === 'realizado')
        .reduce((sum, tx) => sum + tx.amountCents, 0);

      let status: CommitmentReconciliation['status'] = 'pendiente';
      if (paidAmountCents >= expectedAmountCents && expectedAmountCents > 0) {
        status = 'conciliado';
      } else if (paidAmountCents > 0) {
        status = 'parcial';
      } else if (compareISO(dueDate, today) < 0) {
        status = 'vencido';
      }

      return {
        commitment,
        expectedAmountCents,
        paidAmountCents,
        differenceCents: paidAmountCents - expectedAmountCents,
        dueDate,
        status,
        matchedTransactions: matched,
      };
    })
    .sort((a, b) => compareISO(a.dueDate, b.dueDate));
}

export interface BudgetExecutionRow {
  budget: Budget;
  category: Category | undefined;
  spentCents: number;
  remainingCents: number;
  utilizationPercent: number;
  isOverBudget: boolean;
  isWarning: boolean;
}

/**
 * Calcula la ejecución real de cada presupuesto mensual por categoría / subcategoría.
 */
export function computeBudgetExecution(
  year: number,
  month: number,
  budgets: Budget[],
  categories: Category[],
  transactions: Transaction[],
  alertThresholdPercent = 80
): {
  rows: BudgetExecutionRow[];
  totalBudgetedCents: number;
  totalSpentCents: number;
  totalRemainingCents: number;
} {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const monthBudgets = budgets.filter((b) => b.year === year && b.month === month);

  const monthRealTxs = transactions.filter((tx) => {
    if (tx.status !== 'realizado') return false;
    const txDate = tx.realDate || tx.date;
    return isSameMonth(txDate, year, month);
  });

  const rows: BudgetExecutionRow[] = monthBudgets.map((budget) => {
    const category = catMap.get(budget.categoryId);
    const matching = monthRealTxs.filter((tx) => {
      if (tx.categoryId !== budget.categoryId) return false;
      if (budget.subcategory && tx.subcategory !== budget.subcategory) return false;
      if (category?.type === 'ingreso') return tx.type === 'ingreso';
      return tx.type !== 'ingreso' && tx.type !== 'transferencia' && tx.type !== 'pago_tarjeta';
    });

    const spentCents = matching.reduce((sum, tx) => sum + tx.amountCents, 0);
    const remainingCents = budget.budgetedAmountCents - spentCents;
    const utilizationPercent =
      budget.budgetedAmountCents > 0
        ? Math.round((spentCents / budget.budgetedAmountCents) * 100)
        : 0;

    return {
      budget,
      category,
      spentCents,
      remainingCents,
      utilizationPercent,
      isOverBudget: spentCents > budget.budgetedAmountCents && budget.budgetedAmountCents > 0,
      isWarning:
        utilizationPercent >= alertThresholdPercent &&
        spentCents <= budget.budgetedAmountCents &&
        budget.budgetedAmountCents > 0,
    };
  });

  const totalBudgetedCents = rows.reduce((s, r) => s + r.budget.budgetedAmountCents, 0);
  const totalSpentCents = rows.reduce((s, r) => s + r.spentCents, 0);

  return {
    rows: rows.sort((a, b) => b.utilizationPercent - a.utilizationPercent),
    totalBudgetedCents,
    totalSpentCents,
    totalRemainingCents: totalBudgetedCents - totalSpentCents,
  };
}

/**
 * Construye el resumen financiero para el cierre mensual (tabla monthly_closes.summary).
 */
export function buildMonthlyCloseSummary(
  year: number,
  month: number,
  accounts: Account[],
  cards: CreditCard[],
  savings: SavingsAccount[],
  transactions: Transaction[],
  liquidityStartDate?: string | null
): MonthlyCloseSummary {
  const cycleKey = cycleKeyFromYearMonth(year, month);
  const monthEnd = toISODate(year, month, 31);

  const monthReal = transactions.filter((tx) => {
    if (tx.status !== 'realizado') return false;
    return isSameMonth(tx.realDate || tx.date, year, month);
  });

  const totalIncomeCents = monthReal
    .filter((tx) => tx.type === 'ingreso')
    .reduce((sum, tx) => sum + tx.amountCents, 0);

  const totalExpenseCents = monthReal
    .filter(
      (tx) =>
        tx.type === 'gasto' ||
        tx.type === 'cuota_tarjeta' ||
        tx.type === 'cuota_prestamo' ||
        tx.type === 'suscripcion' ||
        tx.type === 'servicio' ||
        tx.type === 'gasto_desde_ahorro'
    )
    .reduce((sum, tx) => sum + tx.amountCents, 0);

  const draftCount = transactions.filter((tx) => tx.status === 'borrador').length;
  const endingLiquidityCents = computeTotalLiquidityCents(accounts, transactions, monthEnd, liquidityStartDate);
  const totalCardDebtCents = computeTotalCardDebtCents(cards, cycleKey, transactions);
  const totalSavingsCents = savings
    .filter((s) => !s.isArchived)
    .reduce((sum, s) => sum + computeSavingsBalanceCents(s, transactions), 0);

  return {
    totalIncomeCents,
    totalExpenseCents,
    netCashflowCents: totalIncomeCents - totalExpenseCents,
    endingLiquidityCents,
    totalCardDebtCents,
    totalSavingsCents,
    draftCount,
  };
}
