/**
 * Utilidades puras de fechas en formato ISO local (YYYY-MM-DD) y visualización DD/MM/YYYY.
 * Evita desplazamientos de zona horaria (UTC vs local).
 */

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toISODate(year: number, month: number, day: number): string {
  const lastDay = daysInMonth(year, month);
  const clampedDay = Math.max(1, Math.min(lastDay, day));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function parseISODate(dateStr: string): { year: number; month: number; day: number } {
  const clean = (dateStr || '').slice(0, 10);
  const parts = clean.split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    const today = getTodayISO().split('-').map((p) => parseInt(p, 10));
    return { year: today[0], month: today[1], day: today[2] };
  }
  return { year: parts[0], month: parts[1], day: parts[2] };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function formatDateDMY(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function formatShortDM(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const [, m, d] = clean.split('-');
  if (!m || !d) return dateStr;
  return `${d}/${m}`;
}

export function cycleKeyFromYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function parseCycleKey(key: string): { year: number; month: number } {
  const [y, m] = (key || '').split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    const today = parseISODate(getTodayISO());
    return { year: today.year, month: today.month };
  }
  return { year: y, month: m };
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: (total % 12 + 12) % 12 + 1,
  };
}

export function addDaysISO(dateStr: string, delta: number): string {
  const { year, month, day } = parseISODate(dateStr);
  const dt = new Date(year, month - 1, day + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function compareISO(a: string, b: string): number {
  const ca = a.slice(0, 10);
  const cb = b.slice(0, 10);
  if (ca < cb) return -1;
  if (ca > cb) return 1;
  return 0;
}

export function isSameMonth(dateStr: string, year: number, month: number): boolean {
  const prefix = cycleKeyFromYearMonth(year, month);
  return dateStr.slice(0, 7) === prefix;
}
