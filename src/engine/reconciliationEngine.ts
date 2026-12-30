import type {
  Account,
  Budget,
  Category,
  Commitment,
  CommitmentPayment,
  CommitmentPaymentStatus,
  CommitmentReconciliation,
  CreditCard,
  MonthlyCloseSummary,
  SavingsAccount,
  Transaction,
} from '../types/domain';
import { compareISO, cycleKeyFromYearMonth, getTodayISO, isSameMonth, parseISODate, toISODate } from '../utils/date';
import { computeSavingsBalanceCents, computeTotalLiquidityCents } from './cashFlowEngine';
import {
  findCommitmentPaymentForPeriod,
  getCommitmentRoutingLabel,
  getMatchedCommitmentTransactions,
  getScheduledInstallmentNumber,
  isCommitmentActiveInMonth,
  isCreditCardCommitment,
  periodMonthFromYearMonth,
  resolveCardCycleKeyForDate,
  resolveCommitmentDueDate,
  resolveCommitmentExpectedAmountCents,
} from './commitmentProjection';
import { computeTotalCardDebtCents } from './creditCardEngine';

/**
 * Concilia y proyecta los compromisos (cuotas, préstamos, suscripciones, servicios) de un mes
 * usando start_date, end_date, plazos, is_indefinite, monthly_overrides, commitment_payments
 * y transacciones registradas vía commitment_id.
 */
export function reconcileCommitmentsForMonth(
  year: number,
  month: number,
  commitments: Commitment[],
  transactions: Transaction[],
  commitmentPayments: CommitmentPayment[] = [],
  cards: CreditCard[] = []
): CommitmentReconciliation[] {
  const monthKey = cycleKeyFromYearMonth(year, month);
  const periodMonth = periodMonthFromYearMonth(year, month);
  const today = getTodayISO();
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const results: CommitmentReconciliation[] = [];

  for (const commitment of commitments) {
    const override = commitment.monthlyOverrides?.[monthKey];
    const paymentRecord = findCommitmentPaymentForPeriod(commitment.id, periodMonth, commitmentPayments);
    const dueDate = resolveCommitmentDueDate(commitment, year, month);
    const dueDay = parseISODate(dueDate).day;
    const isCard = isCreditCardCommitment(commitment);
    const card = commitment.creditCardId ? cardMap.get(commitment.creditCardId) : undefined;
    const cardCycleKey = isCard
      ? paymentRecord?.cycleKey || (card ? resolveCardCycleKeyForDate(card, dueDate) : monthKey)
      : null;

    const matched = getMatchedCommitmentTransactions(
      commitment.id,
      year,
      month,
      transactions,
      cardCycleKey
    );

    const activeInMonth = isCommitmentActiveInMonth(
      commitment,
      year,
      month,
      paymentRecord,
      matched
    );
    if (!activeInMonth) continue;

    const routingLabel = getCommitmentRoutingLabel(commitment, dueDay);
    const isCompleted =
      !commitment.isIndefinite &&
      commitment.totalInstallments != null &&
      commitment.totalInstallments > 0 &&
      commitment.paidInstallments >= commitment.totalInstallments;

    const scheduledInst = getScheduledInstallmentNumber(commitment, year, month);
    let installmentLabel: string | null = null;
    if (commitment.isIndefinite) {
      installmentLabel = 'Indefinido';
    } else if (commitment.totalInstallments != null && commitment.totalInstallments > 0) {
      const displayNum =
        paymentRecord?.status === 'realizado'
          ? Math.min(commitment.paidInstallments, commitment.totalInstallments)
          : scheduledInst != null
            ? Math.min(scheduledInst, commitment.totalInstallments)
            : commitment.paidInstallments;
      installmentLabel = isCompleted
        ? `Completado (${commitment.totalInstallments}/${commitment.totalInstallments})`
        : `Cuota ${displayNum}/${commitment.totalInstallments}`;
    }

    const expectedAmountCents = resolveCommitmentExpectedAmountCents(
      commitment,
      year,
      month,
      paymentRecord
    );

    const txPaidCents = matched
      .filter((tx) => tx.status === 'realizado')
      .reduce((sum, tx) => sum + tx.amountCents, 0);

    const isExplicitlyOmitted = Boolean(override?.skipped) || paymentRecord?.status === 'omitido';
    if (isExplicitlyOmitted) {
      results.push({
        commitment,
        periodMonth,
        expectedAmountCents: 0,
        paidAmountCents: 0,
        differenceCents: 0,
        dueDate,
        status: 'omitido',
        paymentStatus: 'omitido',
        paymentRecord,
        isCreditCard: isCard,
        cardCycleKey,
        routingLabel,
        installmentLabel,
        isCompleted,
        isActiveInMonth: activeInMonth,
        matchedTransactions: matched,
      });
      continue;
    }

    const paidAmountCents =
      paymentRecord?.status === 'realizado'
        ? Math.max(txPaidCents, paymentRecord.amountCents ?? expectedAmountCents)
        : txPaidCents;

    let status: CommitmentReconciliation['status'] = 'pendiente';
    let paymentStatus: CommitmentPaymentStatus = paymentRecord?.status ?? 'pendiente';

    if (
      paymentRecord?.status === 'realizado' ||
      (paidAmountCents >= expectedAmountCents && expectedAmountCents > 0)
    ) {
      status = 'conciliado';
      paymentStatus = 'realizado';
    } else if (paidAmountCents > 0) {
      status = 'parcial';
    } else if (compareISO(dueDate, today) < 0) {
      status = 'vencido';
    }

    results.push({
      commitment,
      periodMonth,
      expectedAmountCents,
      paidAmountCents,
      differenceCents: paidAmountCents - expectedAmountCents,
      dueDate,
      status,
      paymentStatus,
      paymentRecord,
      isCreditCard: isCard,
      cardCycleKey,
      routingLabel,
      installmentLabel,
      isCompleted,
      isActiveInMonth: activeInMonth,
      matchedTransactions: matched,
    });
  }

  return results.sort((a, b) => compareISO(a.dueDate, b.dueDate));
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
  const totalCardDebtCents = computeTotalCardDebtCents(cards, cycleKey, transactions, [], [], {
    accounts,
    liquidityStartDate,
  });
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
