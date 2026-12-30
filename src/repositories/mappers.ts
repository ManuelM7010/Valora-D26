import type {
  DbAccountRow,
  DbAppSettingsRow,
  DbBudgetRow,
  DbCategoryRow,
  DbCommitmentMonthlyOverride,
  DbCommitmentPaymentRow,
  DbCommitmentPaymentStatus,
  DbCommitmentRow,
  DbCreditCardRow,
  DbItemBudgetRow,
  DbMonthlyCloseRow,
  DbMonthlyCloseSummary,
  DbSavingsAccountRow,
  DbTransactionRow,
} from '../types/database';
import type {
  Account,
  AccountInput,
  AppSettings,
  AppSettingsInput,
  Budget,
  BudgetInput,
  Category,
  CategoryInput,
  Commitment,
  CommitmentInput,
  CommitmentMonthlyOverride,
  CommitmentPayment,
  CommitmentPaymentInput,
  CreditCard,
  CreditCardInput,
  ItemBudget,
  ItemBudgetInput,
  MonthlyClose,
  MonthlyCloseInput,
  MonthlyCloseSummary,
  SavingsAccount,
  SavingsAccountInput,
  Transaction,
  TransactionInput,
} from '../types/domain';
import { parseCurrencyToCents, toSafeInt } from '../utils/format';

export const DEFAULT_ACCOUNT_COLOR = '#0F766E';
export const DEFAULT_CARD_COLOR = '#1E293B';
export const DEFAULT_SAVINGS_COLOR = '#0284C7';
export const DEFAULT_CATEGORY_COLOR = '#475569';

/* ---------- Accounts ---------- */
export function mapAccountFromDb(row: DbAccountRow): Account {
  const initialBalanceCents =
    row.initial_balance_cents != null
      ? toSafeInt(row.initial_balance_cents)
      : row.opening_balance_usd != null
        ? parseCurrencyToCents(row.opening_balance_usd)
        : 0;

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    bankName: row.bank_name ?? null,
    initialBalanceCents,
    initialDate: row.initial_date ? row.initial_date.slice(0, 10) : null,
    openingDate: row.opening_date ? row.opening_date.slice(0, 10) : null,
    color: row.color || DEFAULT_ACCOUNT_COLOR,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAccountToDb(input: Partial<AccountInput>): Partial<DbAccountRow> {
  const out: Partial<DbAccountRow> = {};
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.type !== undefined) out.type = input.type;
  if (input.bankName !== undefined) out.bank_name = input.bankName?.trim() || null;
  if (input.initialBalanceCents !== undefined) out.initial_balance_cents = toSafeInt(input.initialBalanceCents);
  if (input.initialDate !== undefined) out.initial_date = input.initialDate || null;
  if (input.openingDate !== undefined && input.openingDate !== null) {
    out.opening_date = input.openingDate || null;
  }
  if (input.color !== undefined) out.color = input.color || DEFAULT_ACCOUNT_COLOR;
  if (input.isActive !== undefined) out.is_active = Boolean(input.isActive);
  return out;
}

