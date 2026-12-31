import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CreditCard as CardIcon,
  Check,
  ChevronDown,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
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

const AUTO_CARD_COLOR = '#1E293B';

type CardColorPreset = {
  id: string;
  label: string;
  hex: string;
  gradientClass: string;
  accentDotClass: string;
  glintClass: string;
  isLight?: boolean;
};

const CARD_COLOR_PRESETS: CardColorPreset[] = [
  {
    id: 'azul',
    label: 'Azul',
    hex: '#154A9E',
    gradientClass: 'bg-gradient-to-br from-[#0B2D6B] via-[#154A9E] to-[#071836]',
    accentDotClass: 'bg-sky-300/80',
    glintClass: 'from-sky-200/20 via-white/5 to-transparent',
  },
  {
    id: 'dorado',
    label: 'Dorado',
    hex: '#B8860B',
    gradientClass: 'bg-gradient-to-br from-[#8A6110] via-[#D4A438] to-[#593B07]',
    accentDotClass: 'bg-amber-100/90',
    glintClass: 'from-amber-100/30 via-white/10 to-transparent',
  },
  {
    id: 'negra',
    label: 'Negra',
    hex: '#111827',
    gradientClass: 'bg-gradient-to-br from-[#2E2E33] via-[#0F0F12] to-[#000000]',
    accentDotClass: 'bg-zinc-300/80',
    glintClass: 'from-white/16 via-white/4 to-transparent',
  },
  {
    id: 'blanca',
    label: 'Blanca',
    hex: '#F4F4F5',
    gradientClass: 'bg-gradient-to-br from-[#FFFFFF] via-[#F4F4F5] to-[#DFDFE4]',
    accentDotClass: 'bg-zinc-700/70',
    glintClass: 'from-white/80 via-white/25 to-zinc-300/20',
    isLight: true,
  },
  {
    id: 'gris',
    label: 'Gris',
    hex: '#52525B',
    gradientClass: 'bg-gradient-to-br from-[#7A7A85] via-[#52525B] to-[#27272A]',
    accentDotClass: 'bg-zinc-200/80',
    glintClass: 'from-white/20 via-white/6 to-transparent',
  },
  {
    id: 'roja',
    label: 'Roja',
    hex: '#B91C2C',
    gradientClass: 'bg-gradient-to-br from-[#8F1120] via-[#C81E32] to-[#3B0A14]',
    accentDotClass: 'bg-rose-200/85',
    glintClass: 'from-rose-100/20 via-white/5 to-transparent',
  },
  {
    id: 'esmeralda',
    label: 'Esmeralda',
    hex: '#047857',
    gradientClass: 'bg-gradient-to-br from-[#065F46] via-[#059669] to-[#022C22]',
    accentDotClass: 'bg-emerald-200/85',
    glintClass: 'from-emerald-100/22 via-white/5 to-transparent',
  },
  {
    id: 'violeta',
    label: 'Violeta',
    hex: '#6D28D9',
    gradientClass: 'bg-gradient-to-br from-[#4C1D95] via-[#7C3AED] to-[#2E1065]',
    accentDotClass: 'bg-violet-200/85',
    glintClass: 'from-violet-100/22 via-white/5 to-transparent',
  },
  {
    id: 'turquesa',
    label: 'Turquesa',
    hex: '#0F766E',
    gradientClass: 'bg-gradient-to-br from-[#115E59] via-[#0D9488] to-[#042F2E]',
    accentDotClass: 'bg-teal-200/85',
    glintClass: 'from-teal-100/22 via-white/5 to-transparent',
  },
  {
    id: 'cobre',
    label: 'Cobre',
    hex: '#9A3412',
    gradientClass: 'bg-gradient-to-br from-[#7C2D12] via-[#C2410C] to-[#431407]',
    accentDotClass: 'bg-orange-200/85',
    glintClass: 'from-orange-100/24 via-white/5 to-transparent',
  },
  {
    id: 'marino',
    label: 'Azul marino',
    hex: '#0A1A3F',
    gradientClass: 'bg-gradient-to-br from-[#132C5E] via-[#0B1D42] to-[#050C1F]',
    accentDotClass: 'bg-sky-200/80',
    glintClass: 'from-sky-300/18 via-white/5 to-transparent',
  },
  {
    id: 'gris-rosa',
    label: 'Gris-rosa',
    hex: '#8B6B72',
    gradientClass: 'bg-gradient-to-br from-[#AE9298] via-[#84666E] to-[#4F3B41]',
    accentDotClass: 'bg-rose-100/90',
    glintClass: 'from-rose-100/26 via-white/10 to-transparent',
  },
  {
    id: 'vino',
    label: 'Vino',
    hex: '#6B1D3B',
    gradientClass: 'bg-gradient-to-br from-[#881F47] via-[#5F1632] to-[#2B0816]',
    accentDotClass: 'bg-rose-200/85',
    glintClass: 'from-rose-200/18 via-white/5 to-transparent',
  },
  {
    id: 'plata',
    label: 'Plata',
    hex: '#D4D4D8',
    gradientClass: 'bg-gradient-to-br from-[#E4E4E7] via-[#D4D4D8] to-[#A1A1AA]',
    accentDotClass: 'bg-zinc-700/75',
    glintClass: 'from-white/65 via-white/20 to-zinc-400/25',
    isLight: true,
  },
];

