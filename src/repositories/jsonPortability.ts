import type {
  AccountInput,
  BudgetInput,
  CategoryInput,
  CommitmentInput,
  CreditCardInput,
  SavingsAccountInput,
  TransactionInput,
  TransactionStatus,
  TransactionType,
  ValoraDataset,
} from '../types/domain';
import { getTodayISO } from '../utils/date';
import { parseCurrencyToCents, toSafeInt } from '../utils/format';

export interface ValoraBackupEnvelope {
  schema: 'valora.backup';
  version: 1;
  exportedAt: string;
  currencyUnit: 'cents';
  data: ValoraDataset;
}

export function buildExportEnvelope(dataset: ValoraDataset): ValoraBackupEnvelope {
  return {
    schema: 'valora.backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    currencyUnit: 'cents',
    data: dataset,
  };
}

export function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ParsedImportPreview {
  isNativeBackup: boolean;
  detectedUnit: 'cents' | 'decimal';
  rawKeys: string[];
  accounts: AccountInput[];
  creditCards: CreditCardInput[];
  savingsAccounts: SavingsAccountInput[];
  categories: CategoryInput[];
  budgets: BudgetInput[];
  commitments: CommitmentInput[];
  transactions: TransactionInput[];
}

const VALID_TX_TYPES = new Set<TransactionType>([
  'ingreso',
  'gasto',
  'transferencia',
  'pago_tarjeta',
  'cuota_tarjeta',
  'cuota_prestamo',
  'suscripcion',
  'servicio',
  'ajuste',
  'movimiento_planificado',
  'aporte_ahorro',
  'retiro_ahorro',
  'gasto_desde_ahorro',
]);

const VALID_TX_STATUSES = new Set<TransactionStatus>(['borrador', 'planificado', 'realizado', 'cancelado']);

function pickField(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null) {
      return obj[k];
    }
  }
  return undefined;
}

function asString(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return fallback;
}

function parseAmountToCents(raw: unknown, sourceIsCents: boolean): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return sourceIsCents ? Math.round(raw) : Math.round(raw * 100);
  }
  if (typeof raw === 'string') {
    return sourceIsCents ? toSafeInt(raw) : parseCurrencyToCents(raw);
  }
  return 0;
}

function sanitizeArray(raw: unknown): Record<string, unknown>[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item));
}

/**
 * Analiza y normaliza un respaldo JSON de Valora o un JSON genérico previo
 * sin acoplar el núcleo a nombres heredados. El usuario puede elegir si los montos
 * de origen vienen en centavos enteros o en decimales (ej. 12.50).
 */
