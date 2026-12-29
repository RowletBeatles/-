import { useMemo } from 'react';
import { BarChart3, Download, ShieldCheck, TrendingUp } from 'lucide-react';
import type {
  DelistPolicyConfig,
  LostItem,
  ReservationEntry,
  SearchLogEntry,
} from '../types';
import {
  computeAdminStatistics,
  exportAnonymizedStatsCsv,
} from '../utils/analyticsLogic';
import { translateMainCategory } from '../utils/i18n';
import { useI18n } from './I18nContext';

interface AdminStatsReportPanelProps {
  items: LostItem[];
  reservations: ReservationEntry[];
  searchLogs: SearchLogEntry[];
  viewCount: number;
  delistPolicy: DelistPolicyConfig;
  cloudSynced?: boolean;
}

function downloadCsvFile(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminStatsReportPanel({
  items,
  reservations,
  searchLogs,
  viewCount,
  delistPolicy,
  cloudSynced = false,
}: AdminStatsReportPanelProps) {
  const { lang, tx } = useI18n();

  const stats = useMemo(
    () =>
      computeAdminStatistics(
        items,
        reservations,
        searchLogs,
        viewCount,
        delistPolicy
      ),
    [items, reservations, searchLogs, viewCount, delistPolicy]
  );

  const maxCategoryCount = Math.max(
    1,
    ...stats.categoryBreakdown.map((c) => c.itemCount)
  );
  const maxDailyActivity = Math.max(
    1,
    ...stats.dailyActivity.map((d) => d.views + d.searches + d.reservations)
  );

  const handleExportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(
      `kcis-lost-found-stats-${today}.csv`,
      exportAnonymizedStatsCsv(stats)
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Anonymized Export */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#D6D1E4] bg-[#F8F7FA] p-4 sm:p-5">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-[#151C50]">
            <BarChart3 className="h-4.5 w-4.5 text-[#69056E]" />
            <span>{tx('康橋失物招領統計報表', 'KCIS Lost & Found Statistical Report')}</span>
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#575C74]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#00868B]" />
            <span>
              {tx(
                '僅彙整純數字與去識別化分類統計，匯出報表完全不包含學生姓名、學號或信箱等個資。',
                'Aggregate pure-number statistics only — exported CSV contains zero student names, IDs, or email addresses.'
              )}
              {cloudSynced
                ? tx('（已彙整雲端跨裝置紀錄）', ' (Cloud-synced across devices)')
                : ''}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#69056E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4E0352]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{tx('匯出匿名統計報表 CSV', 'Export Anonymized Stats CSV')}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('總收錄失物', 'Total Items')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#151C50]">
            {stats.totalItems}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('公開上架中', 'Active Listed')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#00868B]">
            {stats.activeItems}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('已完成領回', 'Recovered')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1F5C3A]">
            {stats.completedRecoveries}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('整體領回率', 'Recovery Rate')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#69056E]">
            {stats.recoveryRatePercent}%
          </p>
        </div>
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('總預約數', 'Reservations')}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#800D40]">
            {stats.totalReservations}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#6F748C]">
            {tx('瀏覽／搜尋', 'Views / Searches')}
          </p>
          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#151C50]">
            {stats.totalViews}{' '}
            <span className="text-xs font-medium text-[#6F748C]">/ {stats.totalSearches}</span>
          </p>
        </div>
      </div>

      {/* Six-Category Distribution Bar Chart */}
      <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4 sm:p-5">
        <h4 className="text-sm font-bold text-[#151C50]">
          {tx('六大總分類失物與查詢分布', 'Six-Category Distribution & Demand')}
        </h4>
        <div className="mt-4 space-y-3.5">
          {stats.categoryBreakdown.map((cat, idx) => {
            const barWidth = Math.max(
              cat.itemCount > 0 ? 6 : 0,
              Math.round((cat.itemCount / maxCategoryCount) * 100)
            );
            const barColor =
              idx % 2 === 0 ? 'bg-[#69056E]' : 'bg-[#00868B]';
            return (
              <div key={cat.code} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#151C50]">
                    {cat.code}. {translateMainCategory(cat.mainCategory, lang)}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#575C74]">
                    {tx(
                      `${cat.itemCount} 件（${cat.percent}%）· 搜尋 ${cat.searchCount} 次 · 預約 ${cat.reservationCount} 次`,
                      `${cat.itemCount} items (${cat.percent}%) · ${cat.searchCount} searches · ${cat.reservationCount} reservations`
                    )}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1EFF6]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two-Column Breakdown: Reservation Status + Search Channels & Top Keywords */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4 sm:p-5">
          <h4 className="text-sm font-bold text-[#151C50]">
            {tx('預約狀態與查詢管道分布', 'Reservation Status & Search Channels')}
          </h4>

          <div className="mt-3 grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl border border-[#E2DFEB] bg-[#F8F7FA] p-3">
              <p className="text-[11px] text-[#575C74]">{tx('待領取', 'Pending')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#69056E]">
                {stats.activeReservations}
              </p>
            </div>
            <div className="rounded-xl border border-[#B9DCC8] bg-[#EFF8F3] p-3">
              <p className="text-[11px] text-[#1F5C3A]">{tx('已完成領回', 'Completed')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#1F5C3A]">
                {stats.completedReservations}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFEB] bg-[#F8F7FA] p-3">
              <p className="text-[11px] text-[#575C74]">{tx('已撤回', 'Withdrawn')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#800D40]">
                {stats.withdrawnReservations}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-[#ECE9F2] pt-3.5 text-xs">
            <div className="flex items-center justify-between text-[#575C74]">
              <span>{tx('分類篩選查詢', 'Category Filter Searches')}</span>
              <span className="font-mono font-semibold text-[#151C50]">
                {stats.filterSearches}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[#575C74]">
              <span>{tx('AI 辦公室特徵協尋', 'AI Office Inquiries')}</span>
              <span className="font-mono font-semibold text-[#00868B]">
                {stats.aiSearches}
              </span>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4 sm:p-5">
          <h4 className="text-sm font-bold text-[#151C50]">
            {tx('熱門搜尋關鍵字（已去除個資）', 'Top Search Keywords (Anonymized)')}
          </h4>
          {stats.topKeywords.length === 0 ? (
            <p className="mt-6 text-center text-xs text-[#6F748C]">
              {tx(
                '目前尚無足夠的搜尋關鍵字統計。',
                'Not enough keyword searches recorded yet.'
              )}
            </p>
          ) : (
            <ol className="mt-3 divide-y divide-[#ECE9F2] text-xs">
              {stats.topKeywords.map((kw, i) => (
                <li
                  key={kw.keyword}
                  className="flex items-center justify-between py-2"
                >
                  <span className="flex items-center gap-2 font-medium text-[#151C50]">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#F6EDF7] font-mono text-[11px] font-bold text-[#69056E]">
                      {i + 1}
                    </span>
                    <span className="truncate">{kw.keyword}</span>
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#00868B]">
                    {kw.count}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* 7-Day Activity Trend */}
      <section className="rounded-2xl border border-[#E2DFEB] bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
            <TrendingUp className="h-4 w-4 text-[#00868B]" />
            <span>{tx('近 7 日活動趨勢（瀏覽／搜尋／預約）', '7-Day Activity Trend (Views / Searches / Reservations)')}</span>
          </h4>
          <span className="text-[11px] text-[#6F748C]">
            {tx('每日總互動量', 'Daily total activity')}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-7 items-end gap-2">
          {stats.dailyActivity.map((day) => {
            const total = day.views + day.searches + day.reservations;
            const heightPct = Math.max(8, Math.round((total / maxDailyActivity) * 100));
            return (
              <div key={day.date} className="flex flex-col items-center gap-1.5">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#151C50]">
                  {total}
                </span>
                <div className="flex h-24 w-full items-end justify-center rounded-lg bg-[#F8F7FA] p-1">
                  <div
                    className="w-full rounded-md bg-gradient-to-t from-[#69056E] to-[#00868B] transition-all duration-300"
                    style={{ height: `${heightPct}%` }}
                    title={`${day.date}: 瀏覽 ${day.views} / 搜尋 ${day.searches} / 預約 ${day.reservations}`}
                  />
                </div>
                <span className="font-mono text-[10px] text-[#575C74]">{day.label}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