/* ---------- Credit Cards ---------- */
export function mapCreditCardFromDb(row: DbCreditCardRow): CreditCard {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    bank: row.bank ?? null,
    limitCents: toSafeInt(row.limit_cents),
    initialUsedBalanceCents: toSafeInt(row.initial_used_balance_cents),
    cutOffDay: toSafeInt(row.cut_off_day, 15),
    paymentDueDay: toSafeInt(row.payment_due_day, 5),
    usualPaymentDay: row.usual_payment_day != null ? toSafeInt(row.usual_payment_day) : null,
    network: row.network ?? null,
    last4Digits: row.last4_digits ?? null,
    color: row.color || DEFAULT_CARD_COLOR,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCreditCardToDb(input: Partial<CreditCardInput>): Partial<DbCreditCardRow> {
  const out: Partial<DbCreditCardRow> = {};
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.bank !== undefined) out.bank = input.bank?.trim() || null;
  if (input.limitCents !== undefined) out.limit_cents = Math.max(0, toSafeInt(input.limitCents));
  if (input.initialUsedBalanceCents !== undefined) {
    out.initial_used_balance_cents = Math.max(0, toSafeInt(input.initialUsedBalanceCents));
  }
  if (input.cutOffDay !== undefined) out.cut_off_day = Math.min(31, Math.max(1, toSafeInt(input.cutOffDay, 15)));
  if (input.paymentDueDay !== undefined) {
    out.payment_due_day = Math.min(31, Math.max(1, toSafeInt(input.paymentDueDay, 5)));
  }
  if (input.usualPaymentDay !== undefined) {
    out.usual_payment_day =
      input.usualPaymentDay == null ? null : Math.min(31, Math.max(1, toSafeInt(input.usualPaymentDay)));
  }
  if (input.network !== undefined) out.network = input.network?.trim() || null;
  if (input.last4Digits !== undefined) out.last4_digits = input.last4Digits?.replace(/\D/g, '').slice(0, 4) || null;
  if (input.color !== undefined) out.color = input.color || DEFAULT_CARD_COLOR;
  if (input.isActive !== undefined) out.is_active = Boolean(input.isActive);
  return out;
}

/* ---------- Savings Accounts ---------- */
export function mapSavingsFromDb(row: DbSavingsAccountRow): SavingsAccount {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category ?? null,
    targetAmountCents: toSafeInt(row.target_amount_cents),
    initialBalanceCents: toSafeInt(row.initial_balance_cents),
    currentBalanceCents: toSafeInt(row.current_balance_cents),
    monthlyPlannedContributionCents: toSafeInt(row.monthly_planned_contribution_cents),
    targetDate: row.target_date ?? null,
    color: row.color || DEFAULT_SAVINGS_COLOR,
    icon: row.icon || 'piggy-bank',
    notes: row.notes ?? null,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSavingsToDb(input: Partial<SavingsAccountInput>): Partial<DbSavingsAccountRow> {
  const out: Partial<DbSavingsAccountRow> = {};
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.category !== undefined) out.category = input.category?.trim() || null;
  if (input.targetAmountCents !== undefined) out.target_amount_cents = Math.max(0, toSafeInt(input.targetAmountCents));
  if (input.initialBalanceCents !== undefined) {
    out.initial_balance_cents = Math.max(0, toSafeInt(input.initialBalanceCents));
  }
  if (input.currentBalanceCents !== undefined) {
    out.current_balance_cents = Math.max(0, toSafeInt(input.currentBalanceCents));
  }
  if (input.monthlyPlannedContributionCents !== undefined) {
    out.monthly_planned_contribution_cents = Math.max(0, toSafeInt(input.monthlyPlannedContributionCents));
  }
  if (input.targetDate !== undefined) out.target_date = input.targetDate || null;
  if (input.color !== undefined) out.color = input.color || DEFAULT_SAVINGS_COLOR;
  if (input.icon !== undefined) out.icon = input.icon || 'piggy-bank';
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  if (input.isArchived !== undefined) out.is_archived = Boolean(input.isArchived);
  return out;
}

/* ---------- Categories ---------- */
export function mapCategoryFromDb(row: DbCategoryRow): Category {
  const subs = Array.isArray(row.subcategories)
    ? row.subcategories.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    icon: row.icon || 'tag',
    color: row.color || DEFAULT_CATEGORY_COLOR,
    subcategories: subs,
    isSavingsCategory: Boolean(row.is_savings_category),
    savingsAccountId: row.savings_account_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCategoryToDb(input: Partial<CategoryInput>): Partial<DbCategoryRow> {
  const out: Partial<DbCategoryRow> = {};
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.type !== undefined) out.type = input.type;
  if (input.icon !== undefined) out.icon = input.icon || 'tag';
  if (input.color !== undefined) out.color = input.color || DEFAULT_CATEGORY_COLOR;
  if (input.subcategories !== undefined) {
    out.subcategories = input.subcategories.map((s) => s.trim()).filter(Boolean);
  }
  if (input.isSavingsCategory !== undefined) out.is_savings_category = Boolean(input.isSavingsCategory);
  if (input.savingsAccountId !== undefined) out.savings_account_id = input.savingsAccountId || null;
  return out;
}