export function parseGenericBackupJson(
  rawJson: string,
  options?: { amountUnitOverride?: 'auto' | 'cents' | 'decimal' }
): ParsedImportPreview {
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El archivo JSON debe contener un objeto raíz válido.');
  }

  const root = parsed as Record<string, unknown>;
  const isNative = root.schema === 'valora.backup' && root.data && typeof root.data === 'object';
  const sourceObj = (isNative ? root.data : root) as Record<string, unknown>;
  const rawKeys = Object.keys(sourceObj).filter((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype');

  const detectedUnit: 'cents' | 'decimal' =
    options?.amountUnitOverride && options.amountUnitOverride !== 'auto'
      ? options.amountUnitOverride
      : isNative || root.currencyUnit === 'cents'
        ? 'cents'
        : 'decimal';

  const today = getTodayISO();

  const accounts: AccountInput[] = sanitizeArray(
    pickField(sourceObj, ['accounts', 'cuentas'])
  ).map((row) => {
    const rawCents = pickField(row, ['initialBalanceCents', 'initial_balance_cents']);
    const rawDecimal = pickField(row, ['initialBalance', 'balance', 'saldoInicial', 'saldo']);
    const amountCents =
      rawCents !== undefined
        ? toSafeInt(rawCents)
        : parseAmountToCents(rawDecimal, detectedUnit === 'cents');
    const rawType = asString(pickField(row, ['type', 'tipo']), 'banco').toLowerCase();
    const rawOpeningDate = asString(pickField(row, ['openingDate', 'opening_date', 'fechaApertura'])).slice(0, 10);
    const rawInitialDate = asString(pickField(row, ['initialDate', 'initial_date', 'fechaInicial'])).slice(0, 10);
    return {
      name: asString(pickField(row, ['name', 'nombre']), 'Cuenta importada'),
      type: rawType.includes('efectivo') || rawType === 'cash' ? 'efectivo' : 'banco',
      bankName: asString(pickField(row, ['bankName', 'bank_name', 'banco'])) || null,
      initialBalanceCents: amountCents,
      initialDate: rawInitialDate || (!rawOpeningDate ? today : null),
      openingDate: rawOpeningDate || null,
      color: asString(pickField(row, ['color']), '#0F766E'),
      isActive: pickField(row, ['isActive', 'is_active', 'activa']) !== false,
    };
  });

  const creditCards: CreditCardInput[] = sanitizeArray(
    pickField(sourceObj, ['creditCards', 'credit_cards', 'tarjetas'])
  ).map((row) => {
    const limitRaw = pickField(row, ['limitCents', 'limit_cents', 'limit', 'limite']);
    const usedRaw = pickField(row, ['initialUsedBalanceCents', 'initial_used_balance_cents', 'usedBalance', 'saldoInicial']);
    const limitIsCents = pickField(row, ['limitCents', 'limit_cents']) !== undefined || detectedUnit === 'cents';
    const usedIsCents =
      pickField(row, ['initialUsedBalanceCents', 'initial_used_balance_cents']) !== undefined ||
      detectedUnit === 'cents';

    return {
      name: asString(pickField(row, ['name', 'nombre']), 'Tarjeta importada'),
      bank: asString(pickField(row, ['bank', 'banco'])) || null,
      limitCents: Math.max(0, parseAmountToCents(limitRaw, limitIsCents)),
      initialUsedBalanceCents: Math.max(0, parseAmountToCents(usedRaw, usedIsCents)),
      cutOffDay: Math.min(31, Math.max(1, toSafeInt(pickField(row, ['cutOffDay', 'cut_off_day', 'diaCorte']), 15))),
      paymentDueDay: Math.min(31, Math.max(1, toSafeInt(pickField(row, ['paymentDueDay', 'payment_due_day', 'diaPago']), 5))),
      usualPaymentDay: null,
      network: asString(pickField(row, ['network', 'red'])) || null,
      last4Digits: asString(pickField(row, ['last4Digits', 'last4_digits', 'ultimos4'])).replace(/\D/g, '').slice(0, 4) || null,
      color: asString(pickField(row, ['color']), '#1E293B'),
      isActive: pickField(row, ['isActive', 'is_active', 'activa']) !== false,
    };
  });

  const savingsAccounts: SavingsAccountInput[] = sanitizeArray(
    pickField(sourceObj, ['savingsAccounts', 'savings_accounts', 'ahorros', 'metas'])
  ).map((row) => {
    const targetRaw = pickField(row, ['targetAmountCents', 'target_amount_cents', 'target', 'meta']);
    const initRaw = pickField(row, ['initialBalanceCents', 'initial_balance_cents', 'initialBalance', 'saldoInicial']);
    const currRaw = pickField(row, ['currentBalanceCents', 'current_balance_cents', 'currentBalance', 'saldoActual']);
    const monthlyRaw = pickField(row, ['monthlyPlannedContributionCents', 'monthly_planned_contribution_cents', 'aporteMensual']);
    const isCents = pickField(row, ['targetAmountCents', 'target_amount_cents']) !== undefined || detectedUnit === 'cents';

    const initialBalanceCents = Math.max(0, parseAmountToCents(initRaw, isCents));
    return {
      name: asString(pickField(row, ['name', 'nombre']), 'Meta importada'),
      category: asString(pickField(row, ['category', 'categoria'])) || null,
      targetAmountCents: Math.max(0, parseAmountToCents(targetRaw, isCents)),
      initialBalanceCents,
      currentBalanceCents: currRaw !== undefined ? Math.max(0, parseAmountToCents(currRaw, isCents)) : initialBalanceCents,
      monthlyPlannedContributionCents: Math.max(0, parseAmountToCents(monthlyRaw, isCents)),
      targetDate: asString(pickField(row, ['targetDate', 'target_date', 'fechaMeta'])).slice(0, 10) || null,
      color: asString(pickField(row, ['color']), '#0284C7'),
      icon: asString(pickField(row, ['icon']), 'piggy-bank'),
      notes: asString(pickField(row, ['notes', 'notas'])) || null,
      isArchived: Boolean(pickField(row, ['isArchived', 'is_archived', 'archivado'])),
    };
  });

  const categories: CategoryInput[] = sanitizeArray(
    pickField(sourceObj, ['categories', 'categorias'])
  ).map((row) => {
    const rawType = asString(pickField(row, ['type', 'tipo']), 'gasto').toLowerCase();
    const rawSubs = pickField(row, ['subcategories', 'subcategorias']);
    const subcategories = Array.isArray(rawSubs)
      ? rawSubs.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
      : [];
    return {
      name: asString(pickField(row, ['name', 'nombre']), 'Categoría'),
      type: rawType.includes('ingreso') || rawType === 'income' ? 'ingreso' : 'gasto',
      icon: asString(pickField(row, ['icon']), 'tag'),
      color: asString(pickField(row, ['color']), '#475569'),
      subcategories,
      isSavingsCategory: Boolean(pickField(row, ['isSavingsCategory', 'is_savings_category'])),
      savingsAccountId: null,
    };
  });

  const commitments: CommitmentInput[] = sanitizeArray(
    pickField(sourceObj, ['commitments', 'compromisos'])
  ).map((row) => {
    const rawKind = asString(pickField(row, ['kind', 'tipo']), 'service').toLowerCase();
    const kind =
      rawKind === 'installment' || rawKind === 'cuota'
        ? 'installment'
        : rawKind === 'loan' || rawKind === 'prestamo'
          ? 'loan'
          : rawKind === 'subscription' || rawKind === 'suscripcion'
            ? 'subscription'
            : 'service';
    const estRaw = pickField(row, ['estimatedAmountCents', 'estimated_amount_cents', 'amount', 'monto']);
    const isCents = pickField(row, ['estimatedAmountCents', 'estimated_amount_cents']) !== undefined || detectedUnit === 'cents';

    return {
      kind,
      title: asString(pickField(row, ['title', 'titulo', 'name', 'nombre']), 'Compromiso importado'),
      provider: asString(pickField(row, ['provider', 'proveedor'])) || null,
      categoryId: null,
      paymentMethod: asString(pickField(row, ['paymentMethod', 'payment_method', 'metodoPago'])) || 'transferencia',
      accountId: null,
      creditCardId: null,
      frequency: asString(pickField(row, ['frequency', 'frecuencia']), 'mensual'),
      billingDay: Math.min(31, Math.max(1, toSafeInt(pickField(row, ['billingDay', 'billing_day', 'diaCobro']), 1))),
      estimatedAmountCents: Math.max(0, parseAmountToCents(estRaw, isCents)),
      totalAmountCents: null,
      remainingBalanceCents: null,
      totalInstallments: null,
      paidInstallments: toSafeInt(pickField(row, ['paidInstallments', 'paid_installments']), 0),
      startDate: asString(pickField(row, ['startDate', 'start_date', 'fechaInicio']), today).slice(0, 10),
      endDate: asString(pickField(row, ['endDate', 'end_date'])).slice(0, 10) || null,
      nextDueDate: asString(pickField(row, ['nextDueDate', 'next_due_date'])).slice(0, 10) || null,
      status: asString(pickField(row, ['status', 'estado']), 'activo'),
      isIndefinite: pickField(row, ['isIndefinite', 'is_indefinite']) !== false,
      monthlyOverrides: {},
      notes: asString(pickField(row, ['notes', 'notas'])) || null,
    };
  });

  const transactions: TransactionInput[] = sanitizeArray(
    pickField(sourceObj, ['transactions', 'transacciones', 'movimientos'])
  ).map((row) => {
    const rawType = asString(pickField(row, ['type', 'tipo']), 'gasto').toLowerCase() as TransactionType;
    const type: TransactionType = VALID_TX_TYPES.has(rawType) ? rawType : 'gasto';
    const rawStatus = asString(pickField(row, ['status', 'estado']), 'borrador').toLowerCase() as TransactionStatus;
    const status: TransactionStatus = VALID_TX_STATUSES.has(rawStatus) ? rawStatus : 'borrador';
    const amtRaw = pickField(row, ['amountCents', 'amount_cents', 'amount', 'monto']);
    const isCents = pickField(row, ['amountCents', 'amount_cents']) !== undefined || detectedUnit === 'cents';
    const txDate = asString(pickField(row, ['date', 'fecha']), today).slice(0, 10);

    return {
      date: txDate,
      expectedDate: asString(pickField(row, ['expectedDate', 'expected_date'])).slice(0, 10) || null,
      realDate: status === 'realizado' ? asString(pickField(row, ['realDate', 'real_date']), txDate).slice(0, 10) : null,
      concept: asString(pickField(row, ['concept', 'concepto', 'description', 'descripcion']), 'Movimiento importado'),
      notes: asString(pickField(row, ['notes', 'notas'])) || null,
      type,
      status,
      amountCents: Math.abs(parseAmountToCents(amtRaw, isCents)),
      paymentMethod: asString(pickField(row, ['paymentMethod', 'payment_method', 'metodoPago'])) || null,
      accountId: null,
      creditCardId: null,
      transferToAccountId: null,
      savingsAccountId: null,
      commitmentId: null,
      categoryId: null,
      subcategory: asString(pickField(row, ['subcategory', 'subcategoria'])) || null,
      creditCardCycleKey: asString(pickField(row, ['creditCardCycleKey', 'credit_card_cycle_key'])) || null,
      origin: asString(pickField(row, ['origin', 'origen']), 'importacion_json'),
      externalRef: asString(pickField(row, ['externalRef', 'external_ref'])) || null,
      reviewedAt: null,
    };
  });

  return {
    isNativeBackup: Boolean(isNative),
    detectedUnit,
    rawKeys,
    accounts,
    creditCards,
    savingsAccounts,
    categories,
    budgets: [],
    commitments,
    transactions,
  };
}
