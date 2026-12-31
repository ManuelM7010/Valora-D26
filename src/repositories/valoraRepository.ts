import { requireSupabaseClient } from '../services/supabase';
import type {
  DbAccountRow,
  DbAppSettingsRow,
  DbBudgetRow,
  DbCategoryRow,
  DbCommitmentPaymentRow,
  DbCommitmentRow,
  DbCreditCardRow,
  DbItemBudgetRow,
  DbMonthlyCloseRow,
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
  CommitmentPayment,
  CommitmentPaymentStatus,
  CreditCard,
  CreditCardInput,
  ItemBudget,
  ItemBudgetInput,
  MonthlyClose,
  MonthlyCloseInput,
  SavingsAccount,
  SavingsAccountInput,
  Transaction,
  TransactionInput,
  ValoraDataset,
} from '../types/domain';
import { getTodayISO } from '../utils/date';
import { normalizeSupabaseError } from './errors';
import {
  mapAccountFromDb,
  mapAccountToDb,
  mapBudgetFromDb,
  mapBudgetToDb,
  mapCategoryFromDb,
  mapCategoryToDb,
  mapCommitmentFromDb,
  mapCommitmentPaymentFromDb,
  mapCommitmentPaymentToDb,
  mapCommitmentToDb,
  mapCreditCardFromDb,
  mapCreditCardToDb,
  mapItemBudgetFromDb,
  mapItemBudgetToDb,
  mapMonthlyCloseFromDb,
  mapMonthlyCloseToDb,
  mapSavingsFromDb,
  mapSavingsToDb,
  mapSettingsFromDb,
  mapSettingsToDb,
  mapTransactionFromDb,
  mapTransactionToDb,
} from './mappers';

export interface TableLoadWarning {
  table: string;
  code: string;
  message: string;
  details?: string;
}

export interface FetchAllResult {
  dataset: ValoraDataset;
  warnings: TableLoadWarning[];
}

/**
 * Carga inicial paralela de las 10 tablas de Supabase respetando RLS por user_id.
 * Ordena en cliente para evitar errores 42703 si alguna columna de ordenamiento difiere,
 * e informa exactamente qué tabla falló (código, mensaje y detalle).
 */
