/**
 * Contrato exacto de las 10 tablas PostgreSQL en Supabase (RLS por user_id = auth.uid()).
 * TODOS los montos monetarios se almacenan como BIGINT enteros en centavos (*_cents).
 */

export type DbAccountType = 'efectivo' | 'banco';
export type DbCategoryType = 'ingreso' | 'gasto';
export type DbCommitmentKind = 'installment' | 'loan' | 'subscription' | 'service';
export type DbCommitmentFrequency = 'mensual' | 'quincenal' | 'semanal' | 'bimestral' | 'trimestral' | 'anual' | 'unica';
export type DbCommitmentStatus = 'activo' | 'pausado' | 'pagado' | 'cancelado';
export type DbCommitmentPaymentStatus = 'pendiente' | 'realizado' | 'omitido';

export type DbTransactionType =
  | 'ingreso'
  | 'gasto'
  | 'transferencia'
  | 'pago_tarjeta'
  | 'cuota_tarjeta'
  | 'cuota_prestamo'
  | 'suscripcion'
  | 'servicio'
  | 'ajuste'
  | 'movimiento_planificado'
  | 'aporte_ahorro'
  | 'retiro_ahorro'
  | 'gasto_desde_ahorro';

export type DbTransactionStatus = 'borrador' | 'planificado' | 'realizado' | 'cancelado';
export type DbPaymentMethod = 'efectivo' | 'debito' | 'transferencia' | 'tarjeta_credito' | 'ahorro' | 'otro';
export type DbTheme = 'light' | 'dark' | 'system';

export interface DbAccountRow {
  id: string;
  user_id: string;
  name: string;
  type: DbAccountType;
  bank_name: string | null;
  initial_balance_cents: number | null;
  opening_balance_usd?: number | string | null;
  initial_date: string | null;
  opening_date?: string | null;
  color: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbCreditCardRow {
  id: string;
  user_id: string;
  name: string;
  bank: string | null;
  limit_cents: number;
  initial_used_balance_cents: number;
  cut_off_day: number;
  payment_due_day: number;
  usual_payment_day: number | null;
  network: string | null;
  last4_digits: string | null;
  color: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbSavingsAccountRow {
  id: string;
  user_id: string;
  name: string;
  category: string | null;
  target_amount_cents: number;
  initial_balance_cents: number;
  current_balance_cents: number;
  monthly_planned_contribution_cents: number;
  target_date: string | null;
  color: string | null;
  icon: string | null;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbCategoryRow {
  id: string;
  user_id: string;
  name: string;
  type: DbCategoryType;
  icon: string | null;
  color: string | null;
  subcategories: string[] | null;
  is_savings_category: boolean;
  savings_account_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbBudgetRow {
  id: string;
  user_id: string;
  year: number;
  month: number;
  category_id: string;
  subcategory: string | null;
  budgeted_amount_cents: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbItemBudgetRow {
  id: string;
  user_id: string;
  year: number;
  month: number;
  name: string;
  type: DbCategoryType;
  category_id: string | null;
  budgeted_amount_cents: number;
  projected_amount_cents: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCommitmentMonthlyOverride {
  amount_cents?: number;
  due_date?: string;
  skipped?: boolean;
  notes?: string;
}

export interface DbCommitmentRow {
  id: string;
  user_id: string;
  kind: DbCommitmentKind;
  title: string;
  provider: string | null;
  category_id: string | null;
  payment_method: DbPaymentMethod | string | null;
  account_id: string | null;
  credit_card_id: string | null;
  frequency: DbCommitmentFrequency | string;
  billing_day: number | null;
  estimated_amount_cents: number;
  total_amount_cents: number | null;
  remaining_balance_cents: number | null;
  total_installments: number | null;
  paid_installments: number;
  start_date: string;
  end_date: string | null;
  next_due_date: string | null;
  status: DbCommitmentStatus | string;
  is_indefinite: boolean;
  monthly_overrides: Record<string, DbCommitmentMonthlyOverride> | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbCommitmentPaymentRow {
  id: string;
  user_id: string;
  commitment_id: string;
  period_month: string; // YYYY-MM-01
  status: DbCommitmentPaymentStatus | string;
  paid_date: string | null;
  amount_cents: number | null;
  transaction_id: string | null;
  cycle_key: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbTransactionRow {
  id: string;
  user_id: string;
  date: string;
  expected_date: string | null;
  real_date: string | null;
  concept: string;
  notes: string | null;
  type: DbTransactionType;
  status: DbTransactionStatus;
  amount_cents: number;
  payment_method: DbPaymentMethod | string | null;
  account_id: string | null;
  credit_card_id: string | null;
  transfer_to_account_id: string | null;
  savings_account_id: string | null;
  commitment_id: string | null;
  category_id: string | null;
  subcategory: string | null;
  credit_card_cycle_key: string | null;
  origin: string | null;
  external_ref: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbMonthlyCloseSummary {
  total_income_cents: number;
  total_expense_cents: number;
  net_cashflow_cents: number;
  ending_liquidity_cents: number;
  total_card_debt_cents: number;
  total_savings_cents: number;
  draft_count: number;
}

export interface DbMonthlyCloseRow {
  id: string;
  user_id: string;
  year: number;
  month: number;
  is_closed: boolean;
  closed_at: string | null;
  summary: DbMonthlyCloseSummary | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbAppSettingsRow {
  id: string;
  user_id: string;
  currency: string;
  currency_symbol: string;
  date_format: string;
  first_day_of_week: number;
  budget_alert_threshold: number;
  theme: DbTheme;
  liquidity_start_date: string | null;
  created_at: string;
  updated_at: string;
}

export type TableName =
  | 'accounts'
  | 'credit_cards'
  | 'savings_accounts'
  | 'categories'
  | 'budgets'
  | 'item_budgets'
  | 'commitments'
  | 'commitment_payments'
  | 'transactions'
  | 'monthly_closes'
  | 'app_settings';
