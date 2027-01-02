import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  accountsRepo,
  budgetsRepo,
  categoriesRepo,
  commitmentPaymentsRepo,
  commitmentsRepo,
  creditCardsRepo,
  fetchAllUserData,
  itemBudgetsRepo,
  monthlyClosesRepo,
  payCommitmentPeriodRpc,
  projectMonthCashflowRpc,
  savingsRepo,
  settingsRepo,
  transactionsRepo,
  type PayCommitmentPeriodParams,
  type TableLoadWarning,
} from '../repositories/valoraRepository';
import { getSupabaseClient } from '../services/supabase';
import { computeRpcOpeningCentsForMonth, periodMonthFromYearMonth } from '../engine';
import type {
  AccountInput,
  AppSettingsInput,
  AppView,
  BudgetInput,
  CategoryInput,
  CommitmentInput,
  CommitmentPaymentStatus,
  CreditCardInput,
  ItemBudgetInput,
  MonthlyCloseInput,
  SavingsAccountInput,
  Transaction,
  TransactionInput,
  ValoraDataset,
} from '../types/domain';
import { addMonths, getTodayISO, parseISODate } from '../utils/date';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

const EMPTY_DATASET: ValoraDataset = {
  accounts: [],
  creditCards: [],
  savingsAccounts: [],
  categories: [],
  budgets: [],
  itemBudgets: [],
  commitments: [],
  commitmentPayments: [],
  transactions: [],
  monthlyCloses: [],
  settings: null,
};

function mapRealtimeTransaction(raw: Record<string, unknown>): Transaction {
  const amountCents =
    typeof raw.amount_cents === 'number'
      ? raw.amount_cents
      : typeof raw.amountCents === 'number'
      ? raw.amountCents
      : 0;

  const status = (raw.status as Transaction['status']) || 'borrador';
  const type = (raw.type as Transaction['type']) || 'gasto';

  return {
    id: String(raw.id ?? ''),
    userId: String(raw.user_id ?? raw.userId ?? ''),
    type,
    status,
    origin: (raw.origin as Transaction['origin']) ?? 'manual',
    concept: String(raw.concept ?? 'Movimiento'),
    amountCents,
    date: String(raw.date ?? getTodayISO()),
    accountId: (raw.account_id as string | null) ?? null,
    creditCardId: (raw.credit_card_id as string | null) ?? null,
    cardCycleKey: (raw.card_cycle_key as string | null) ?? null,
    savingsAccountId: (raw.savings_account_id as string | null) ?? null,
    categoryId: (raw.category_id as string | null) ?? null,
    commitmentId: (raw.commitment_id as string | null) ?? null,
    transferAccountId: (raw.transfer_account_id as string | null) ?? null,
    notes: (raw.notes as string | null) ?? null,
    externalRef: (raw.external_ref as string | null) ?? null,
    reviewedAt: (raw.reviewed_at as string | null) ?? null,
    createdAt: String(raw.created_at ?? new Date().toISOString()),
    updatedAt: String(raw.updated_at ?? raw.created_at ?? new Date().toISOString()),
  };
}

interface ValoraContextValue {
  data: ValoraDataset;
  isLoading: boolean;
  error: string | null;
  loadWarnings: TableLoadWarning[];
  dismissLoadWarnings: () => void;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  selectedYear: number;
  selectedMonth: number;
  goToPrevMonth: () => void;
  goToNextMonth: () => void;
  goToCurrentMonth: () => void;
  setPeriod: (year: number, month: number) => void;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  draftCount: number;
  currencySymbol: string;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  refresh: () => Promise<void>;

  /* Modal rápido de nuevo movimiento */
  isQuickCreateOpen: boolean;
  quickCreatePreset: Partial<TransactionInput> | null;
  openQuickCreate: (preset?: Partial<TransactionInput>) => void;
  closeQuickCreate: () => void;