export async function fetchAllUserData(userId: string): Promise<FetchAllResult> {
  const client = requireSupabaseClient();
  const warnings: TableLoadWarning[] = [];

  async function safeSelect<T>(table: string): Promise<T[]> {
    try {
      const { data, error } = await client.from(table).select('*').eq('user_id', userId);
      if (error) {
        const normalized = normalizeSupabaseError(error, `leer ${table}`, table);
        warnings.push({
          table,
          code: normalized.code,
          message: normalized.message,
          details: normalized.details,
        });
        return [];
      }
      return (data ?? []) as T[];
    } catch (err) {
      const normalized = normalizeSupabaseError(err, `leer ${table}`, table);
      warnings.push({
        table,
        code: normalized.code,
        message: normalized.message,
        details: normalized.details,
      });
      return [];
    }
  }

  const [
    rawAccounts,
    rawCards,
    rawSavings,
    rawCategories,
    rawBudgets,
    rawItemBudgets,
    rawCommitments,
    rawCommitmentPayments,
    rawTransactions,
    rawCloses,
    rawSettings,
  ] = await Promise.all([
    safeSelect<DbAccountRow>('accounts'),
    safeSelect<DbCreditCardRow>('credit_cards'),
    safeSelect<DbSavingsAccountRow>('savings_accounts'),
    safeSelect<DbCategoryRow>('categories'),
    safeSelect<DbBudgetRow>('budgets'),
    safeSelect<DbItemBudgetRow>('item_budgets'),
    safeSelect<DbCommitmentRow>('commitments'),
    safeSelect<DbCommitmentPaymentRow>('commitment_payments'),
    safeSelect<DbTransactionRow>('transactions'),
    safeSelect<DbMonthlyCloseRow>('monthly_closes'),
    safeSelect<DbAppSettingsRow>('app_settings'),
  ]);

  const totalTables = 11;
  // Si todas las tablas fallaron, propagar un error consolidado detallado
  if (warnings.length === totalTables) {
    const first = warnings[0];
    throw normalizeSupabaseError(
      { code: first.code, message: first.message, details: first.details },
      'cargar tus datos financieros',
      first.table
    );
  }

  const accounts = rawAccounts.map(mapAccountFromDb).sort((a, b) => a.name.localeCompare(b.name));
  const creditCards = rawCards.map(mapCreditCardFromDb).sort((a, b) => a.name.localeCompare(b.name));
  const savingsAccounts = rawSavings.map(mapSavingsFromDb).sort((a, b) => a.name.localeCompare(b.name));
  const categories = rawCategories
    .map(mapCategoryFromDb)
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  const budgets = rawBudgets
    .map(mapBudgetFromDb)
    .sort((a, b) => b.year - a.year || b.month - a.month);
  const itemBudgets = rawItemBudgets
    .map(mapItemBudgetFromDb)
    .sort((a, b) => b.year - a.year || b.month - a.month);
  const commitments = rawCommitments.map(mapCommitmentFromDb).sort((a, b) => a.title.localeCompare(b.title));
  const commitmentPayments = rawCommitmentPayments
    .map(mapCommitmentPaymentFromDb)
    .sort((a, b) =>
      b.periodMonth > a.periodMonth
        ? 1
        : b.periodMonth < a.periodMonth
          ? -1
          : b.createdAt > a.createdAt
            ? 1
            : -1
    );
  const transactions = rawTransactions
    .map(mapTransactionFromDb)
    .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt > a.createdAt ? 1 : -1));
  const monthlyCloses = rawCloses
    .map(mapMonthlyCloseFromDb)
    .sort((a, b) => b.year - a.year || b.month - a.month);
  const settings = rawSettings.length > 0 ? mapSettingsFromDb(rawSettings[0]) : null;

  return {
    dataset: {
      accounts,
      creditCards,
      savingsAccounts,
      categories,
      budgets,
      itemBudgets,
      commitments,
      commitmentPayments,
      transactions,
      monthlyCloses,
      settings,
    },
    warnings,
  };
}

/* ---------------- Accounts ---------------- */
export const accountsRepo = {
  async create(userId: string, input: AccountInput): Promise<Account> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('accounts')
        .insert({ ...mapAccountToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapAccountFromDb(data as DbAccountRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear la cuenta');
    }
  },
  async update(userId: string, id: string, patch: Partial<AccountInput>): Promise<Account> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('accounts')
        .update(mapAccountToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapAccountFromDb(data as DbAccountRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar la cuenta');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('accounts').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar la cuenta');
    }
  },
};

/* ---------------- Credit Cards ---------------- */
export const creditCardsRepo = {
  async create(userId: string, input: CreditCardInput): Promise<CreditCard> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('credit_cards')
        .insert({ ...mapCreditCardToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapCreditCardFromDb(data as DbCreditCardRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear la tarjeta');
    }
  },
  async update(userId: string, id: string, patch: Partial<CreditCardInput>): Promise<CreditCard> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('credit_cards')
        .update(mapCreditCardToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapCreditCardFromDb(data as DbCreditCardRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar la tarjeta');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('credit_cards').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar la tarjeta');
    }
  },
};

/* ---------------- Savings Accounts ---------------- */
export const savingsRepo = {
  async create(userId: string, input: SavingsAccountInput): Promise<SavingsAccount> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('savings_accounts')
        .insert({ ...mapSavingsToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapSavingsFromDb(data as DbSavingsAccountRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear la meta de ahorro');
    }
  },
  async update(userId: string, id: string, patch: Partial<SavingsAccountInput>): Promise<SavingsAccount> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('savings_accounts')
        .update(mapSavingsToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapSavingsFromDb(data as DbSavingsAccountRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar la meta de ahorro');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('savings_accounts').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar la meta de ahorro');
    }
  },
};