/* ---------- Budgets ---------- */
export function mapBudgetFromDb(row: DbBudgetRow): Budget {
  return {
    id: row.id,
    userId: row.user_id,
    year: toSafeInt(row.year),
    month: toSafeInt(row.month),
    categoryId: row.category_id,
    subcategory: row.subcategory ?? null,
    budgetedAmountCents: toSafeInt(row.budgeted_amount_cents),
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBudgetToDb(input: Partial<BudgetInput>): Partial<DbBudgetRow> {
  const out: Partial<DbBudgetRow> = {};
  if (input.year !== undefined) out.year = toSafeInt(input.year);
  if (input.month !== undefined) out.month = Math.min(12, Math.max(1, toSafeInt(input.month)));
  if (input.categoryId !== undefined) out.category_id = input.categoryId;
  if (input.subcategory !== undefined) out.subcategory = input.subcategory?.trim() || null;
  if (input.budgetedAmountCents !== undefined) {
    out.budgeted_amount_cents = Math.max(0, toSafeInt(input.budgetedAmountCents));
  }
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  return out;
}

/* ---------- Item Budgets ---------- */
export function mapItemBudgetFromDb(row: DbItemBudgetRow): ItemBudget {
  return {
    id: row.id,
    userId: row.user_id,
    year: toSafeInt(row.year),
    month: toSafeInt(row.month),
    name: row.name,
    type: row.type,
    categoryId: row.category_id ?? null,
    budgetedAmountCents: toSafeInt(row.budgeted_amount_cents),
    projectedAmountCents: toSafeInt(row.projected_amount_cents),
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapItemBudgetToDb(input: Partial<ItemBudgetInput>): Partial<DbItemBudgetRow> {
  const out: Partial<DbItemBudgetRow> = {};
  if (input.year !== undefined) out.year = toSafeInt(input.year);
  if (input.month !== undefined) out.month = Math.min(12, Math.max(1, toSafeInt(input.month)));
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.type !== undefined) out.type = input.type;
  if (input.categoryId !== undefined) out.category_id = input.categoryId || null;
  if (input.budgetedAmountCents !== undefined) {
    out.budgeted_amount_cents = Math.max(0, toSafeInt(input.budgetedAmountCents));
  }
  if (input.projectedAmountCents !== undefined) {
    out.projected_amount_cents = Math.max(0, toSafeInt(input.projectedAmountCents));
  }
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  return out;
}

/* ---------- Commitments ---------- */
function mapOverridesFromDb(
  raw: Record<string, DbCommitmentMonthlyOverride> | null
): Record<string, CommitmentMonthlyOverride> {
  const out: Record<string, CommitmentMonthlyOverride> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, val] of Object.entries(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (val && typeof val === 'object') {
      out[key] = {
        amountCents: val.amount_cents != null ? toSafeInt(val.amount_cents) : undefined,
        dueDate: val.due_date,
        skipped: val.skipped,
        notes: val.notes,
      };
    }
  }
  return out;
}

function mapOverridesToDb(
  raw: Record<string, CommitmentMonthlyOverride>
): Record<string, DbCommitmentMonthlyOverride> {
  const out: Record<string, DbCommitmentMonthlyOverride> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!val) continue;
    out[key] = {
      ...(val.amountCents != null ? { amount_cents: toSafeInt(val.amountCents) } : {}),
      ...(val.dueDate ? { due_date: val.dueDate } : {}),
      ...(val.skipped !== undefined ? { skipped: val.skipped } : {}),
      ...(val.notes ? { notes: val.notes } : {}),
    };
  }
  return out;
}