const CARD_NETWORK_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Visa', label: 'Visa' },
  { value: 'Mastercard', label: 'Mastercard' },
  { value: 'American Express', label: 'Amex' },
  { value: 'Otra', label: 'Otra' },
];

function normalizeNetworkValue(raw: string | null | undefined): string {
  const clean = (raw ?? '').trim().toLowerCase();
  if (clean.includes('visa')) return 'Visa';
  if (clean.includes('master')) return 'Mastercard';
  if (clean.includes('amex') || clean.includes('american')) return 'American Express';
  return clean ? 'Otra' : 'Visa';
}

type CardVisualTheme = {
  issuerLabel: string;
  gradientClass: string;
  accentDotClass: string;
  glintClass: string;
  isLight: boolean;
};

function findColorPreset(color: string | null | undefined): CardColorPreset | null {
  if (!color) return null;
  const upper = color.trim().toUpperCase();
  return CARD_COLOR_PRESETS.find((p) => p.hex.toUpperCase() === upper) ?? null;
}

function resolveCardTheme(card: { name: string; bank: string | null; color?: string | null }): CardVisualTheme {
  const haystack = `${card.bank ?? ''} ${card.name ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let defaultIssuer = card.bank?.trim() || 'Crédito';
  let bankPreset = CARD_COLOR_PRESETS[2]; // Negra/grafito neutro fallback
  if (haystack.includes('bac') || haystack.includes('credomatic')) {
    defaultIssuer = card.bank?.trim() || 'BAC';
    bankPreset = CARD_COLOR_PRESETS.find((p) => p.id === 'roja')!;
  } else if (haystack.includes('cuscatlan')) {
    defaultIssuer = card.bank?.trim() || 'Cuscatlán';
    bankPreset = CARD_COLOR_PRESETS.find((p) => p.id === 'azul')!;
  } else if (haystack.includes('promerica') || /\bpm\b/.test(haystack)) {
    defaultIssuer = card.bank?.trim() || 'Promerica';
    bankPreset = CARD_COLOR_PRESETS.find((p) => p.id === 'esmeralda')!;
  }

  const normalizedColor = (card.color ?? '').trim().toUpperCase();
  const explicitPreset =
    normalizedColor && normalizedColor !== AUTO_CARD_COLOR ? findColorPreset(normalizedColor) : null;

  if (explicitPreset) {
    return {
      issuerLabel: defaultIssuer,
      gradientClass: explicitPreset.gradientClass,
      accentDotClass: explicitPreset.accentDotClass,
      glintClass: explicitPreset.glintClass,
      isLight: Boolean(explicitPreset.isLight),
    };
  }

  if (normalizedColor && normalizedColor !== AUTO_CARD_COLOR) {
    return {
      issuerLabel: defaultIssuer,
      gradientClass: 'bg-gradient-to-br from-zinc-700 via-zinc-800 to-zinc-950',
      accentDotClass: 'bg-zinc-300/70',
      glintClass: 'from-white/15 via-white/5 to-transparent',
      isLight: false,
    };
  }

  return {
    issuerLabel: defaultIssuer,
    gradientClass: bankPreset.gradientClass,
    accentDotClass: bankPreset.accentDotClass,
    glintClass: bankPreset.glintClass,
    isLight: Boolean(bankPreset.isLight),
  };
}

const CardChipSvg: React.FC<{ className?: string }> = ({ className = 'w-7 h-5' }) => {
  const gradientId = React.useId();
  return (
    <svg viewBox="0 0 36 26" fill="none" aria-hidden="true" className={className}>
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="24.5"
        rx="4.5"
        fill={`url(#${gradientId})`}
        stroke="rgba(160,128,58,0.55)"
        strokeWidth="1"
      />
      <path
        d="M0.75 9.5H12.5M0.75 16.5H12.5M23.5 9.5H35.25M23.5 16.5H35.25M12.5 0.75V25.25M23.5 0.75V25.25M12.5 13H23.5"
        stroke="rgba(82,58,18,0.5)"
        strokeWidth="1"
      />
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7E7B8" />
          <stop offset="50%" stopColor="#D7B56D" />
          <stop offset="100%" stopColor="#B68B3C" />
        </linearGradient>
      </defs>
    </svg>
  );
};