/* ---------------- Categories ---------------- */
export const categoriesRepo = {
  async create(userId: string, input: CategoryInput): Promise<Category> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('categories')
        .insert({ ...mapCategoryToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapCategoryFromDb(data as DbCategoryRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear la categoría');
    }
  },
  async update(userId: string, id: string, patch: Partial<CategoryInput>): Promise<Category> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('categories')
        .update(mapCategoryToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapCategoryFromDb(data as DbCategoryRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar la categoría');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('categories').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar la categoría');
    }
  },
};

/* ---------------- Budgets ---------------- */
export const budgetsRepo = {
  async create(userId: string, input: BudgetInput): Promise<Budget> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('budgets')
        .insert({ ...mapBudgetToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapBudgetFromDb(data as DbBudgetRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'guardar el presupuesto');
    }
  },
  async update(userId: string, id: string, patch: Partial<BudgetInput>): Promise<Budget> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('budgets')
        .update(mapBudgetToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapBudgetFromDb(data as DbBudgetRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar el presupuesto');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('budgets').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar el presupuesto');
    }
  },
};

/* ---------------- Item Budgets ---------------- */
export const itemBudgetsRepo = {
  async create(userId: string, input: ItemBudgetInput): Promise<ItemBudget> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('item_budgets')
        .insert({ ...mapItemBudgetToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapItemBudgetFromDb(data as DbItemBudgetRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear el ítem presupuestado');
    }
  },
  async update(userId: string, id: string, patch: Partial<ItemBudgetInput>): Promise<ItemBudget> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('item_budgets')
        .update(mapItemBudgetToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapItemBudgetFromDb(data as DbItemBudgetRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar el ítem presupuestado');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('item_budgets').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar el ítem presupuestado');
    }
  },
};

/* ---------------- Commitments ---------------- */
export const commitmentsRepo = {
  async listAll(userId: string): Promise<Commitment[]> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('commitments')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      return ((data ?? []) as DbCommitmentRow[])
        .map(mapCommitmentFromDb)
        .sort((a, b) => a.title.localeCompare(b.title));
    } catch (err) {
      throw normalizeSupabaseError(err, 'consultar los compromisos', 'commitments');
    }
  },
  async create(userId: string, input: CommitmentInput): Promise<Commitment> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('commitments')
        .insert({ ...mapCommitmentToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapCommitmentFromDb(data as DbCommitmentRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'crear el compromiso');
    }
  },
  async update(userId: string, id: string, patch: Partial<CommitmentInput>): Promise<Commitment> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('commitments')
        .update(mapCommitmentToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapCommitmentFromDb(data as DbCommitmentRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar el compromiso');
    }
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('commitments').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar el compromiso');
    }
  },
};

/* ---------------- Transactions ---------------- */
export const transactionsRepo = {
  async listAll(userId: string): Promise<Transaction[]> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('transactions')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      return ((data ?? []) as DbTransactionRow[])
        .map(mapTransactionFromDb)
        .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt > a.createdAt ? 1 : -1));
    } catch (err) {
      throw normalizeSupabaseError(err, 'consultar los movimientos', 'transactions');
    }
  },
  async listRealizedSavingsMovements(userId: string, savingsAccountId: string): Promise<Transaction[]> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .eq('savings_account_id', savingsAccountId)
        .eq('status', 'realizado')
        .in('type', ['aporte_ahorro', 'retiro_ahorro', 'gasto_desde_ahorro'])
        .order('date', { ascending: false });
      if (error) throw error;
      return ((data ?? []) as DbTransactionRow[])
        .map(mapTransactionFromDb)
        .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt > a.createdAt ? 1 : -1));
    } catch (err) {
      throw normalizeSupabaseError(err, 'consultar los movimientos de ahorro', 'transactions');
    }
  },
  async create(userId: string, input: TransactionInput): Promise<Transaction> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('transactions')
        .insert({ ...mapTransactionToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapTransactionFromDb(data as DbTransactionRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'registrar el movimiento');
    }
  },
  async update(userId: string, id: string, patch: Partial<TransactionInput>): Promise<Transaction> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('transactions')
        .update(mapTransactionToDb(patch))
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;
      return mapTransactionFromDb(data as DbTransactionRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar el movimiento');
    }
  },
  async approveDraft(userId: string, id: string, patch: Partial<TransactionInput>): Promise<Transaction> {
    const nowIso = new Date().toISOString();
    return this.update(userId, id, {
      ...patch,
      status: 'realizado',
      realDate: patch.realDate || patch.date || getTodayISO(),
      reviewedAt: nowIso,
    });
  },
  async discardDraft(userId: string, id: string, mode: 'cancel' | 'delete'): Promise<void> {
    if (mode === 'delete') {
      await this.remove(userId, id);
      return;
    }
    await this.update(userId, id, {
      status: 'cancelado',
      reviewedAt: new Date().toISOString(),
    });
  },
  async remove(userId: string, id: string): Promise<void> {
    try {
      const { error } = await requireSupabaseClient().from('transactions').delete().eq('id', id).eq('user_id', userId);
      if (error) throw error;
    } catch (err) {
      throw normalizeSupabaseError(err, 'eliminar el movimiento');
    }
  },
};

