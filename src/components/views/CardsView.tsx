import React, { useMemo, useState } from 'react';
import { AlertTriangle, CreditCard as CardIcon, ChevronDown, Edit3, Plus, Trash2 } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import { computeCreditCardStatement } from '../../engine';
import type { CreditCard, CreditCardInput } from '../../types/domain';
import { cycleKeyFromYearMonth, formatDateDMY, getTodayISO } from '../../utils/date';
import { centsToInputString, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

type BankTheme = {
  id: 'bac' | 'cuscatlan' | 'promerica' | 'neutral';
  issuerLabel: string;
  gradientClass: string;
  accentDotClass: string;
  glintClass: string;
};

function resolveBankTheme(card: CreditCard): BankTheme {
  const haystack = `${card.bank ?? ''} ${card.name ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (haystack.includes('bac') || haystack.includes('credomatic')) {
    return {
      id: 'bac',
      issuerLabel: card.bank?.trim() || 'BAC',
      gradientClass: 'bg-gradient-to-br from-[#8F1120] via-[#B91C2C] to-[#3B0A14]',
      accentDotClass: 'bg-rose-300/70',
      glintClass: 'from-white/18 via-white/5 to-transparent',
    };
  }
  if (haystack.includes('cuscatlan')) {
    return {
      id: 'cuscatlan',
      issuerLabel: card.bank?.trim() || 'Cuscatlán',
      gradientClass: 'bg-gradient-to-br from-[#0B2D6B] via-[#154A9E] to-[#071836]',
      accentDotClass: 'bg-sky-300/75',
      glintClass: 'from-sky-200/20 via-white/5 to-transparent',
    };
  }
  if (haystack.includes('promerica') || /\bpm\b/.test(haystack)) {
    return {
      id: 'promerica',
      issuerLabel: card.bank?.trim() || 'Promerica',
      gradientClass: 'bg-gradient-to-br from-[#065F46] via-[#047857] to-[#022C22]',
      accentDotClass: 'bg-emerald-300/75',
      glintClass: 'from-emerald-200/20 via-white/5 to-transparent',
    };
  }
  return {
    id: 'neutral',
    issuerLabel: card.bank?.trim() || 'Crédito',
    gradientClass: 'bg-gradient-to-br from-zinc-700 via-zinc-800 to-zinc-950',
    accentDotClass: 'bg-zinc-300/60',
    glintClass: 'from-white/15 via-white/5 to-transparent',
  };
}

const CardChipSvg: React.FC<{ className?: string }> = ({ className = 'w-7 h-5' }) => {
  const gradientId = React.useId();
  return (
    <svg
      viewBox="0 0 36 26"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="24.5"
        rx="4.5"
        fill={`url(#${gradientId})`}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
      />
      <path
        d="M0.75 9.5H12.5M0.75 16.5H12.5M23.5 9.5H35.25M23.5 16.5H35.25M12.5 0.75V25.25M23.5 0.75V25.25M12.5 13H23.5"
        stroke="rgba(82,58,18,0.48)"
        strokeWidth="1"
      />
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5E2B0" />
          <stop offset="50%" stopColor="#D7B56D" />
          <stop offset="100%" stopColor="#B89042" />
        </linearGradient>
      </defs>
    </svg>
  );
};

const NetworkBadge: React.FC<{ network: string | null; compact?: boolean }> = ({
  network,
  compact = false,
}) => {
  const normalized = (network ?? '').trim().toLowerCase();

  if (normalized.includes('visa')) {
    return (
      <svg
        viewBox="0 0 46 16"
        aria-label="Visa"
        className={compact ? 'h-3.5 w-auto text-white/95' : 'h-4 w-auto text-white/95'}
      >
        <text
          x="46"
          y="13"
          textAnchor="end"
          fill="currentColor"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fontSize="14"
          fontWeight="800"
          fontStyle="italic"
          letterSpacing="-0.5"
        >
          VISA
        </text>
      </svg>
    );
  }

  if (normalized.includes('master')) {
    return (
      <svg
        viewBox="0 0 34 20"
        aria-label="Mastercard"
        className={compact ? 'h-4 w-auto' : 'h-5 w-auto'}
      >
        <circle cx="12.5" cy="10" r="7.5" fill="#EB001B" fillOpacity="0.92" />
        <circle cx="21.5" cy="10" r="7.5" fill="#F79E1B" fillOpacity="0.9" />
      </svg>
    );
  }

  if (normalized.includes('amex') || normalized.includes('american')) {
    return (
      <span className="inline-flex items-center rounded border border-white/35 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white">
        AMEX
      </span>
    );
  }

  return (
    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/80">
      {network?.trim() || 'TDC'}
    </span>
  );
};

const IssuerMark: React.FC<{ theme: BankTheme }> = ({ theme }) => (
  <span className="inline-flex items-center gap-1.5 min-w-0">
    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${theme.accentDotClass}`} aria-hidden="true" />
    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/90 truncate">
      {theme.issuerLabel}
    </span>
  </span>
);

function getLowAvailableStatus(
  limitCents: number,
  availableCreditCents: number,
  utilizationPercent: number,
  isBeforeOpening?: boolean
): 'none' | 'low' | 'exhausted' {
  if (isBeforeOpening || limitCents <= 0) return 'none';
  if (availableCreditCents <= 0 || utilizationPercent >= 100) return 'exhausted';
  if (availableCreditCents <= Math.round(limitCents * 0.2) || utilizationPercent >= 80) return 'low';
  return 'none';
}

export const CardsView: React.FC = () => {
  const {
    data,
    selectedYear,
    selectedMonth,
    openQuickCreate,
    createCreditCard,
    updateCreditCard,
    deleteCreditCard,
  } = useValora();

  const cycleKey = cycleKeyFromYearMonth(selectedYear, selectedMonth);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [expandedOutOfCycleKey, setExpandedOutOfCycleKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CreditCard | null>(null);

  const [form, setForm] = useState({
    name: '',
    bank: '',
    limit: '',
    initialUsed: '0',
    cutOffDay: '15',
    paymentDueDay: '5',
    network: 'Visa',
    last4Digits: '',
    color: '#1E293B',
  });

  const statements = useMemo(
    () =>
      data.creditCards.map((card) => ({
        card,
        statement: computeCreditCardStatement(
          card,
          cycleKey,
          data.transactions,
          data.commitments,
          data.commitmentPayments,
          {
            accounts: data.accounts,
            liquidityStartDate: data.settings?.liquidityStartDate,
          }
        ),
      })),
    [
      data.creditCards,
      data.accounts,
      data.settings?.liquidityStartDate,
      cycleKey,
      data.transactions,
      data.commitments,
      data.commitmentPayments,
    ]
  );

  const activeEntry = useMemo(() => {
    if (statements.length === 0) return null;
    return statements.find((s) => s.card.id === selectedCardId) ?? statements[0];
  }, [statements, selectedCardId]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      name: '',
      bank: '',
      limit: '',
      initialUsed: '0',
      cutOffDay: '15',
      paymentDueDay: '5',
      network: 'Visa',
      last4Digits: '',
      color: '#1E293B',
    });
    setModalOpen(true);
  };

  const openEditModal = (card: CreditCard) => {
    setEditing(card);
    setForm({
      name: card.name,
      bank: card.bank || '',
      limit: centsToInputString(card.limitCents),
      initialUsed: centsToInputString(card.initialUsedBalanceCents),
      cutOffDay: String(card.cutOffDay),
      paymentDueDay: String(card.paymentDueDay),
      network: card.network || 'Visa',
      last4Digits: card.last4Digits || '',
      color: card.color || '#1E293B',
    });
    setModalOpen(true);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: CreditCardInput = {
      name: form.name.trim(),
      bank: form.bank.trim() || null,
      limitCents: Math.max(0, parseCurrencyToCents(form.limit)),
      initialUsedBalanceCents: Math.max(0, parseCurrencyToCents(form.initialUsed)),
      cutOffDay: Math.min(31, Math.max(1, parseInt(form.cutOffDay, 10) || 15)),
      paymentDueDay: Math.min(31, Math.max(1, parseInt(form.paymentDueDay, 10) || 5)),
      usualPaymentDay: editing?.usualPaymentDay ?? null,
      network: form.network.trim() || null,
      last4Digits: form.last4Digits.replace(/\D/g, '').slice(0, 4) || null,
      color: form.color || '#1E293B',
      isActive: editing?.isActive ?? true,
    };
    if (editing) await updateCreditCard(editing.id, payload);
    else await createCreditCard(payload);
    setModalOpen(false);
  };

  const handleDelete = async (card: CreditCard) => {
    await deleteCreditCard(card.id);
    if (selectedCardId === card.id) setSelectedCardId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Ciclo activo: <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">{cycleKey}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Nueva tarjeta
        </button>
      </div>

      {statements.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center">
          <CardIcon className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-semibold">Sin tarjetas registradas</h2>
          <p className="mt-1 text-xs text-zinc-500 max-w-sm mx-auto">
            Agrega tus tarjetas con día de corte y fecha de pago para calcular automáticamente cada estado de cuenta y
            el pago para no generar intereses.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar primera tarjeta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cards Selector Column — Compact Virtual Cards */}
          <div className="lg:col-span-4 space-y-3.5">
            {statements.map(({ card, statement }) => {
              const selected = activeEntry?.card.id === card.id;
              const theme = resolveBankTheme(card);
              const alertStatus = getLowAvailableStatus(
                card.limitCents,
                statement.availableCreditCents,
                statement.utilizationPercent,
                statement.isBeforeOpening
              );
              const isLow = alertStatus !== 'none';
              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedCardId(card.id);
                    }
                  }}
                  className={`rounded-2xl border overflow-hidden cursor-pointer transition-all bg-white dark:bg-zinc-900 ${
                    selected
                      ? 'border-teal-600/70 dark:border-teal-400/60 ring-2 ring-teal-500/15'
                      : isLow
                        ? 'border-amber-300/80 dark:border-amber-500/40 hover:border-amber-400 dark:hover:border-amber-500/60'
                        : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  {/* Virtual Card Face */}
                  <div className={`relative px-4 pt-3.5 pb-3.5 text-white ${theme.gradientClass}`}>
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 bg-gradient-to-tr ${theme.glintClass}`}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <IssuerMark theme={theme} />
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <NetworkBadge network={card.network} compact />
                        <button
                          type="button"
                          onClick={() => openEditModal(card)}
                          aria-label="Editar tarjeta"
                          className="ml-1 p-1 rounded-md text-white/65 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(card)}
                          aria-label="Eliminar tarjeta"
                          className="p-1 rounded-md text-white/65 hover:text-rose-200 hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="relative mt-3 flex items-center gap-2.5">
                      <CardChipSvg className="w-7 h-5 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold leading-tight text-white truncate">
                          {card.name}
                        </p>
                        <p className="font-mono text-[11px] tracking-[0.14em] text-white/80 tabular-nums">
                          •••• {card.last4Digits || '----'}
                        </p>
                      </div>
                    </div>

                    <div className="relative mt-3 flex items-end justify-between gap-2">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-white/70">Pago del ciclo</p>
                        <p className="font-display text-lg font-semibold leading-tight text-white tabular-nums">
                          <MoneyText cents={statement.statementBalanceCents} />
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-medium tabular-nums ${
                          alertStatus === 'exhausted'
                            ? 'text-rose-200'
                            : alertStatus === 'low'
                              ? 'text-amber-200'
                              : 'text-white/85'
                        }`}
                      >
                        {statement.utilizationPercent}% uso
                      </span>
                    </div>
                  </div>

                  {/* Compact Limit, Available & Utilization Strip */}
                  <div className="px-4 py-3 space-y-2 bg-white dark:bg-zinc-900">
                    <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          alertStatus === 'exhausted'
                            ? 'bg-red-500'
                            : alertStatus === 'low' || statement.utilizationPercent >= 60
                              ? 'bg-amber-500'
                              : 'bg-teal-600 dark:bg-teal-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, statement.utilizationPercent))}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <div className="min-w-0">
                        <span className="text-zinc-500 dark:text-zinc-400">Disponible </span>
                        <MoneyText
                          cents={statement.availableCreditCents}
                          className={`font-semibold tabular-nums ${
                            alertStatus === 'exhausted'
                              ? 'text-red-600 dark:text-red-400'
                              : alertStatus === 'low'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        />
                      </div>
                      <div className="shrink-0">
                        <span className="text-zinc-500 dark:text-zinc-400">Límite </span>
                        <MoneyText
                          cents={card.limitCents}
                          className="font-medium tabular-nums text-zinc-700 dark:text-zinc-300"
                        />
                      </div>
                    </div>

                    {isLow && (
                      <div
                        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${
                          alertStatus === 'exhausted'
                            ? 'bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                            : 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>
                          {alertStatus === 'exhausted'
                            ? 'Disponible agotado en este ciclo'
                            : 'Disponible bajo · cerca del límite'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Statement Detail */}
          {activeEntry && (
            <div className="lg:col-span-8 space-y-6">
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6">
                {(() => {
                  const headerTheme = resolveBankTheme(activeEntry.card);
                  const headerAlert = getLowAvailableStatus(
                    activeEntry.card.limitCents,
                    activeEntry.statement.availableCreditCents,
                    activeEntry.statement.utilizationPercent,
                    activeEntry.statement.isBeforeOpening
                  );
                  return (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
                        <div className="flex items-center gap-4 min-w-0">
                          <div
                            className={`relative hidden sm:flex flex-col justify-between w-40 h-24 shrink-0 rounded-xl p-3 text-white overflow-hidden shadow-sm ${headerTheme.gradientClass}`}
                          >
                            <div
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-0 bg-gradient-to-tr ${headerTheme.glintClass}`}
                            />
                            <div className="relative flex items-center justify-between gap-1">
                              <IssuerMark theme={headerTheme} />
                              <NetworkBadge network={activeEntry.card.network} compact />
                            </div>
                            <div className="relative flex items-center justify-between gap-2">
                              <CardChipSvg className="w-6 h-4 shrink-0" />
                              <span className="font-mono text-[11px] tracking-[0.12em] text-white/90 tabular-nums">
                                •••• {activeEntry.card.last4Digits || '----'}
                              </span>
                            </div>
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-display text-xl font-semibold truncate">
                                {activeEntry.card.name}
                              </h2>
                              <span className="sm:hidden font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                                •••• {activeEntry.card.last4Digits || '----'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                              Periodo {formatDateDMY(activeEntry.statement.periodStart)} –{' '}
                              {formatDateDMY(activeEntry.statement.periodEnd)} · Corte día{' '}
                              {activeEntry.card.cutOffDay} · Vence{' '}
                              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                {formatDateDMY(activeEntry.statement.dueDate)}
                              </span>
                            </p>
                            <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Límite:{' '}
                                <MoneyText
                                  cents={activeEntry.card.limitCents}
                                  className="font-medium text-zinc-800 dark:text-zinc-200 tabular-nums"
                                />
                              </span>
                              <span>·</span>
                              <span
                                className={`font-mono tabular-nums ${
                                  headerAlert === 'exhausted'
                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                    : headerAlert === 'low'
                                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                      : 'text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                {activeEntry.statement.utilizationPercent}% uso
                              </span>
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            openQuickCreate({
                              type: 'pago_tarjeta',
                              creditCardId: activeEntry.card.id,
                              creditCardCycleKey: cycleKey,
                              amountCents: activeEntry.statement.statementBalanceCents,
                              concept: `Pago ${activeEntry.card.name} (${cycleKey})`,
                              date: getTodayISO(),
                              paymentMethod: 'transferencia',
                            })
                          }
                          className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Registrar abono
                        </button>
                      </div>

                      {activeEntry.statement.isBeforeOpening && (
                        <p className="mt-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                          Mes anterior a la fecha de apertura efectiva: la deuda y el saldo inicial se muestran en $0.00 sin
                          arrastrar movimientos futuros.
                        </p>
                      )}

                      {headerAlert !== 'none' && (
                        <div
                          className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                            headerAlert === 'exhausted'
                              ? 'border-red-500/30 bg-red-50/70 dark:bg-red-950/25 text-red-700 dark:text-red-300'
                              : 'border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {headerAlert === 'exhausted'
                              ? `Has alcanzado el límite de esta tarjeta (${activeEntry.statement.utilizationPercent}% de uso).`
                              : `Disponible bajo: utilizas ${activeEntry.statement.utilizationPercent}% del límite de esta tarjeta.`}
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-zinc-200 dark:border-zinc-800">
                        <div>
                          <p className="text-xs text-zinc-500">Pago sin intereses</p>
                          <p className="mt-1 font-display text-lg font-semibold text-teal-700 dark:text-teal-400">
                            <MoneyText cents={activeEntry.statement.statementBalanceCents} />
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-zinc-500">Deuda del ciclo</p>
                          <p className="mt-1 font-display text-lg font-semibold">
                            <MoneyText cents={activeEntry.statement.totalDebtCents} />
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-zinc-500">Abonos aplicados</p>
                          <p className="mt-1 font-display text-lg font-semibold text-teal-700 dark:text-teal-400">
                            <MoneyText cents={activeEntry.statement.paymentsAppliedCents} />
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-zinc-500">Disponible</p>
                          <p
                            className={`mt-1 font-display text-lg font-semibold ${
                              headerAlert === 'exhausted'
                                ? 'text-red-600 dark:text-red-400'
                                : headerAlert === 'low'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : ''
                            }`}
                          >
                            <MoneyText cents={activeEntry.statement.availableCreditCents} />
                          </p>
                          <p className="text-[11px] text-zinc-500 tabular-nums">
                            de <MoneyText cents={activeEntry.card.limitCents} />
                          </p>
                        </div>
                      </div>
                    </>
                  );
                })()}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 text-xs">
                  <div>
                    <span className="text-zinc-500">Saldo previo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.previousBalanceCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Compras del ciclo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.purchasesCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Cuotas del ciclo:</span>{' '}
                    <MoneyText cents={activeEntry.statement.installmentsCents} className="font-medium" />
                  </div>
                  <div>
                    <span className="text-zinc-500">Compromisos TDC:</span>{' '}
                    <MoneyText
                      cents={activeEntry.statement.projectedChargesCents ?? 0}
                      className="font-medium text-indigo-600 dark:text-indigo-400"
                    />
                  </div>
                </div>

                {!activeEntry.statement.isBeforeOpening &&
                  (activeEntry.statement.unpaidPreviousRemainderCents ?? 0) > 0 && (
                    <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                      El ciclo anterior ({activeEntry.statement.previousCycleKey}) registra un abono parcial con{' '}
                      <MoneyText
                        cents={activeEntry.statement.unpaidPreviousRemainderCents ?? 0}
                        className="font-semibold"
                      />{' '}
                      pendientes; se proyecta en la fecha de pago de ese ciclo para evitar doble conteo aquí.
                    </p>
                  )}
              </section>

              {/* Cycle Transactions & Projected TDC Commitments */}
              <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold">Movimientos y compromisos del ciclo</h3>
                  <button
                    type="button"
                    onClick={() =>
                      openQuickCreate({
                        type: 'gasto',
                        paymentMethod: 'tarjeta_credito',
                        creditCardId: activeEntry.card.id,
                        creditCardCycleKey: cycleKey,
                      })
                    }
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    + Agregar compra
                  </button>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {[
                    ...activeEntry.statement.cycleTransactions,
                    ...activeEntry.statement.paymentTransactions,
                  ].length === 0 && (activeEntry.statement.projectedCharges?.length ?? 0) === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      Sin movimientos ni compromisos proyectados en este ciclo ({cycleKey}).
                    </p>
                  ) : (
                    <>
                      {[...activeEntry.statement.cycleTransactions, ...activeEntry.statement.paymentTransactions]
                        .sort((a, b) => (b.date > a.date ? 1 : -1))
                        .map((tx) => {
                          const isPayment = tx.type === 'pago_tarjeta' || tx.type === 'ingreso';
                          return (
                            <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                              <div className="min-w-0">
                                <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{tx.concept}</p>
                                <p className="text-zinc-500 dark:text-zinc-400">
                                  {formatDateDMY(tx.date)} ·{' '}
                                  {tx.type === 'pago_tarjeta'
                                    ? 'Pago aplicado (resta saldo)'
                                    : tx.type === 'ingreso'
                                      ? 'Reembolso / crédito (resta saldo)'
                                      : tx.type === 'cuota_tarjeta'
                                        ? 'Cuota registrada'
                                        : 'Compra'}
                                  {tx.status === 'planificado' ? ' · Planificado' : ' · Realizado'}
                                </p>
                              </div>
                              <MoneyText
                                cents={isPayment ? -tx.amountCents : tx.amountCents}
                                showSign={isPayment}
                                className={`font-semibold shrink-0 ${
                                  isPayment ? 'text-teal-700 dark:text-teal-400' : 'text-zinc-900 dark:text-zinc-100'
                                }`}
                              />
                            </div>
                          );
                        })}

                      {(activeEntry.statement.projectedCharges ?? []).map((item) => (
                        <div
                          key={`${item.commitmentId}-${item.periodMonth}`}
                          className="px-5 py-3 flex items-center justify-between gap-4 text-xs bg-indigo-50/30 dark:bg-indigo-950/15"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{item.title}</p>
                            <p className="text-indigo-600 dark:text-indigo-400">
                              {formatDateDMY(item.dueDate)} · Proyectado · compromiso TDC
                              {item.installmentNumber && item.totalInstallments
                                ? ` · Cuota ${item.installmentNumber}/${item.totalInstallments}`
                                : ''}
                            </p>
                          </div>
                          <MoneyText
                            cents={item.amountCents}
                            className="font-semibold shrink-0 text-indigo-700 dark:text-indigo-300"
                          />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </section>

              {!activeEntry.statement.isBeforeOpening &&
                (activeEntry.statement.outOfCycleTransactions?.length ?? 0) > 0 && (() => {
                  const outOfCycleItems = activeEntry.statement.outOfCycleTransactions ?? [];
                  const outOfCycleKey = `${activeEntry.card.id}:${cycleKey}`;
                  const isOutOfCycleExpanded = expandedOutOfCycleKey === outOfCycleKey;
                  return (
                    <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={isOutOfCycleExpanded}
                        onClick={() =>
                          setExpandedOutOfCycleKey((prev) =>
                            prev === outOfCycleKey ? null : outOfCycleKey
                          )
                        }
                        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors cursor-pointer"
                      >
                        <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          Fuera de este ciclo / próximos cortes
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <MoneyText
                            cents={activeEntry.statement.outOfCycleChargesCents ?? 0}
                            className="text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-200"
                          />
                          <ChevronDown
                            className={`w-4 h-4 text-zinc-400 transition-transform ${
                              isOutOfCycleExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </span>
                      </button>

                      {isOutOfCycleExpanded && (
                        <div className="border-t border-zinc-200 dark:border-zinc-800">
                          <p className="px-5 py-2.5 text-[11px] text-zinc-500 dark:text-zinc-400 border-b border-zinc-100 dark:border-zinc-800/70">
                            Estos cargos pertenecen a otro corte y no suman al saldo de {cycleKey}.
                          </p>
                          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                            {outOfCycleItems.map(({ transaction: tx, targetCycleKey }) => {
                              const isCredit = tx.type === 'ingreso' || tx.type === 'pago_tarjeta';
                              const txDate =
                                tx.status === 'realizado'
                                  ? tx.realDate || tx.date
                                  : tx.expectedDate || tx.date;
                              return (
                                <div
                                  key={tx.id}
                                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs opacity-80"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                      {tx.concept}
                                    </p>
                                    <p className="text-zinc-500 dark:text-zinc-400">
                                      {formatDateDMY(txDate)} · Ciclo {targetCycleKey}
                                      {tx.type === 'cuota_tarjeta'
                                        ? ' · Cuota'
                                        : isCredit
                                          ? ' · Abono'
                                          : ' · Compra'}
                                      {tx.status === 'planificado' ? ' · Planificado' : ' · Realizado'}
                                    </p>
                                  </div>
                                  <MoneyText
                                    cents={isCredit ? -tx.amountCents : tx.amountCents}
                                    showSign={isCredit}
                                    className="font-medium shrink-0 text-zinc-600 dark:text-zinc-300"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </section>
                  );
                })()}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Credit Card Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar tarjeta' : 'Nueva tarjeta de crédito'}
        subtitle="Define el límite, día de corte y día límite de pago."
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre de la tarjeta</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Visa Platinum"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Banco emisor</label>
              <input
                value={form.bank}
                onChange={(e) => setForm({ ...form, bank: e.target.value })}
                placeholder="Opcional"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Límite de crédito (USD)</label>
              <input
                required
                inputMode="decimal"
                value={form.limit}
                onChange={(e) => setForm({ ...form, limit: e.target.value })}
                placeholder="2000.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Saldo utilizado inicial (USD)</label>
              <input
                inputMode="decimal"
                value={form.initialUsed}
                onChange={(e) => setForm({ ...form, initialUsed: e.target.value })}
                placeholder="0.00"
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className={LABEL_CLASS}>Día de corte</label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={form.cutOffDay}
                onChange={(e) => setForm({ ...form, cutOffDay: e.target.value })}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Día de pago</label>
              <input
                type="number"
                min={1}
                max={31}
                required
                value={form.paymentDueDay}
                onChange={(e) => setForm({ ...form, paymentDueDay: e.target.value })}
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Red</label>
              <select
                value={form.network}
                onChange={(e) => setForm({ ...form, network: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="Visa">Visa</option>
                <option value="Mastercard">Mastercard</option>
                <option value="American Express">Amex</option>
                <option value="Otra">Otra</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Últimos 4</label>
              <input
                maxLength={4}
                value={form.last4Digits}
                onChange={(e) => setForm({ ...form, last4Digits: e.target.value.replace(/\D/g, '') })}
                placeholder="4242"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              {editing ? 'Guardar cambios' : 'Crear tarjeta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