const NetworkBadge: React.FC<{
  network: string | null;
  compact?: boolean;
  isLight?: boolean;
  showWordmark?: boolean;
}> = ({ network, compact = false, isLight = false, showWordmark = false }) => {
  const normalized = (network ?? '').trim().toLowerCase();

  if (normalized.includes('visa')) {
    return (
      <svg
        viewBox="0 0 58 18"
        aria-label="Visa"
        className={compact ? 'h-3.5 w-auto' : 'h-4.5 w-auto'}
      >
        <text
          x="56"
          y="15"
          textAnchor="end"
          fill={isLight ? '#1434CB' : '#FFFFFF'}
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          fontSize="16"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.6"
        >
          VISA
        </text>
      </svg>
    );
  }

  if (normalized.includes('master')) {
    const clipId = isLight ? 'mc-light' : 'mc-dark';
    return (
      <span className="inline-flex flex-col items-center leading-none">
        <svg
          viewBox="0 0 36 22"
          aria-label="Mastercard"
          className={compact ? 'h-4 w-auto' : 'h-5 w-auto'}
        >
          <circle cx="13" cy="11" r="8" fill="#EB001B" />
          <circle cx="23" cy="11" r="8" fill="#F79E1B" />
          <path
            d="M18 4.76A8 8 0 0 1 18 17.24A8 8 0 0 1 18 4.76Z"
            fill="#FF5F00"
            data-clip={clipId}
          />
        </svg>
        {showWordmark && (
          <span
            className={`text-[7px] font-semibold tracking-tight ${
              isLight ? 'text-zinc-700' : 'text-white/85'
            }`}
          >
            mastercard
          </span>
        )}
      </span>
    );
  }

  if (normalized.includes('amex') || normalized.includes('american')) {
    return (
      <svg
        viewBox="0 0 42 22"
        aria-label="American Express"
        className={compact ? 'h-4 w-auto' : 'h-5 w-auto'}
      >
        <rect
          x="0.75"
          y="0.75"
          width="40.5"
          height="20.5"
          rx="3"
          fill="#006FCF"
          stroke={isLight ? 'rgba(0,111,207,0.35)' : 'rgba(255,255,255,0.45)'}
          strokeWidth="1"
        />
        <text
          x="21"
          y="10.2"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fontSize="6.4"
          fontWeight="800"
          letterSpacing="0.4"
        >
          AMERICAN
        </text>
        <text
          x="21"
          y="17.2"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="ui-sans-serif, system-ui, sans-serif"
          fontSize="6.4"
          fontWeight="800"
          letterSpacing="0.6"
        >
          EXPRESS
        </text>
      </svg>
    );
  }

  return (
    <span
      className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
        isLight ? 'text-zinc-600' : 'text-white/80'
      }`}
    >
      {network?.trim() || 'TDC'}
    </span>
  );
};

const IssuerMark: React.FC<{ theme: CardVisualTheme }> = ({ theme }) => (
  <span className="inline-flex items-center gap-1.5 min-w-0">
    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${theme.accentDotClass}`} aria-hidden="true" />
    <span
      className={`text-[10px] font-semibold uppercase tracking-[0.12em] truncate ${
        theme.isLight ? 'text-zinc-700' : 'text-white/90'
      }`}
    >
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
      color: AUTO_CARD_COLOR,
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
      network: normalizeNetworkValue(card.network),
      last4Digits: card.last4Digits || '',
      color: card.color || AUTO_CARD_COLOR,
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
      color: form.color || AUTO_CARD_COLOR,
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
              const theme = resolveCardTheme(card);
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
                  <div
                    className={`relative px-4 pt-3.5 pb-3.5 ${theme.gradientClass} ${
                      theme.isLight ? 'text-zinc-900 border-b border-zinc-200/80' : 'text-white'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 bg-gradient-to-tr ${theme.glintClass}`}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <IssuerMark theme={theme} />
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <NetworkBadge network={card.network} compact isLight={theme.isLight} />
                        <button
                          type="button"
                          onClick={() => openEditModal(card)}
                          aria-label="Editar tarjeta"
                          className={`ml-1 p-1 rounded-md transition-colors cursor-pointer ${
                            theme.isLight
                              ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-900/5'
                              : 'text-white/65 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(card)}
                          aria-label="Eliminar tarjeta"
                          className={`p-1 rounded-md transition-colors cursor-pointer ${
                            theme.isLight
                              ? 'text-zinc-500 hover:text-red-600 hover:bg-red-500/10'
                              : 'text-white/65 hover:text-rose-200 hover:bg-white/10'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="relative mt-3 flex items-center gap-2.5">
                      <CardChipSvg className="w-7 h-5 shrink-0" />
                      <div className="min-w-0">
                        <p
                          className={`font-display text-sm font-semibold leading-tight truncate ${
                            theme.isLight ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          {card.name}
                        </p>
                        <p
                          className={`font-mono text-[11px] tracking-[0.14em] tabular-nums ${
                            theme.isLight ? 'text-zinc-600' : 'text-white/80'
                          }`}
                        >
                          •••• {card.last4Digits || '----'}
                        </p>
                      </div>
                    </div>

                    <div className="relative mt-3 flex items-end justify-between gap-2">
                      <div>
                        <p
                          className={`text-[10px] uppercase tracking-wider ${
                            theme.isLight ? 'text-zinc-500' : 'text-white/70'
                          }`}
                        >
                          Pago del ciclo
                        </p>
                        <p
                          className={`font-display text-lg font-semibold leading-tight tabular-nums ${
                            theme.isLight ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          <MoneyText cents={statement.statementBalanceCents} />
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-medium tabular-nums ${
                          alertStatus === 'exhausted'
                            ? theme.isLight
                              ? 'text-red-600'
                              : 'text-rose-200'
                            : alertStatus === 'low'
                              ? theme.isLight
                                ? 'text-amber-700'
                                : 'text-amber-200'
                              : theme.isLight
                                ? 'text-zinc-700'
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
                  const headerTheme = resolveCardTheme(activeEntry.card);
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
                            className={`relative hidden sm:flex flex-col justify-between w-44 h-[6.5rem] shrink-0 rounded-xl p-3 overflow-hidden shadow-sm ${
                              headerTheme.gradientClass
                            } ${
                              headerTheme.isLight
                                ? 'text-zinc-900 border border-zinc-200'
                                : 'text-white'
                            }`}
                          >
                            <div
                              aria-hidden="true"
                              className={`pointer-events-none absolute inset-0 bg-gradient-to-tr ${headerTheme.glintClass}`}
                            />
                            <div className="relative flex items-center justify-between gap-1.5">
                              <IssuerMark theme={headerTheme} />
                              <NetworkBadge
                                network={activeEntry.card.network}
                                compact
                                isLight={headerTheme.isLight}
                                showWordmark
                              />
                            </div>
                            <div className="relative flex items-center justify-between gap-2">
                              <CardChipSvg className="w-6 h-4 shrink-0" />
                              <span
                                className={`font-mono text-[11px] tracking-[0.12em] tabular-nums ${
                                  headerTheme.isLight ? 'text-zinc-700' : 'text-white/90'
                                }`}
                              >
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
          {/* Live Virtual Card Preview */}
          {(() => {
            const previewTheme = resolveCardTheme({
              name: form.name,
              bank: form.bank || null,
              color: form.color,
            });
            return (
              <div
                className={`relative rounded-2xl p-4 sm:p-5 overflow-hidden shadow-sm transition-all ${
                  previewTheme.gradientClass
                } ${
                  previewTheme.isLight ? 'text-zinc-900 border border-zinc-200' : 'text-white'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-tr ${previewTheme.glintClass}`}
                />
                <div className="relative flex items-center justify-between gap-3">
                  <IssuerMark theme={previewTheme} />
                  <NetworkBadge network={form.network} isLight={previewTheme.isLight} showWordmark />
                </div>
                <div className="relative mt-5 flex items-center gap-3">
                  <CardChipSvg className="w-8 h-6 shrink-0" />
                  <p
                    className={`font-mono text-sm tracking-[0.18em] tabular-nums ${
                      previewTheme.isLight ? 'text-zinc-700' : 'text-white/90'
                    }`}
                  >
                    •••• •••• •••• {form.last4Digits || '4242'}
                  </p>
                </div>
                <div className="relative mt-4 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className={`text-[10px] uppercase tracking-wider ${
                        previewTheme.isLight ? 'text-zinc-500' : 'text-white/65'
                      }`}
                    >
                      Tarjeta
                    </p>
                    <p
                      className={`font-display text-sm font-semibold truncate ${
                        previewTheme.isLight ? 'text-zinc-900' : 'text-white'
                      }`}
                    >
                      {form.name.trim() || 'Nombre de tu tarjeta'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`text-[10px] uppercase tracking-wider ${
                        previewTheme.isLight ? 'text-zinc-500' : 'text-white/65'
                      }`}
                    >
                      Corte / Pago
                    </p>
                    <p
                      className={`font-mono text-xs tabular-nums ${
                        previewTheme.isLight ? 'text-zinc-700' : 'text-white/85'
                      }`}
                    >
                      {form.cutOffDay || '15'} / {form.paymentDueDay || '5'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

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
                placeholder="BAC, Cuscatlán, Promerica..."
                className={INPUT_CLASS}
              />
            </div>
          </div>

          {/* Network / Logo Picker */}
          <div>
            <label className={LABEL_CLASS}>Franquicia / logo</label>
            <div className="grid grid-cols-4 gap-2">
              {CARD_NETWORK_OPTIONS.map((opt) => {
                const active = form.network === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setForm({ ...form, network: opt.value })}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 px-2 transition-all cursor-pointer ${
                      active
                        ? 'border-teal-600 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/30 ring-2 ring-teal-500/15'
                        : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 hover:border-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div
                      className={`h-6 flex items-center justify-center ${
                        opt.value === 'Visa'
                          ? 'px-1.5 rounded bg-zinc-900 dark:bg-transparent'
                          : ''
                      }`}
                    >
                      {opt.value === 'Otra' ? (
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                          TDC
                        </span>
                      ) : (
                        <NetworkBadge network={opt.value} compact />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-medium ${
                        active
                          ? 'text-teal-800 dark:text-teal-300'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gradient Color Palette */}
          <div>
            <label className={LABEL_CLASS}>Color y degradado de la tarjeta</label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, color: AUTO_CARD_COLOR })}
                className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer ${
                  form.color.toUpperCase() === AUTO_CARD_COLOR
                    ? 'border-teal-600 dark:border-teal-400 ring-2 ring-teal-500/15'
                    : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
                }`}
              >
                <span className="relative w-full h-7 rounded-lg bg-gradient-to-br from-[#8F1120] via-[#154A9E] to-[#065F46] flex items-center justify-center">
                  {form.color.toUpperCase() === AUTO_CARD_COLOR && (
                    <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                  )}
                </span>
                <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300">Auto</span>
              </button>

              {CARD_COLOR_PRESETS.map((preset) => {
                const active = form.color.toUpperCase() === preset.hex.toUpperCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setForm({ ...form, color: preset.hex })}
                    className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer ${
                      active
                        ? 'border-teal-600 dark:border-teal-400 ring-2 ring-teal-500/15'
                        : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <span
                      className={`relative w-full h-7 rounded-lg flex items-center justify-center ${
                        preset.gradientClass
                      } ${preset.isLight ? 'border border-zinc-300' : ''}`}
                    >
                      {active && (
                        <Check
                          className={`w-3.5 h-3.5 ${
                            preset.isLight ? 'text-zinc-900' : 'text-white drop-shadow'
                          }`}
                        />
                      )}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-700 dark:text-zinc-300">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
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

          <div className="grid grid-cols-3 gap-4">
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