/* ---------------- Monthly Closes ---------------- */
export const monthlyClosesRepo = {
  async upsert(userId: string, input: MonthlyCloseInput): Promise<MonthlyClose> {
    try {
      const client = requireSupabaseClient();
      const { data: existing } = await client
        .from('monthly_closes')
        .select('id')
        .eq('user_id', userId)
        .eq('year', input.year)
        .eq('month', input.month)
        .maybeSingle();

      if (existing?.id) {
        const { data, error } = await client
          .from('monthly_closes')
          .update(mapMonthlyCloseToDb(input))
          .eq('id', existing.id)
          .eq('user_id', userId)
          .select('*')
          .single();
        if (error) throw error;
        return mapMonthlyCloseFromDb(data as DbMonthlyCloseRow);
      }

      const { data, error } = await client
        .from('monthly_closes')
        .insert({ ...mapMonthlyCloseToDb(input), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapMonthlyCloseFromDb(data as DbMonthlyCloseRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'guardar el cierre mensual');
    }
  },
};

/* ---------------- App Settings ---------------- */
export const settingsRepo = {
  async upsert(userId: string, existingId: string | null, input: Partial<AppSettingsInput>): Promise<AppSettings> {
    try {
      const client = requireSupabaseClient();
      if (existingId) {
        const { data, error } = await client
          .from('app_settings')
          .update(mapSettingsToDb(input))
          .eq('id', existingId)
          .eq('user_id', userId)
          .select('*')
          .single();
        if (error) throw error;
        return mapSettingsFromDb(data as DbAppSettingsRow);
      }

      const defaults: AppSettingsInput = {
        currency: 'USD',
        currencySymbol: '$',
        dateFormat: 'DD/MM/YYYY',
        firstDayOfWeek: 1,
        budgetAlertThreshold: 80,
        theme: 'dark',
        liquidityStartDate: null,
        ...input,
      };
      const { data, error } = await client
        .from('app_settings')
        .insert({ ...mapSettingsToDb(defaults), user_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      return mapSettingsFromDb(data as DbAppSettingsRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'guardar la configuración');
    }
  },
};

/* ---------------- Commitment Payments ---------------- */
export const commitmentPaymentsRepo = {
  async listAll(userId: string): Promise<CommitmentPayment[]> {
    try {
      const { data, error } = await requireSupabaseClient()
        .from('commitment_payments')
        .select('*')
        .eq('user_id', userId);
      if (error) throw error;
      return ((data ?? []) as DbCommitmentPaymentRow[])
        .map(mapCommitmentPaymentFromDb)
        .sort((a, b) =>
          b.periodMonth > a.periodMonth
            ? 1
            : b.periodMonth < a.periodMonth
              ? -1
              : b.createdAt > a.createdAt
                ? 1
                : -1
        );
    } catch (err) {
      throw normalizeSupabaseError(err, 'consultar los pagos de compromisos', 'commitment_payments');
    }
  },
  async listByPeriodMonth(userId: string, periodMonth: string): Promise<CommitmentPayment[]> {
    try {
      const normalized = `${periodMonth.slice(0, 7)}-01`;
      const { data, error } = await requireSupabaseClient()
        .from('commitment_payments')
        .select('*')
        .eq('user_id', userId)
        .eq('period_month', normalized);
      if (error) throw error;
      return ((data ?? []) as DbCommitmentPaymentRow[]).map(mapCommitmentPaymentFromDb);
    } catch (err) {
      throw normalizeSupabaseError(err, 'consultar los pagos de compromisos del mes', 'commitment_payments');
    }
  },
  async upsertStatus(
    userId: string,
    params: {
      commitmentId: string;
      periodMonth: string; // YYYY-MM-01
      status: CommitmentPaymentStatus;
      amountCents?: number | null;
      paidDate?: string | null;
      cycleKey?: string | null;
      notes?: string | null;
    }
  ): Promise<CommitmentPayment> {
    try {
      const client = requireSupabaseClient();
      const normalizedPeriod = `${params.periodMonth.slice(0, 7)}-01`;
      const payload = {
        user_id: userId,
        ...mapCommitmentPaymentToDb({
          commitmentId: params.commitmentId,
          periodMonth: normalizedPeriod,
          status: params.status,
          amountCents: params.amountCents,
          paidDate: params.paidDate,
          cycleKey: params.cycleKey,
          notes: params.notes,
        }),
      };

      const { data: existing } = await client
        .from('commitment_payments')
        .select('id')
        .eq('user_id', userId)
        .eq('commitment_id', params.commitmentId)
        .eq('period_month', normalizedPeriod)
        .maybeSingle();

      if (existing?.id) {
        const { data, error } = await client
          .from('commitment_payments')
          .update(payload)
          .eq('id', existing.id)
          .eq('user_id', userId)
          .select('*')
          .single();
        if (error) throw error;
        return mapCommitmentPaymentFromDb(data as DbCommitmentPaymentRow);
      }

      const { data, error } = await client
        .from('commitment_payments')
        .insert(payload)
        .select('*')
        .single();
      if (error) throw error;
      return mapCommitmentPaymentFromDb(data as DbCommitmentPaymentRow);
    } catch (err) {
      throw normalizeSupabaseError(err, 'actualizar el estado mensual del compromiso', 'commitment_payments');
    }
  },
};

/* ---------------- RPC: pay_commitment_period ---------------- */
export interface PayCommitmentPeriodParams {
  commitmentId: string;
  periodMonth: string; // YYYY-MM-01
  paidDate: string; // YYYY-MM-DD
  amountCents: number; // entero en centavos
  cycleKey?: string | null;
  notes?: string | null;
}

export async function payCommitmentPeriodRpc(params: PayCommitmentPeriodParams): Promise<unknown> {
  try {
    const client = requireSupabaseClient();
    const normalizedPeriod = `${params.periodMonth.slice(0, 7)}-01`;
    const { data, error } = await client.rpc('pay_commitment_period', {
      p_commitment_id: params.commitmentId,
      p_period_month: normalizedPeriod,
      p_paid_date: params.paidDate.slice(0, 10),
      p_amount_cents: Math.max(0, Math.round(params.amountCents)),
      p_cycle_key: params.cycleKey ? params.cycleKey.trim() : null,
      p_notes: params.notes?.trim() || null,
    });
    if (error) throw error;
    return data;
  } catch (err) {
    throw normalizeSupabaseError(err, 'registrar el pago del compromiso', 'pay_commitment_period');
  }
}

/* ---------------- RPC: project_month_cashflow ---------------- */
export async function projectMonthCashflowRpc(
  userId: string,
  monthStart: string,
  openingCents: number
): Promise<unknown[]> {
  try {
    const client = requireSupabaseClient();
    const { data, error } = await client.rpc('project_month_cashflow', {
      p_user_id: userId,
      p_month_start: monthStart.slice(0, 10),
      p_opening_cents: Math.round(openingCents),
    });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  } catch (err) {
    throw normalizeSupabaseError(err, 'proyectar el flujo mensual', 'project_month_cashflow');
  }
}