  /* Mutaciones */
  createAccount: (input: AccountInput) => Promise<void>;
  updateAccount: (id: string, patch: Partial<AccountInput>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;

  createCreditCard: (input: CreditCardInput) => Promise<void>;
  updateCreditCard: (id: string, patch: Partial<CreditCardInput>) => Promise<void>;
  deleteCreditCard: (id: string) => Promise<void>;

  createSavings: (input: SavingsAccountInput) => Promise<void>;
  updateSavings: (id: string, patch: Partial<SavingsAccountInput>) => Promise<void>;
  deleteSavings: (id: string) => Promise<void>;

  createCategory: (input: CategoryInput) => Promise<void>;
  updateCategory: (id: string, patch: Partial<CategoryInput>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  createBudget: (input: BudgetInput) => Promise<void>;
  updateBudget: (id: string, patch: Partial<BudgetInput>) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;

  createItemBudget: (input: ItemBudgetInput) => Promise<void>;
  updateItemBudget: (id: string, patch: Partial<ItemBudgetInput>) => Promise<void>;
  deleteItemBudget: (id: string) => Promise<void>;

  createCommitment: (input: CommitmentInput) => Promise<void>;
  updateCommitment: (id: string, patch: Partial<CommitmentInput>) => Promise<void>;
  deleteCommitment: (id: string) => Promise<void>;
  payCommitmentPeriod: (params: PayCommitmentPeriodParams) => Promise<void>;
  updateCommitmentPaymentStatus: (params: {
    commitmentId: string;
    periodMonth: string;
    status: CommitmentPaymentStatus;
    notes?: string | null;
    cycleKey?: string | null;
  }) => Promise<void>;

  createTransaction: (input: TransactionInput) => Promise<void>;
  updateTransaction: (id: string, patch: Partial<TransactionInput>) => Promise<void>;
  approveDraft: (id: string, patch: Partial<TransactionInput>) => Promise<void>;
  discardDraft: (id: string, mode: 'cancel' | 'delete') => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;

  saveMonthlyClose: (input: MonthlyCloseInput) => Promise<void>;
  saveSettings: (patch: Partial<AppSettingsInput>) => Promise<void>;
}

const ValoraContext = createContext<ValoraContextValue | null>(null);

export const ValoraProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const today = useMemo(() => parseISODate(getTodayISO()), []);

  const [data, setData] = useState<ValoraDataset>(EMPTY_DATASET);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadWarnings, setLoadWarnings] = useState<TableLoadWarning[]>([]);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedYear, setSelectedYear] = useState(today.year);
  const [selectedMonth, setSelectedMonth] = useState(today.month);
  const [searchQuery, setSearchQuery] = useState('');

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('valora_privacy') === 'true';
    } catch {
      return false;
    }
  });

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('valora_theme');
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'dark';
    }
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);
  const [quickCreatePreset, setQuickCreatePreset] = useState<Partial<TransactionInput> | null>(null);
  const notifiedDraftIdsRef = useRef<Set<string>>(new Set());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Aplicar clase .dark al elemento raíz HTML
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('valora_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: 'light' | 'dark') => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('valora_privacy', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const dismissLoadWarnings = useCallback(() => {
    setLoadWarnings([]);
  }, []);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setData(EMPTY_DATASET);
      setError(null);
      setLoadWarnings([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    setLoadWarnings([]);
    try {
      const { dataset, warnings } = await fetchAllUserData(user.id);
      setData(dataset);
      setLoadWarnings(warnings);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudieron cargar los datos.';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id]);

  // Siempre ubica la app en el mes actual según la fecha del día al entrar o cambiar sesión
  useEffect(() => {
    const current = parseISODate(getTodayISO());
    setSelectedYear(current.year);
    setSelectedMonth(current.month);
  }, [user?.id]);

  // Nunca consulta Supabase sin sesión autenticada
  useEffect(() => {
    if (user?.id) {
      refresh();
    } else {
      setData(EMPTY_DATASET);
      setError(null);
    }
  }, [user?.id, refresh]);

  // Suscripción Realtime a public.transactions para borradores y cambios en vivo
  useEffect(() => {
    if (!user?.id) return;
    const client = getSupabaseClient();
    if (!client) return;

    const channel = client
      .channel(`valora-transactions-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'transactions',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const incoming = mapRealtimeTransaction((payload.new ?? {}) as Record<string, unknown>);
          if (!incoming.id) return;

          setData((prev) => {
            const exists = prev.transactions.some((t) => t.id === incoming.id);
            if (exists) {
              return {
                ...prev,
                transactions: prev.transactions.map((t) => (t.id === incoming.id ? incoming : t)),
              };
            }
            return {
              ...prev,
              transactions: [incoming, ...prev.transactions].sort((a, b) =>
                b.date > a.date ? 1 : b.date < a.date ? -1 : 0
              ),
            };
          });

          if (incoming.status === 'borrador' && !notifiedDraftIdsRef.current.has(incoming.id)) {
            notifiedDraftIdsRef.current.add(incoming.id);
            const origen = incoming.origin === 'telegram' ? 'Telegram' : 'externo';
            const monto = (incoming.amountCents / 100).toFixed(2);
            notify(`Nuevo borrador (${origen}): ${incoming.concept} ($${monto})`, 'info');
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'transactions',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const updated = mapRealtimeTransaction((payload.new ?? {}) as Record<string, unknown>);
          if (!updated.id) return;

          setData((prev) => ({
            ...prev,
            transactions: prev.transactions.map((t) => (t.id === updated.id ? updated : t)),
          }));
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [user?.id, notify]);

  const goToPrevMonth = useCallback(() => {
    const next = addMonths(selectedYear, selectedMonth, -1);
    setSelectedYear(next.year);
    setSelectedMonth(next.month);
  }, [selectedYear, selectedMonth]);

  const goToNextMonth = useCallback(() => {
    const next = addMonths(selectedYear, selectedMonth, 1);
    setSelectedYear(next.year);
    setSelectedMonth(next.month);
  }, [selectedYear, selectedMonth]);

  const goToCurrentMonth = useCallback(() => {
    const now = parseISODate(getTodayISO());
    setSelectedYear(now.year);
    setSelectedMonth(now.month);
  }, []);

  const setPeriod = useCallback((year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  }, []);

  const openQuickCreate = useCallback((preset?: Partial<TransactionInput>) => {
    setQuickCreatePreset(preset ?? null);
    setIsQuickCreateOpen(true);
  }, []);

  const closeQuickCreate = useCallback(() => {
    setIsQuickCreateOpen(false);
    setQuickCreatePreset(null);
  }, []);

  const requireUserId = useCallback(() => {
    if (!user?.id) throw new Error('Sesión expirada. Vuelve a iniciar sesión.');
    return user.id;
  }, [user?.id]);

  const handleMutationError = useCallback(
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Operación no completada.';
      notify(msg, 'error');
      throw err;
    },
    [notify]
  );

  /* ---- CRUD Accounts ---- */
  const createAccount = useCallback(
    async (input: AccountInput) => {
      try {
        const created = await accountsRepo.create(requireUserId(), input);
        setData((d) => ({ ...d, accounts: [...d.accounts, created].sort((a, b) => a.name.localeCompare(b.name)) }));
        notify('Cuenta creada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateAccount = useCallback(
    async (id: string, patch: Partial<AccountInput>) => {
      try {
        const updated = await accountsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === id ? updated : a)) }));
        notify('Cuenta actualizada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      try {
        await accountsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== id) }));
        notify('Cuenta eliminada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Credit Cards ---- */
  const createCreditCard = useCallback(
    async (input: CreditCardInput) => {
      try {
        const created = await creditCardsRepo.create(requireUserId(), input);
        setData((d) => ({
          ...d,
          creditCards: [...d.creditCards, created].sort((a, b) => a.name.localeCompare(b.name)),
        }));
        notify('Tarjeta registrada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateCreditCard = useCallback(
    async (id: string, patch: Partial<CreditCardInput>) => {
      try {
        const updated = await creditCardsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, creditCards: d.creditCards.map((c) => (c.id === id ? updated : c)) }));
        notify('Tarjeta actualizada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteCreditCard = useCallback(
    async (id: string) => {
      try {
        await creditCardsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, creditCards: d.creditCards.filter((c) => c.id !== id) }));
        notify('Tarjeta eliminada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Savings ---- */
  const createSavings = useCallback(
    async (input: SavingsAccountInput) => {
      try {
        const created = await savingsRepo.create(requireUserId(), input);
        setData((d) => ({
          ...d,
          savingsAccounts: [...d.savingsAccounts, created].sort((a, b) => a.name.localeCompare(b.name)),
        }));
        notify('Meta de ahorro creada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateSavings = useCallback(
    async (id: string, patch: Partial<SavingsAccountInput>) => {
      try {
        const updated = await savingsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, savingsAccounts: d.savingsAccounts.map((s) => (s.id === id ? updated : s)) }));
        notify('Meta actualizada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteSavings = useCallback(
    async (id: string) => {
      try {
        await savingsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, savingsAccounts: d.savingsAccounts.filter((s) => s.id !== id) }));
        notify('Meta eliminada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Categories ---- */
  const createCategory = useCallback(
    async (input: CategoryInput) => {
      try {
        const created = await categoriesRepo.create(requireUserId(), input);
        setData((d) => ({
          ...d,
          categories: [...d.categories, created].sort((a, b) => a.name.localeCompare(b.name)),
        }));
        notify('Categoría creada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateCategory = useCallback(
    async (id: string, patch: Partial<CategoryInput>) => {
      try {
        const updated = await categoriesRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? updated : c)) }));
        notify('Categoría actualizada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      try {
        await categoriesRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id) }));
        notify('Categoría eliminada.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Budgets ---- */
  const createBudget = useCallback(
    async (input: BudgetInput) => {
      try {
        const created = await budgetsRepo.create(requireUserId(), input);
        setData((d) => ({ ...d, budgets: [created, ...d.budgets] }));
        notify('Presupuesto guardado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateBudget = useCallback(
    async (id: string, patch: Partial<BudgetInput>) => {
      try {
        const updated = await budgetsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, budgets: d.budgets.map((b) => (b.id === id ? updated : b)) }));
        notify('Presupuesto actualizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteBudget = useCallback(
    async (id: string) => {
      try {
        await budgetsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, budgets: d.budgets.filter((b) => b.id !== id) }));
        notify('Presupuesto eliminado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Item Budgets ---- */
  const createItemBudget = useCallback(
    async (input: ItemBudgetInput) => {
      try {
        const created = await itemBudgetsRepo.create(requireUserId(), input);
        setData((d) => ({ ...d, itemBudgets: [created, ...d.itemBudgets] }));
        notify('Concepto presupuestado creado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateItemBudget = useCallback(
    async (id: string, patch: Partial<ItemBudgetInput>) => {
      try {
        const updated = await itemBudgetsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, itemBudgets: d.itemBudgets.map((b) => (b.id === id ? updated : b)) }));
        notify('Concepto actualizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteItemBudget = useCallback(
    async (id: string) => {
      try {
        await itemBudgetsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, itemBudgets: d.itemBudgets.filter((b) => b.id !== id) }));
        notify('Concepto eliminado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Commitments ---- */
  const createCommitment = useCallback(
    async (input: CommitmentInput) => {
      try {
        const created = await commitmentsRepo.create(requireUserId(), input);
        setData((d) => ({
          ...d,
          commitments: [...d.commitments, created].sort((a, b) => a.title.localeCompare(b.title)),
        }));
        notify('Compromiso creado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateCommitment = useCallback(
    async (id: string, patch: Partial<CommitmentInput>) => {
      try {
        const updated = await commitmentsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, commitments: d.commitments.map((c) => (c.id === id ? updated : c)) }));
        notify('Compromiso actualizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteCommitment = useCallback(
    async (id: string) => {
      try {
        await commitmentsRepo.remove(requireUserId(), id);
        setData((d) => ({
          ...d,
          commitments: d.commitments.filter((c) => c.id !== id),
          commitmentPayments: d.commitmentPayments.filter((p) => p.commitmentId !== id),
        }));
        notify('Compromiso eliminado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const payCommitmentPeriod = useCallback(
    async (params: PayCommitmentPeriodParams) => {
      try {
        const userId = requireUserId();
        await payCommitmentPeriodRpc(params);

        const nextCommitmentPayments = await commitmentPaymentsRepo.listAll(userId);
        const nextCommitments = await commitmentsRepo.listAll(userId);
        const nextTransactions = await transactionsRepo.listAll(userId);

        setData((prev) => ({
          ...prev,
          commitmentPayments: nextCommitmentPayments,
          commitments: nextCommitments,
          transactions: nextTransactions,
        }));

        const targetYear = Number(params.periodMonth.slice(0, 4)) || selectedYear;
        const targetMonth = Number(params.periodMonth.slice(5, 7)) || selectedMonth;
        const targetMonthStart = periodMonthFromYearMonth(targetYear, targetMonth);
        const openingCents = computeRpcOpeningCentsForMonth(
          targetYear,
          targetMonth,
          data.accounts,
          nextTransactions,
          data.settings?.liquidityStartDate
        );

        try {
          await projectMonthCashflowRpc(userId, targetMonthStart, openingCents);
        } catch {
          // El motor local recalcula el mes inmediatamente si la RPC no está disponible o falla
        }

        notify('Pago del compromiso registrado y conciliado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [
      requireUserId,
      selectedYear,
      selectedMonth,
      data.accounts,
      data.settings?.liquidityStartDate,
      notify,
      handleMutationError,
    ]
  );

  const updateCommitmentPaymentStatus = useCallback(
    async (params: {
      commitmentId: string;
      periodMonth: string;
      status: CommitmentPaymentStatus;
      notes?: string | null;
      cycleKey?: string | null;
    }) => {
      try {
        const updated = await commitmentPaymentsRepo.upsertStatus(requireUserId(), params);
        setData((d) => {
          const exists = d.commitmentPayments.some((p) => p.id === updated.id);
          return {
            ...d,
            commitmentPayments: exists
              ? d.commitmentPayments.map((p) => (p.id === updated.id ? updated : p))
              : [updated, ...d.commitmentPayments],
          };
        });
        notify(
          params.status === 'omitido'
            ? 'Compromiso marcado como omitido en este mes.'
            : 'Estado mensual del compromiso actualizado.'
        );
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- CRUD Transactions ---- */
  const createTransaction = useCallback(
    async (input: TransactionInput) => {
      try {
        const created = await transactionsRepo.create(requireUserId(), input);
        if (input.status === 'borrador') {
          notifiedDraftIdsRef.current.add(created.id);
        }
        setData((d) => ({
          ...d,
          transactions: [created, ...d.transactions].sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0)),
        }));
        notify(input.status === 'borrador' ? 'Borrador guardado en bandeja.' : 'Movimiento registrado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const updateTransaction = useCallback(
    async (id: string, patch: Partial<TransactionInput>) => {
      try {
        const updated = await transactionsRepo.update(requireUserId(), id, patch);
        setData((d) => ({ ...d, transactions: d.transactions.map((t) => (t.id === id ? updated : t)) }));
        notify('Movimiento actualizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const approveDraft = useCallback(
    async (id: string, patch: Partial<TransactionInput>) => {
      try {
        const updated = await transactionsRepo.approveDraft(requireUserId(), id, patch);
        setData((d) => ({ ...d, transactions: d.transactions.map((t) => (t.id === id ? updated : t)) }));
        notify('Borrador aprobado y contabilizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const discardDraft = useCallback(
    async (id: string, mode: 'cancel' | 'delete') => {
      try {
        await transactionsRepo.discardDraft(requireUserId(), id, mode);
        setData((d) => ({
          ...d,
          transactions:
            mode === 'delete'
              ? d.transactions.filter((t) => t.id !== id)
              : d.transactions.map((t) =>
                  t.id === id ? { ...t, status: 'cancelado' as const, reviewedAt: new Date().toISOString() } : t
                ),
        }));
        notify(mode === 'delete' ? 'Borrador eliminado.' : 'Borrador descartado (cancelado).');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      try {
        await transactionsRepo.remove(requireUserId(), id);
        setData((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) }));
        notify('Movimiento eliminado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  /* ---- Monthly Close & Settings ---- */
  const saveMonthlyClose = useCallback(
    async (input: MonthlyCloseInput) => {
      try {
        const saved = await monthlyClosesRepo.upsert(requireUserId(), input);
        setData((d) => {
          const exists = d.monthlyCloses.some((c) => c.id === saved.id);
          return {
            ...d,
            monthlyCloses: exists
              ? d.monthlyCloses.map((c) => (c.id === saved.id ? saved : c))
              : [saved, ...d.monthlyCloses],
          };
        });
        notify(input.isClosed ? 'Mes cerrado correctamente.' : 'Estado del cierre actualizado.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, notify, handleMutationError]
  );

  const saveSettings = useCallback(
    async (patch: Partial<AppSettingsInput>) => {
      try {
        const saved = await settingsRepo.upsert(requireUserId(), data.settings?.id ?? null, patch);
        setData((d) => ({ ...d, settings: saved }));
        if (patch.theme === 'light' || patch.theme === 'dark') {
          setThemeState(patch.theme);
        }
        notify('Preferencias guardadas.');
      } catch (err) {
        handleMutationError(err);
      }
    },
    [requireUserId, data.settings?.id, notify, handleMutationError]
  );

  const draftCount = useMemo(
    () => data.transactions.filter((tx) => tx.status === 'borrador').length,
    [data.transactions]
  );

  const currencySymbol = data.settings?.currencySymbol || '$';

  const value = useMemo<ValoraContextValue>(
    () => ({
      data,
      isLoading,
      error,
      loadWarnings,
      dismissLoadWarnings,
      activeView,
      setActiveView,
      selectedYear,
      selectedMonth,
      goToPrevMonth,
      goToNextMonth,
      goToCurrentMonth,
      setPeriod,
      privacyMode,
      togglePrivacyMode,
      theme,
      toggleTheme,
      setTheme,
      searchQuery,
      setSearchQuery,
      draftCount,
      currencySymbol,
      toasts,
      dismissToast,
      notify,
      refresh,
      isQuickCreateOpen,
      quickCreatePreset,
      openQuickCreate,
      closeQuickCreate,
      createAccount,
      updateAccount,
      deleteAccount,
      createCreditCard,
      updateCreditCard,
      deleteCreditCard,
      createSavings,
      updateSavings,
      deleteSavings,
      createCategory,
      updateCategory,
      deleteCategory,
      createBudget,
      updateBudget,
      deleteBudget,
      createItemBudget,
      updateItemBudget,
      deleteItemBudget,
      createCommitment,
      updateCommitment,
      deleteCommitment,
      payCommitmentPeriod,
      updateCommitmentPaymentStatus,
      createTransaction,
      updateTransaction,
      approveDraft,
      discardDraft,
      deleteTransaction,
      saveMonthlyClose,
      saveSettings,
    }),
    [
      data,
      isLoading,
      error,
      loadWarnings,
      dismissLoadWarnings,
      activeView,
      selectedYear,
      selectedMonth,
      goToPrevMonth,
      goToNextMonth,
      goToCurrentMonth,
      setPeriod,
      privacyMode,
      togglePrivacyMode,
      theme,
      toggleTheme,
      setTheme,
      searchQuery,
      draftCount,
      currencySymbol,
      toasts,
      dismissToast,
      notify,
      refresh,
      isQuickCreateOpen,
      quickCreatePreset,
      openQuickCreate,
      closeQuickCreate,
      createAccount,
      updateAccount,
      deleteAccount,
      createCreditCard,
      updateCreditCard,
      deleteCreditCard,
      createSavings,
      updateSavings,
      deleteSavings,
      createCategory,
      updateCategory,
      deleteCategory,
      createBudget,
      updateBudget,
      deleteBudget,
      createItemBudget,
      updateItemBudget,
      deleteItemBudget,
      createCommitment,
      updateCommitment,
      deleteCommitment,
      payCommitmentPeriod,
      updateCommitmentPaymentStatus,
      createTransaction,
      updateTransaction,
      approveDraft,
      discardDraft,
      deleteTransaction,
      saveMonthlyClose,
      saveSettings,
    ]
  );

  return <ValoraContext.Provider value={value}>{children}</ValoraContext.Provider>;
};

export function useValora(): ValoraContextValue {
  const ctx = useContext(ValoraContext);
  if (!ctx) throw new Error('useValora debe usarse dentro de ValoraProvider');
  return ctx;
}