export function mapCommitmentFromDb(row: DbCommitmentRow): Commitment {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    title: row.title,
    provider: row.provider ?? null,
    categoryId: row.category_id ?? null,
    paymentMethod: row.payment_method ?? null,
    accountId: row.account_id ?? null,
    creditCardId: row.credit_card_id ?? null,
    frequency: row.frequency || 'mensual',
    billingDay: row.billing_day != null ? toSafeInt(row.billing_day) : null,
    estimatedAmountCents: toSafeInt(row.estimated_amount_cents),
    totalAmountCents: row.total_amount_cents != null ? toSafeInt(row.total_amount_cents) : null,
    remainingBalanceCents: row.remaining_balance_cents != null ? toSafeInt(row.remaining_balance_cents) : null,
    totalInstallments: row.total_installments != null ? toSafeInt(row.total_installments) : null,
    paidInstallments: toSafeInt(row.paid_installments),
    startDate: row.start_date,
    endDate: row.end_date ?? null,
    nextDueDate: row.next_due_date ?? null,
    status: row.status || 'activo',
    isIndefinite: Boolean(row.is_indefinite),
    monthlyOverrides: mapOverridesFromDb(row.monthly_overrides),
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCommitmentToDb(input: Partial<CommitmentInput>): Partial<DbCommitmentRow> {
  const out: Partial<DbCommitmentRow> = {};
  if (input.kind !== undefined) out.kind = input.kind;
  if (input.title !== undefined) out.title = input.title.trim();
  if (input.provider !== undefined) out.provider = input.provider?.trim() || null;
  if (input.categoryId !== undefined) out.category_id = input.categoryId || null;
  if (input.paymentMethod !== undefined) out.payment_method = input.paymentMethod || null;
  if (input.accountId !== undefined) out.account_id = input.accountId || null;
  if (input.creditCardId !== undefined) out.credit_card_id = input.creditCardId || null;
  if (input.frequency !== undefined) out.frequency = input.frequency;
  if (input.billingDay !== undefined) {
    out.billing_day = input.billingDay == null ? null : Math.min(31, Math.max(1, toSafeInt(input.billingDay)));
  }
  if (input.estimatedAmountCents !== undefined) {
    out.estimated_amount_cents = Math.max(0, toSafeInt(input.estimatedAmountCents));
  }
  if (input.totalAmountCents !== undefined) {
    out.total_amount_cents = input.totalAmountCents == null ? null : Math.max(0, toSafeInt(input.totalAmountCents));
  }
  if (input.remainingBalanceCents !== undefined) {
    out.remaining_balance_cents =
      input.remainingBalanceCents == null ? null : Math.max(0, toSafeInt(input.remainingBalanceCents));
  }
  if (input.totalInstallments !== undefined) {
    out.total_installments = input.totalInstallments == null ? null : Math.max(1, toSafeInt(input.totalInstallments));
  }
  if (input.paidInstallments !== undefined) {
    out.paid_installments = Math.max(0, toSafeInt(input.paidInstallments));
  }
  if (input.startDate !== undefined) out.start_date = input.startDate;
  if (input.endDate !== undefined) out.end_date = input.endDate || null;
  if (input.nextDueDate !== undefined) out.next_due_date = input.nextDueDate || null;
  if (input.status !== undefined) out.status = input.status;
  if (input.isIndefinite !== undefined) out.is_indefinite = Boolean(input.isIndefinite);
  if (input.monthlyOverrides !== undefined) out.monthly_overrides = mapOverridesToDb(input.monthlyOverrides);
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  return out;
}

/* ---------- Commitment Payments ---------- */
function normalizePaymentStatus(raw: string | null | undefined): DbCommitmentPaymentStatus {
  if (raw === 'realizado' || raw === 'omitido' || raw === 'pendiente') return raw;
  return 'pendiente';
}

export function mapCommitmentPaymentFromDb(row: DbCommitmentPaymentRow): CommitmentPayment {
  const periodMonthRaw = (row.period_month || '').slice(0, 10);
  const periodMonth = /^\d{4}-\d{2}$/.test(periodMonthRaw.slice(0, 7))
    ? `${periodMonthRaw.slice(0, 7)}-01`
    : periodMonthRaw;
  return {
    id: row.id,
    userId: row.user_id,
    commitmentId: row.commitment_id,
    periodMonth,
    status: normalizePaymentStatus(row.status),
    paidDate: row.paid_date ? row.paid_date.slice(0, 10) : null,
    amountCents: row.amount_cents != null ? toSafeInt(row.amount_cents) : null,
    transactionId: row.transaction_id ?? null,
    cycleKey: row.cycle_key ?? null,
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCommitmentPaymentToDb(
  input: Partial<CommitmentPaymentInput>
): Partial<DbCommitmentPaymentRow> {
  const out: Partial<DbCommitmentPaymentRow> = {};
  if (input.commitmentId !== undefined) out.commitment_id = input.commitmentId;
  if (input.periodMonth !== undefined) {
    const clean = input.periodMonth.slice(0, 7);
    out.period_month = /^\d{4}-\d{2}$/.test(clean) ? `${clean}-01` : input.periodMonth.slice(0, 10);
  }
  if (input.status !== undefined) out.status = normalizePaymentStatus(input.status);
  if (input.paidDate !== undefined) out.paid_date = input.paidDate ? input.paidDate.slice(0, 10) : null;
  if (input.amountCents !== undefined) {
    out.amount_cents = input.amountCents == null ? null : Math.max(0, toSafeInt(input.amountCents));
  }
  if (input.transactionId !== undefined) out.transaction_id = input.transactionId || null;
  if (input.cycleKey !== undefined) out.cycle_key = input.cycleKey || null;
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  return out;
}

/* ---------- Transactions ---------- */
export function mapTransactionFromDb(row: DbTransactionRow): Transaction {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    expectedDate: row.expected_date ?? null,
    realDate: row.real_date ?? null,
    concept: row.concept,
    notes: row.notes ?? null,
    type: row.type,
    status: row.status,
    amountCents: toSafeInt(row.amount_cents),
    paymentMethod: row.payment_method ?? null,
    accountId: row.account_id ?? null,
    creditCardId: row.credit_card_id ?? null,
    transferToAccountId: row.transfer_to_account_id ?? null,
    savingsAccountId: row.savings_account_id ?? null,
    commitmentId: row.commitment_id ?? null,
    categoryId: row.category_id ?? null,
    subcategory: row.subcategory ?? null,
    creditCardCycleKey: row.credit_card_cycle_key ?? null,
    origin: row.origin ?? null,
    externalRef: row.external_ref ?? null,
    reviewedAt: row.reviewed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapTransactionToDb(input: Partial<TransactionInput>): Partial<DbTransactionRow> {
  const out: Partial<DbTransactionRow> = {};
  if (input.date !== undefined) out.date = input.date;
  if (input.expectedDate !== undefined) out.expected_date = input.expectedDate || null;
  if (input.realDate !== undefined) out.real_date = input.realDate || null;
  if (input.concept !== undefined) out.concept = input.concept.trim();
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  if (input.type !== undefined) out.type = input.type;
  if (input.status !== undefined) out.status = input.status;
  if (input.amountCents !== undefined) out.amount_cents = Math.abs(toSafeInt(input.amountCents));
  if (input.paymentMethod !== undefined) out.payment_method = input.paymentMethod || null;
  if (input.accountId !== undefined) out.account_id = input.accountId || null;
  if (input.creditCardId !== undefined) out.credit_card_id = input.creditCardId || null;
  if (input.transferToAccountId !== undefined) out.transfer_to_account_id = input.transferToAccountId || null;
  if (input.savingsAccountId !== undefined) out.savings_account_id = input.savingsAccountId || null;
  if (input.commitmentId !== undefined) out.commitment_id = input.commitmentId || null;
  if (input.categoryId !== undefined) out.category_id = input.categoryId || null;
  if (input.subcategory !== undefined) out.subcategory = input.subcategory?.trim() || null;
  if (input.creditCardCycleKey !== undefined) out.credit_card_cycle_key = input.creditCardCycleKey || null;
  if (input.origin !== undefined) out.origin = input.origin?.trim() || null;
  if (input.externalRef !== undefined) out.external_ref = input.externalRef?.trim() || null;
  if (input.reviewedAt !== undefined) out.reviewed_at = input.reviewedAt || null;
  return out;
}

/* ---------- Monthly Closes ---------- */
function mapCloseSummaryFromDb(raw: DbMonthlyCloseSummary | null): MonthlyCloseSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    totalIncomeCents: toSafeInt(raw.total_income_cents),
    totalExpenseCents: toSafeInt(raw.total_expense_cents),
    netCashflowCents: toSafeInt(raw.net_cashflow_cents),
    endingLiquidityCents: toSafeInt(raw.ending_liquidity_cents),
    totalCardDebtCents: toSafeInt(raw.total_card_debt_cents),
    totalSavingsCents: toSafeInt(raw.total_savings_cents),
    draftCount: toSafeInt(raw.draft_count),
  };
}

function mapCloseSummaryToDb(summary: MonthlyCloseSummary | null): DbMonthlyCloseSummary | null {
  if (!summary) return null;
  return {
    total_income_cents: toSafeInt(summary.totalIncomeCents),
    total_expense_cents: toSafeInt(summary.totalExpenseCents),
    net_cashflow_cents: toSafeInt(summary.netCashflowCents),
    ending_liquidity_cents: toSafeInt(summary.endingLiquidityCents),
    total_card_debt_cents: toSafeInt(summary.totalCardDebtCents),
    total_savings_cents: toSafeInt(summary.totalSavingsCents),
    draft_count: toSafeInt(summary.draftCount),
  };
}

export function mapMonthlyCloseFromDb(row: DbMonthlyCloseRow): MonthlyClose {
  return {
    id: row.id,
    userId: row.user_id,
    year: toSafeInt(row.year),
    month: toSafeInt(row.month),
    isClosed: Boolean(row.is_closed),
    closedAt: row.closed_at ?? null,
    summary: mapCloseSummaryFromDb(row.summary),
    notes: row.notes ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMonthlyCloseToDb(input: Partial<MonthlyCloseInput>): Partial<DbMonthlyCloseRow> {
  const out: Partial<DbMonthlyCloseRow> = {};
  if (input.year !== undefined) out.year = toSafeInt(input.year);
  if (input.month !== undefined) out.month = Math.min(12, Math.max(1, toSafeInt(input.month)));
  if (input.isClosed !== undefined) out.is_closed = Boolean(input.isClosed);
  if (input.closedAt !== undefined) out.closed_at = input.closedAt || null;
  if (input.summary !== undefined) out.summary = mapCloseSummaryToDb(input.summary);
  if (input.notes !== undefined) out.notes = input.notes?.trim() || null;
  return out;
}

/* ---------- App Settings ---------- */
export function mapSettingsFromDb(row: DbAppSettingsRow): AppSettings {
  return {
    id: row.id,
    userId: row.user_id,
    currency: row.currency || 'USD',
    currencySymbol: row.currency_symbol || '$',
    dateFormat: row.date_format || 'DD/MM/YYYY',
    firstDayOfWeek: toSafeInt(row.first_day_of_week, 1),
    budgetAlertThreshold: toSafeInt(row.budget_alert_threshold, 80),
    theme: row.theme || 'dark',
    liquidityStartDate: row.liquidity_start_date ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSettingsToDb(input: Partial<AppSettingsInput>): Partial<DbAppSettingsRow> {
  const out: Partial<DbAppSettingsRow> = {};
  if (input.currency !== undefined) out.currency = input.currency.trim() || 'USD';
  if (input.currencySymbol !== undefined) out.currency_symbol = input.currencySymbol.trim() || '$';
  if (input.dateFormat !== undefined) out.date_format = input.dateFormat.trim() || 'DD/MM/YYYY';
  if (input.firstDayOfWeek !== undefined) out.first_day_of_week = Math.min(7, Math.max(0, toSafeInt(input.firstDayOfWeek, 1)));
  if (input.budgetAlertThreshold !== undefined) {
    out.budget_alert_threshold = Math.min(100, Math.max(10, toSafeInt(input.budgetAlertThreshold, 80)));
  }
  if (input.theme !== undefined) out.theme = input.theme;
  if (input.liquidityStartDate !== undefined) out.liquidity_start_date = input.liquidityStartDate || null;
  return out;
}
