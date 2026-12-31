import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addMonths,
  compareISO,
  daysInMonth,
  formatDateDMY,
  getTodayISO,
  parseISODate,
  toISODate,
} from '../../utils/date';
import { monthLabelEs } from '../../utils/format';

export type DateFilterMode = 'none' | 'single' | 'range';

interface DateFilterCalendarProps {
  open: boolean;
  defaultYear: number;
  defaultMonth: number;
  mode: DateFilterMode;
  dateSingle: string;
  dateFrom: string;
  dateTo: string;
  activityDates?: Set<string>;
  onChange: (next: {
    mode: DateFilterMode;
    dateSingle: string;
    dateFrom: string;
    dateTo: string;
  }) => void;
  onClose: () => void;
}

const WEEKDAYS_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

export const DateFilterCalendar: React.FC<DateFilterCalendarProps> = ({
  open,
  defaultYear,
  defaultMonth,
  mode,
  dateSingle,
  dateFrom,
  dateTo,
  activityDates,
  onChange,
  onClose,
}) => {
  const todayIso = getTodayISO();

  const [viewYear, setViewYear] = useState(defaultYear);
  const [viewMonth, setViewMonth] = useState(defaultMonth);
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  // Al abrir el calendario o cambiar el mes filtrado en Movimientos, siempre parte de ese mes
  // (o del mes de la fecha elegida únicamente si ya hay una fecha activa dentro del popover).
  useEffect(() => {
    if (!open) {
      setHoverIso(null);
      return;
    }
    const anchor =
      mode === 'single' && dateSingle
        ? parseISODate(dateSingle)
        : mode === 'range' && dateFrom
          ? parseISODate(dateFrom)
          : null;
    if (anchor) {
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
    } else {
      setViewYear(defaultYear);
      setViewMonth(defaultMonth);
    }
  }, [open, defaultYear, defaultMonth]);

  const { leadingBlanks, days } = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const mondayOffset = (firstWeekday + 6) % 7; // 0=Mon..6=Sun
    const totalDays = daysInMonth(viewYear, viewMonth);
    const list: string[] = [];
    for (let d = 1; d <= totalDays; d++) {
      list.push(toISODate(viewYear, viewMonth, d));
    }
    return { leadingBlanks: mondayOffset, days: list };
  }, [viewYear, viewMonth]);

  const effectiveTab: 'single' | 'range' = mode === 'range' ? 'range' : 'single';

  const handleDayClick = (iso: string) => {
    if (effectiveTab === 'single') {
      onChange({
        mode: 'single',
        dateSingle: iso,
        dateFrom: '',
        dateTo: '',
      });
      onClose();
      return;
    }

    // Modo rango: primer clic define inicio; segundo clic completa (y reordena si hace falta)
    if (!dateFrom || (dateFrom && dateTo)) {
      onChange({
        mode: 'range',
        dateSingle: '',
        dateFrom: iso,
        dateTo: '',
      });
    } else if (compareISO(iso, dateFrom) < 0) {
      onChange({
        mode: 'range',
        dateSingle: '',
        dateFrom: iso,
        dateTo: dateFrom,
      });
    } else {
      onChange({
        mode: 'range',
        dateSingle: '',
        dateFrom,
        dateTo: iso,
      });
    }
  };

  const previewRange = useMemo(() => {
    if (effectiveTab !== 'range' || !dateFrom) return null;
    const end = dateTo || hoverIso || dateFrom;
    return compareISO(dateFrom, end) <= 0
      ? { start: dateFrom, end }
      : { start: end, end: dateFrom };
  }, [effectiveTab, dateFrom, dateTo, hoverIso]);

  const goPrevMonth = () => {
    const next = addMonths(viewYear, viewMonth, -1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const goNextMonth = () => {
    const next = addMonths(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const selectFullViewedMonth = () => {
    const lastDay = daysInMonth(viewYear, viewMonth);
    onChange({
      mode: 'range',
      dateSingle: '',
      dateFrom: toISODate(viewYear, viewMonth, 1),
      dateTo: toISODate(viewYear, viewMonth, lastDay),
    });
    onClose();
  };

  const selectToday = () => {
    const parsed = parseISODate(todayIso);
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    onChange({
      mode: 'single',
      dateSingle: todayIso,
      dateFrom: '',
      dateTo: '',
    });
    onClose();
  };

  const clearSelection = () => {
    onChange({ mode: 'none', dateSingle: '', dateFrom: '', dateTo: '' });
    setViewYear(defaultYear);
    setViewMonth(defaultMonth);
    onClose();
  };

  if (!open) return null;

  const isViewingFilteredMonth = viewYear === defaultYear && viewMonth === defaultMonth;

  return (
    <div
      className="absolute left-0 sm:left-auto sm:right-0 z-30 mt-2 w-[304px] rounded-2xl border border-zinc-200/90 dark:border-zinc-700/90 bg-white dark:bg-zinc-900 p-4 shadow-xl ring-1 ring-black/5 dark:ring-white/5 space-y-3"
      onMouseLeave={() => setHoverIso(null)}
    >
      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
        <button
          type="button"
          onClick={() =>
            onChange({
              mode: 'single',
              dateSingle: dateSingle || '',
              dateFrom: '',
              dateTo: '',
            })
          }
          className={`rounded-lg py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
            effectiveTab === 'single'
              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          Un día
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              mode: 'range',
              dateSingle: '',
              dateFrom: dateFrom || (dateSingle ? dateSingle : ''),
              dateTo,
            })
          }
          className={`rounded-lg py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
            effectiveTab === 'range'
              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
          }`}
        >
          Rango
        </button>
      </div>

      {/* Month Navigation Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <button
          type="button"
          onClick={goPrevMonth}
          aria-label="Mes anterior"
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setViewYear(defaultYear);
            setViewMonth(defaultMonth);
          }}
          title={
            isViewingFilteredMonth
              ? 'Mes activo en Movimientos'
              : 'Volver al mes filtrado en Movimientos'
          }
          className="font-display text-sm font-semibold capitalize text-zinc-900 dark:text-zinc-100 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer"
        >
          {monthLabelEs(viewYear, viewMonth)}
        </button>

        <button
          type="button"
          onClick={goNextMonth}
          aria-label="Mes siguiente"
          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 text-center">
        {WEEKDAYS_ES.map((day) => (
          <span
            key={day}
            className="py-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500"
          >
            {day}
          </span>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <span key={`blank-${i}`} className="h-9" />
        ))}

        {days.map((iso) => {
          const dayNum = Number(iso.slice(8, 10));
          const isToday = iso === todayIso;
          const isSelectedSingle = effectiveTab === 'single' && mode === 'single' && iso === dateSingle;
          const isRangeStart = Boolean(previewRange && iso === previewRange.start);
          const isRangeEnd = Boolean(previewRange && iso === previewRange.end);
          const isInRange = Boolean(
            previewRange &&
              compareISO(iso, previewRange.start) > 0 &&
              compareISO(iso, previewRange.end) < 0
          );
          const isEndpoint = isSelectedSingle || isRangeStart || isRangeEnd;
          const hasActivity = activityDates?.has(iso) ?? false;

          return (
            <div
              key={iso}
              className={`relative flex items-center justify-center h-9 ${
                isInRange
                  ? 'bg-teal-50 dark:bg-teal-950/50'
                  : isRangeStart && previewRange && previewRange.start !== previewRange.end
                    ? 'bg-gradient-to-r from-transparent via-teal-50/70 to-teal-50 dark:via-teal-950/40 dark:to-teal-950/50'
                    : isRangeEnd && previewRange && previewRange.start !== previewRange.end
                      ? 'bg-gradient-to-l from-transparent via-teal-50/70 to-teal-50 dark:via-teal-950/40 dark:to-teal-950/50'
                      : ''
              }`}
            >
              <button
                type="button"
                onClick={() => handleDayClick(iso)}
                onMouseEnter={() => effectiveTab === 'range' && setHoverIso(iso)}
                className={`relative flex flex-col items-center justify-center w-8 h-8 rounded-full font-mono text-xs tabular-nums transition-all cursor-pointer ${
                  isEndpoint
                    ? 'bg-teal-700 dark:bg-teal-500 text-white dark:text-zinc-950 font-semibold shadow-sm'
                    : isInRange
                      ? 'text-teal-900 dark:text-teal-200 font-medium hover:bg-teal-100 dark:hover:bg-teal-900/50'
                      : isToday
                        ? 'ring-1 ring-sky-400/90 bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span>{dayNum}</span>
                {hasActivity && (
                  <span
                    className={`absolute bottom-1 w-1 h-1 rounded-full ${
                      isEndpoint
                        ? 'bg-white/90 dark:bg-zinc-950/80'
                        : isToday
                          ? 'bg-sky-500'
                          : 'bg-teal-500/80 dark:bg-teal-400/80'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Range Readout */}
      {effectiveTab === 'range' && (
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-[11px]">
          <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 px-2.5 py-1.5">
            <span className="block text-[9px] uppercase tracking-wider text-zinc-400">Desde</span>
            <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
              {dateFrom ? formatDateDMY(dateFrom) : 'Elige inicio'}
            </span>
          </div>
          <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 px-2.5 py-1.5">
            <span className="block text-[9px] uppercase tracking-wider text-zinc-400">Hasta</span>
            <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
              {dateTo ? formatDateDMY(dateTo) : 'Elige fin'}
            </span>
          </div>
        </div>
      )}

      {/* Quick Shortcuts & Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-[11px]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={selectToday}
            className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={selectFullViewedMonth}
            className="font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:underline cursor-pointer"
          >
            Todo el mes
          </button>
        </div>

        <div className="flex items-center gap-2">
          {mode !== 'none' && (
            <button
              type="button"
              onClick={clearSelection}
              className="font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
            >
              Limpiar
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3 py-1 font-semibold text-white dark:text-zinc-950 transition-colors cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
