import type {
  DbAccountType,
  DbCategoryType,
  DbCommitmentFrequency,
  DbCommitmentKind,
  DbCommitmentPaymentStatus,
  DbCommitmentStatus,
  DbPaymentMethod,
  DbTheme,
  DbTransactionStatus,
  DbTransactionType,
} from './database';

export type AccountType = DbAccountType;
export type CategoryType = DbCategoryType;
export type CommitmentKind = DbCommitmentKind;
export type CommitmentFrequency = DbCommitmentFrequency;
export type CommitmentStatus = DbCommitmentStatus;
export type CommitmentPaymentStatus = DbCommitmentPaymentStatus;
export type TransactionType = DbTransactionType;
export type TransactionStatus = DbTransactionStatus;
export type PaymentMethod = DbPaymentMethod;
export type ThemePreference = DbTheme;

export type AppView =
  | 'dashboard'
  | 'drafts'
  | 'cashflow'
  | 'transactions'
  | 'cards'
  | 'commitments'
  | 'budget'
  | 'savings'
  | 'settings';

export interface Account {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  bankName: string | null;
  initialBalanceCents: number;
  initialDate: string | null;
  openingDate?: string | null;
  color: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreditCard {
  id: string;
  userId: string;
  name: string;
  bank: string | null;
  limitCents: number;
  initialUsedBalanceCents: number;
  cutOffDay: number;
  paymentDueDay: number;
  usualPaymentDay: number | null;
  network: string | null;
  last4Digits: string | null;
  color: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsAccount {
  id: string;
  userId: string;
  name: string;
  category: string | null;
  targetAmountCents: number;
  initialBalanceCents: number;
  currentBalanceCents: number;
  monthlyPlannedContributionCents: number;
  targetDate: string | null;
  color: string;
  icon: string;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  userId: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  subcategories: string[];
  isSavingsCategory: boolean;
  savingsAccountId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  userId: string;
  year: number;
  month: number;
  categoryId: string;
  subcategory: string | null;
  budgetedAmountCents: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemBudget {
  id: string;
  userId: string;
  year: number;
  month: number;
  name: string;
  type: CategoryType;
  categoryId: string | null;
  budgetedAmountCents: number;
  projectedAmountCents: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommitmentMonthlyOverride {
  amountCents?: number;
  dueDate?: string;
  skipped?: boolean;
  notes?: string;
}

export interface Commitment {
  id: string;
  userId: string;
  kind: CommitmentKind;
  title: string;
  provider: string | null;
  categoryId: string | null;
  paymentMethod: PaymentMethod | string | null;
  accountId: string | null;
  creditCardId: string | null;
  frequency: CommitmentFrequency | string;
  billingDay: number | null;
  estimatedAmountCents: number;
  totalAmountCents: number | null;
  remainingBalanceCents: number | null;
  totalInstallments: number | null;
  paidInstallments: number;
  startDate: string;
  endDate: string | null;
  nextDueDate: string | null;
  status: CommitmentStatus | string;
  isIndefinite: boolean;
  monthlyOverrides: Record<string, CommitmentMonthlyOverride>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommitmentPayment {
  id: string;
  userId: string;
  commitmentId: string;
  periodMonth: string; // YYYY-MM-01
  status: CommitmentPaymentStatus;
  paidDate: string | null;
  amountCents: number | null;
  transactionId: string | null;
  cycleKey: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectedCommitmentItem {
  commitmentId: string;
  title: string;
  kind: CommitmentKind;
  provider: string | null;
  periodMonth: string; // YYYY-MM-01
  dueDate: string; // YYYY-MM-DD
  amountCents: number;
  paymentMethod: PaymentMethod | string | null;
  accountId: string | null;
  creditCardId: string | null;
  cardCycleKey: string | null;
  isCreditCard: boolean;
  installmentNumber: number | null;
  totalInstallments: number | null;
  routingLabel: string;
}

export interface ProjectedCardPaymentItem {
  cardId: string;
  cardName: string;
  bank: string | null;
  last4Digits: string | null;
  cycleKey: string; // YYYY-MM
  periodMonth: string; // YYYY-MM-01
  paymentDate: string; // YYYY-MM-DD (clamped to month end)
  paymentDay: number;
  statementBalanceCents: number;
  paidInMonthCents: number;
  projectedAmountCents: number;
  isPartial: boolean;
}

export interface Transaction {
  id: string;
  userId: string;
  date: string;
  expectedDate: string | null;
  realDate: string | null;
  concept: string;
  notes: string | null;
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number;
  paymentMethod: PaymentMethod | string | null;
  accountId: string | null;
  creditCardId: string | null;
  transferToAccountId: string | null;
  savingsAccountId: string | null;
  commitmentId: string | null;
  categoryId: string | null;
  subcategory: string | null;
  creditCardCycleKey: string | null;
  origin: string | null;
  externalRef: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyCloseSummary {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netCashflowCents: number;
  endingLiquidityCents: number;
  totalCardDebtCents: number;
  totalSavingsCents: number;
  draftCount: number;
}

export interface MonthlyClose {
  id: string;
  userId: string;
  year: number;
  month: number;
  isClosed: boolean;
  closedAt: string | null;
  summary: MonthlyCloseSummary | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: string;
  userId: string;
  currency: string;
  currencySymbol: string;
  dateFormat: string;
  firstDayOfWeek: number;
  budgetAlertThreshold: number;
  theme: ThemePreference;
  liquidityStartDate: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Payloads de creación/actualización sin campos autogenerados */
export type AccountInput = Omit<Account, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type CreditCardInput = Omit<CreditCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type SavingsAccountInput = Omit<SavingsAccount, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type CategoryInput = Omit<Category, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type BudgetInput = Omit<Budget, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type ItemBudgetInput = Omit<ItemBudget, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type CommitmentInput = Omit<Commitment, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type CommitmentPaymentInput = Omit<CommitmentPayment, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type TransactionInput = Omit<Transaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type MonthlyCloseInput = Omit<MonthlyClose, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type AppSettingsInput = Omit<AppSettings, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;

/** Resultados del motor de cálculo */
export interface DailyCashFlowPoint {
  date: string;
  dayNumber: number;
  label: string;
  realIncomeCents: number;
  realExpenseCents: number;
  plannedIncomeCents: number;
  plannedExpenseCents: number;
  realBalanceCents: number;
  projectedBalanceCents: number;
  varianceCents: number;
  isOverdraftReal: boolean;
  isOverdraftProjected: boolean;
  transactions: Transaction[];
  plannedCommitments?: ProjectedCommitmentItem[];
  plannedCardPayments?: ProjectedCardPaymentItem[];
}

export interface OutOfCycleCardTransaction {
  transaction: Transaction;
  targetCycleKey: string;
}

export interface CreditCardCycleStatement {
  cardId: string;
  cycleKey: string; // YYYY-MM (mes de corte)
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  previousBalanceCents: number;
  purchasesCents: number;
  installmentsCents: number;
  projectedChargesCents?: number;
  paymentsAppliedCents: number;
  statementBalanceCents: number; // Pago para no generar intereses
  totalDebtCents: number; // Deuda del ciclo activo acotada a su ventana corte -> pago
  availableCreditCents: number;
  utilizationPercent: number;
  isPaidInFull: boolean;
  isBeforeOpening?: boolean;
  previousCycleKey?: string;
  unpaidPreviousRemainderCents?: number;
  outOfCycleChargesCents?: number;
  outOfCycleTransactions?: OutOfCycleCardTransaction[];
  cycleTransactions: Transaction[];
  paymentTransactions: Transaction[];
  projectedCharges?: ProjectedCommitmentItem[];
}

export interface CommitmentReconciliation {
  commitment: Commitment;
  periodMonth: string; // YYYY-MM-01
  expectedAmountCents: number;
  paidAmountCents: number;
  differenceCents: number;
  dueDate: string;
  status: 'conciliado' | 'parcial' | 'pendiente' | 'vencido' | 'omitido';
  paymentStatus: CommitmentPaymentStatus;
  paymentRecord: CommitmentPayment | null;
  isCreditCard: boolean;
  cardCycleKey: string | null;
  routingLabel: string;
  installmentLabel: string | null;
  isCompleted: boolean;
  isActiveInMonth: boolean;
  matchedTransactions: Transaction[];
}

export interface ValoraDataset {
  accounts: Account[];
  creditCards: CreditCard[];
  savingsAccounts: SavingsAccount[];
  categories: Category[];
  budgets: Budget[];
  itemBudgets: ItemBudget[];
  commitments: Commitment[];
  commitmentPayments: CommitmentPayment[];
  transactions: Transaction[];
  monthlyCloses: MonthlyClose[];
  settings: AppSettings | null;
}

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  ingreso: 'Ingreso',
  gasto: 'Gasto',
  transferencia: 'Transferencia',
  pago_tarjeta: 'Pago de tarjeta',
  cuota_tarjeta: 'Cuota de tarjeta',
  cuota_prestamo: 'Cuota de préstamo',
  suscripcion: 'Suscripción',
  servicio: 'Servicio',
  ajuste: 'Ajuste',
  movimiento_planificado: 'Movimiento planificado',
  aporte_ahorro: 'Aporte a ahorro',
  retiro_ahorro: 'Retiro de ahorro',
  gasto_desde_ahorro: 'Gasto desde ahorro',
};

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  borrador: 'Borrador',
  planificado: 'Planificado',
  realizado: 'Realizado',
  cancelado: 'Cancelado',
};

export const COMMITMENT_KIND_LABELS: Record<CommitmentKind, string> = {
  installment: 'Cuota',
  loan: 'Préstamo',
  subscription: 'Suscripción',
  service: 'Servicio',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  debito: 'Débito',
  transferencia: 'Transferencia',
  tarjeta_credito: 'Tarjeta de crédito',
  ahorro: 'Fondo de ahorro',
  otro: 'Otro',
};
