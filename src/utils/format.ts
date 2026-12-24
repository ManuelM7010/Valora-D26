/**
 * Utilidades de formateo y conversión monetaria estricta en enteros (centavos).
 * El motor y la base de datos jamás operan con decimales flotantes.
 */

export function formatMoney(
  cents: number,
  options?: {
    symbol?: string;
    showSign?: boolean;
    compact?: boolean;
  }
): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  const symbol = options?.symbol ?? '$';
  const negative = safeCents < 0;
  const absCents = Math.abs(safeCents);

  if (options?.compact && absCents >= 100_000) {
    const dollars = absCents / 100;
    const formatted =
      dollars >= 1_000_000
        ? `${(dollars / 1_000_000).toFixed(1)}M`
        : `${(dollars / 1_000).toFixed(dollars >= 10_000 ? 0 : 1)}k`;
    const prefix = negative ? '-' : options?.showSign && safeCents > 0 ? '+' : '';
    return `${prefix}${symbol}${formatted}`;
  }

  const whole = Math.floor(absCents / 100);
  const fraction = String(absCents % 100).padStart(2, '0');
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const prefix = negative ? '-' : options?.showSign && safeCents > 0 ? '+' : '';
  return `${prefix}${symbol}${wholeFormatted}.${fraction}`;
}

/**
 * Convierte una entrada de texto decimal (ej. "1,234.56" o "1234,56" o "-15.5")
 * directamente a un entero seguro en centavos sin errores de punto flotante IEEE-754.
 */
export function parseCurrencyToCents(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return 0;
    return Math.round(input * 100);
  }
  const cleaned = input.trim().replace(/\s+/g, '').replace(/\$/g, '');
  if (!cleaned) return 0;

  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');

  // Determinar separador decimal según última aparición de ',' o '.'
  const lastComma = unsigned.lastIndexOf(',');
  const lastDot = unsigned.lastIndexOf('.');
  let normalized = unsigned;

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = unsigned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = unsigned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const decimals = unsigned.length - lastComma - 1;
    normalized = decimals === 3 ? unsigned.replace(/,/g, '') : unsigned.replace(',', '.');
  } else {
    normalized = unsigned;
  }

  if (!/^\d*(\.\d*)?$/.test(normalized)) return 0;

  const [wholePart = '0', fracPart = ''] = normalized.split('.');
  const whole = parseInt(wholePart || '0', 10);
  const paddedFrac = (fracPart + '000').slice(0, 3);
  const fracTwo = parseInt(paddedFrac.slice(0, 2), 10);
  const roundDigit = parseInt(paddedFrac[2], 10);
  const total = whole * 100 + fracTwo + (roundDigit >= 5 ? 1 : 0);

  return isNegative ? -total : total;
}

/**
 * Convierte centavos enteros a cadena editable para inputs (ej. 1250 -> "12.50").
 */
export function centsToInputString(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return '';
  const rounded = Math.round(cents);
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  return `${negative ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Asegura que un valor leído de BD o importación sea un entero seguro.
 */
export function toSafeInt(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return fallback;
}

export function formatPercent(part: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

export function monthLabelEs(year: number, month: number): string {
  const names = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  return `${names[Math.max(0, Math.min(11, month - 1))]} ${year}`;
}

export function monthShortEs(month: number): string {
  const names = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return names[Math.max(0, Math.min(11, month - 1))];
}
