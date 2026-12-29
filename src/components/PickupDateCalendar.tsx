import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { UnavailableDateRule } from '../types';
import {
  formatUnavailableRuleLabel,
  getDateUnavailabilityReason,
  getMaxReservationDate,
  getMinReservationDate,
} from '../utils/lostFoundLogic';

import { useI18n } from './I18nContext';

interface PickupDateCalendarProps {
  value: string;
  onChange: (ymd: string) => void;
  unavailableRules: UnavailableDateRule[];
}

const WEEKDAY_HEADERS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAY_HEADERS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseYm(ymd: string): { year: number; month: number } {
  const [y, m] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  return { year: y || 2026, month: m || 1 };
}

function formatWeekday(ymd: string, lang: 'zh' | 'en'): string {
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return '';
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return lang === 'en' ? (WEEKDAY_HEADERS_EN[dow] ?? '') : (WEEKDAY_HEADERS_ZH[dow] ?? '');
}

export function PickupDateCalendar({
  value,
  onChange,
  unavailableRules,
}: PickupDateCalendarProps) {
  const { lang, tx } = useI18n();
  const minDate = useMemo(() => getMinReservationDate(), []);
  const maxDate = useMemo(() => getMaxReservationDate(), []);

  const minYm = useMemo(() => parseYm(minDate), [minDate]);
  const maxYm = useMemo(() => parseYm(maxDate), [maxDate]);

  const [viewYm, setViewYm] = useState<{ year: number; month: number }>(() =>
    parseYm(value || minDate)
  );

  // Sync calendar month if selected value changes externally (e.g. switching item)
  useEffect(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      setViewYm(parseYm(value));
    }
  }, [value]);

  const canGoPrev =
    viewYm.year > minYm.year ||
    (viewYm.year === minYm.year && viewYm.month > minYm.month);
  const canGoNext =
    viewYm.year < maxYm.year ||
    (viewYm.year === maxYm.year && viewYm.month < maxYm.month);

  const shiftMonth = (delta: number) => {
    const idx = viewYm.year * 12 + (viewYm.month - 1) + delta;
    const nextYear = Math.floor(idx / 12);
    const nextMonth = (idx % 12) + 1;
    setViewYm({ year: nextYear, month: nextMonth });
  };

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYm.year, viewYm.month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYm.year, viewYm.month, 0)).getUTCDate();
    const cells: Array<{
      ymd: string | null;
      day?: number;
      availability?: ReturnType<typeof getDateUnavailabilityReason>;
    }> = [];

    for (let i = 0; i < firstDow; i += 1) {
      cells.push({ ymd: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const ymd = `${viewYm.year}-${pad2(viewYm.month)}-${pad2(day)}`;
      cells.push({
        ymd,
        day,
        availability: getDateUnavailabilityReason(ymd, unavailableRules),
      });
    }
    return cells;
  }, [viewYm, unavailableRules]);

  return (
    <div className="rounded-xl border border-[#E2DFEB] bg-[#F8F7FA] p-3">
      {/* Month navigation header */}
      <div className="flex items-center justify-between pb-2.5">
        <button
          type="button"
          disabled={!canGoPrev}
          onClick={() => shiftMonth(-1)}
          aria-label={tx('上一個月', 'Previous month')}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#D6D1E4] bg-white text-[#575C74] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="text-center">
          <div className="text-sm font-bold tabular-nums text-[#151C50]">
            {lang === 'en'
              ? `${MONTH_NAMES_EN[viewYm.month - 1] ?? viewYm.month} ${viewYm.year}`
              : `${viewYm.year} 年 ${viewYm.month} 月`}
          </div>
          <div className="text-[11px] tabular-nums text-[#575C74]">
            {tx(
              `可選範圍：${minDate} ～ ${maxDate}（上限二個月）`,
              `Available: ${minDate} – ${maxDate} (2-mo max)`
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={!canGoNext}
          onClick={() => shiftMonth(1)}
          aria-label={tx('下一個月', 'Next month')}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#D6D1E4] bg-white text-[#575C74] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] font-semibold">
        {(lang === 'en' ? WEEKDAY_HEADERS_EN : WEEKDAY_HEADERS_ZH).map((wd, idx) => (
          <div
            key={wd}
            className={`py-1 ${
              idx === 0 || idx === 6 ? 'text-[#9A9EB5]' : 'text-[#575C74]'
            }`}
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div
        className="grid grid-cols-7 gap-1"
        role="grid"
        aria-label={tx('預約領取日期月曆', 'Pickup date calendar')}
      >
        {calendarCells.map((cell, index) => {
          if (!cell.ymd || !cell.availability) {
            return <div key={`empty-${index}`} className="h-9" aria-hidden="true" />;
          }

          const isSelected = value === cell.ymd;
          const avail = cell.availability;
          const isAvailable = avail.available;
          const isWeekend = !isAvailable && avail.code === 'WEEKEND';
          const isBlocked = !isAvailable && avail.code === 'BLOCKED';

          const titleText = isAvailable
            ? lang === 'en'
              ? `${cell.ymd} (${formatWeekday(cell.ymd, 'en')}) Available`
              : `${cell.ymd}（週${formatWeekday(cell.ymd, 'zh')}）可預約`
            : avail.reason;

          let cellClasses =
            'relative flex h-9 flex-col items-center justify-center rounded-lg text-xs font-medium tabular-nums transition-colors ';

          if (isSelected && isAvailable) {
            cellClasses += 'bg-[#69056E] font-bold text-white shadow-xs';
          } else if (isAvailable) {
            cellClasses +=
              'border border-transparent bg-white text-[#202331] hover:border-[#00868B]/55 hover:bg-[#E6F4F4] hover:text-[#00666A]';
          } else if (isBlocked) {
            cellClasses +=
              'cursor-not-allowed bg-[#F9ECF2] text-[#800D40] line-through';
          } else if (isWeekend) {
            cellClasses += 'cursor-not-allowed bg-[#EFEDF5] text-[#9A9EB5]';
          } else {
            cellClasses += 'cursor-not-allowed text-[#B8BCCF]';
          }

          return (
            <button
              key={cell.ymd}
              type="button"
              disabled={!isAvailable}
              onClick={() => onChange(cell.ymd!)}
              title={titleText}
              aria-label={titleText}
              aria-pressed={isSelected}
              data-date={cell.ymd}
              data-status={isAvailable ? 'available' : avail.code.toLowerCase()}
              className={cellClasses}
            >
              <span className="leading-none">{cell.day}</span>
              {isBlocked && (
                <span className="mt-0.5 text-[9px] leading-none no-underline">
                  {tx('停約', 'Off')}
                </span>
              )}
              {isWeekend && (
                <span className="mt-0.5 text-[9px] leading-none">{tx('休', 'WE')}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Footer legend & selected summary */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DFEB] pt-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-[#575C74]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#69056E]" />
            <span>{tx('已選', 'Selected')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-[#D6D1E4] bg-[#EFEDF5]" />
            <span>{tx('週末休', 'Weekend')}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs border border-[#DFB7C8] bg-[#F9ECF2]" />
            <span>{tx('不可預約（試算表排除）', 'Blocked')}</span>
          </span>
        </div>

        <div className="font-mono font-semibold tabular-nums text-[#00868B]">
          {value
            ? lang === 'en'
              ? `Selected: ${value} (${formatWeekday(value, 'en')})`
              : `已選：${value}（週${formatWeekday(value, 'zh')}）`
            : tx('目前無可選平日', 'No available weekdays')}
        </div>
      </div>

      {unavailableRules.length > 0 && (
        <div className="mt-2 rounded-lg border border-[#E2DFEB] bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-[#575C74]">
          <span className="font-semibold text-[#151C50]">
            {tx('試算表排除日：', 'Blocked dates: ')}
          </span>
          {unavailableRules.slice(0, 6).map(formatUnavailableRuleLabel).join(lang === 'en' ? ', ' : '、')}
          {unavailableRules.length > 6
            ? tx(` 等共 ${unavailableRules.length} 筆`, ` (+${unavailableRules.length - 6} more)`)
            : ''}
        </div>
      )}
    </div>
  );
}
