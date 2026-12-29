import { useState } from 'react';
import {
  Archive,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_TEACHER_EMAIL } from '../data/seedItems';
import type {
  DelistPolicyConfig,
  LostItem,
  ReservationEntry,
  SheetsConfig,
} from '../types';
import {
  formatLocalizedItemName,
  translateMainCategory,
  translateSubCategory,
} from '../utils/i18n';
import {
  exportReservationsToCsv,
  formatDateTime,
  getItemEffectiveDelistStatus,
} from '../utils/lostFoundLogic';
import { useI18n } from './I18nContext';
import { KcisLogo1GoldenEmblem } from './KcisLogos';

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface AdminDelistPanelProps {
  items: LostItem[];
  reservations: ReservationEntry[];
  delistPolicy: DelistPolicyConfig;
  onUpdateDelistPolicy: (next: DelistPolicyConfig) => void;
  onToggleManualDelist: (itemId: string, delist: boolean) => void;
  onSetScheduledDelistDate: (itemId: string, dateStr: string) => void;
  onBatchManualDelist: (itemIds: string[], delist: boolean) => void;
}

export function AdminDelistPanel({
  items,
  reservations,
  delistPolicy,
  onUpdateDelistPolicy,
  onToggleManualDelist,
  onSetScheduledDelistDate,
  onBatchManualDelist,
}: AdminDelistPanelProps) {
  const { lang, tx } = useI18n();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'delisted'>('all');

  const evaluated = items.map((item) => ({
    item,
    status: getItemEffectiveDelistStatus(item, reservations, delistPolicy),
  }));

  const delistedCount = evaluated.filter((e) => e.status.delisted).length;
  const activeCount = evaluated.length - delistedCount;

  const visibleRows = evaluated.filter((e) => {
    if (statusFilter === 'active') return !e.status.delisted;
    if (statusFilter === 'delisted') return e.status.delisted;
    return true;
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-5">
      {/* Custom Delisting Options: 一鍵下架 / 定期下架 / 預約下架 */}
      <div className="space-y-4 rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
              <Archive className="h-4 w-4 text-[#69056E]" />
              <span>{tx('自訂下架方式設定', 'Delisting Policy Settings')}</span>
            </h3>
            <p className="mt-1 text-xs text-[#575C74]">
              {tx(
                '已下架的物品會從首頁公開列表隱藏，但師生仍可透過編號搜尋、分類篩選或 AI 辦公室找到並查閱。',
                'Delisted items are hidden from the public home list, while students and staff can still locate them via code search, category filters, or AI Office.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-[#575C74]">
            <span>{tx(`上架中：${activeCount}`, `Active: ${activeCount}`)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#69056E]">
              {tx(`已下架：${delistedCount}`, `Delisted: ${delistedCount}`)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[#E2DFEB] pt-3.5 md:grid-cols-3">
          {/* Option 1: 一鍵下架 */}
          <div className="space-y-2 rounded-xl border border-[#E2DFEB] bg-white p-3.5">
            <p className="text-xs font-bold text-[#151C50]">
              {tx('1. 一鍵下架', '1. One-Click Delist')}
            </p>
            <p className="text-[11px] leading-relaxed text-[#575C74]">
              {tx(
                '於下方列表單筆點選「一鍵下架」，或勾選多筆批次隱藏／重新上架。',
                'Click "Delist" on any item below, or check multiple items to batch hide/relist.'
              )}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onBatchManualDelist(selectedIds, true);
                  setSelectedIds([]);
                }}
                className="rounded-md bg-[#69056E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-40"
              >
                {tx(`批次下架（${selectedIds.length}）`, `Batch Delist (${selectedIds.length})`)}
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onBatchManualDelist(selectedIds, false);
                  setSelectedIds([]);
                }}
                className="rounded-md border border-[#D6D1E4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#151C50] transition-colors hover:bg-[#F8F7FA] disabled:opacity-40"
              >
                {tx('批次上架', 'Batch Relist')}
              </button>
            </div>
          </div>

          {/* Option 2: 定期下架 */}
          <div className="space-y-2 rounded-xl border border-[#E2DFEB] bg-white p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold text-[#151C50]">
              <span>{tx('2. 定期下架', '2. Scheduled Delist')}</span>
              <input
                type="checkbox"
                checked={delistPolicy.scheduledEnabled}
                onChange={(e) =>
                  onUpdateDelistPolicy({
                    ...delistPolicy,
                    scheduledEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#69056E]"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-[#575C74]">
              {tx(
                '超過指定天數自動從列表下架（也可於下方為單件設定指定日期）。',
                'Automatically hide items after a set number of days (or assign a custom date per item below).'
              )}
            </p>
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-[#575C74]">{tx('滿', 'After')}</span>
              <input
                type="number"
                min={1}
                max={365}
                value={delistPolicy.scheduledDays}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(365, Number(e.target.value) || 30));
                  onUpdateDelistPolicy({
                    ...delistPolicy,
                    scheduledDays: val,
                  });
                }}
                aria-label={tx('定期下架保留天數', 'Retention days before auto-delist')}
                className="w-16 rounded-md border border-[#D6D1E4] px-2 py-1 font-mono text-xs tabular-nums focus:border-[#69056E] focus:outline-none"
              />
              <span className="text-[11px] text-[#575C74]">
                {tx('天自動下架', 'days auto-delist')}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {[7, 14, 30, 60].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    onUpdateDelistPolicy({
                      ...delistPolicy,
                      scheduledEnabled: true,
                      scheduledDays: d,
                    })
                  }
                  className={`rounded px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
                    delistPolicy.scheduledEnabled && delistPolicy.scheduledDays === d
                      ? 'bg-[#69056E] text-white'
                      : 'bg-[#EFEDF5] text-[#575C74] hover:bg-[#E6F4F4] hover:text-[#00666A]'
                  }`}
                >
                  {tx(`${d}天`, `${d}d`)}
                </button>
              ))}
            </div>
          </div>

          {/* Option 3: 預約下架 */}
          <div className="space-y-2 rounded-xl border border-[#E2DFEB] bg-white p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold text-[#151C50]">
              <span>{tx('3. 預約下架', '3. Auto-Delist on Reserve')}</span>
              <input
                type="checkbox"
                checked={delistPolicy.reservationDelistEnabled}
                onChange={(e) =>
                  onUpdateDelistPolicy({
                    ...delistPolicy,
                    reservationDelistEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#00868B]"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-[#575C74]">
              {tx(
                '當同學完成該物品預約領取時，自動從預設列表下架避免重複預約。',
                'Automatically delist items once reserved to prevent duplicate claims.'
              )}
            </p>
            <div className="space-y-1.5 pt-0.5 text-[11px] text-[#202331]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="res-delist-timing"
                  checked={delistPolicy.reservationDelistTiming === 'immediate'}
                  disabled={!delistPolicy.reservationDelistEnabled}
                  onChange={() =>
                    onUpdateDelistPolicy({
                      ...delistPolicy,
                      reservationDelistTiming: 'immediate',
                    })
                  }
                  className="accent-[#00868B]"
                />
                <span>{tx('預約送出後立即下架', 'Delist immediately upon reservation')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="res-delist-timing"
                  checked={delistPolicy.reservationDelistTiming === 'after-pickup'}
                  disabled={!delistPolicy.reservationDelistEnabled}
                  onChange={() =>
                    onUpdateDelistPolicy({
                      ...delistPolicy,
                      reservationDelistTiming: 'after-pickup',
                    })
                  }
                  className="accent-[#00868B]"
                />
                <span>{tx('預約領取時段過後下架', 'Delist after pickup slot ends')}</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Segmented Control + Item Table */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#151C50]">
          {tx('後台物品列表管理', 'Inventory Delisting Table')}
        </h3>
        <div className="flex items-center gap-1 rounded-lg bg-[#EFEDF5] p-1 text-xs">
          {[
            { id: 'all' as const, label: tx(`全部（${evaluated.length}）`, `All (${evaluated.length})`) },
            { id: 'active' as const, label: tx(`上架中（${activeCount}）`, `Active (${activeCount})`) },
            { id: 'delisted' as const, label: tx(`已下架（${delistedCount}）`, `Delisted (${delistedCount})`) },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition-colors ${
                statusFilter === opt.id
                  ? 'bg-white text-[#69056E] shadow-xs ring-1 ring-[#69056E]/35'
                  : 'text-[#575C74] hover:text-[#151C50]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E2DFEB]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F8F7FA] text-[#575C74]">
            <tr>
              <th className="w-8 px-3 py-2">
                <span className="sr-only">{tx('選取', 'Select')}</span>
              </th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('編號', 'Code')}</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('品名與分類', 'Item & Category')}</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('目前狀態', 'Status')}</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('指定定期下架日', 'Scheduled Date')}</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-medium">{tx('一鍵操作', 'Action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECE9F2]">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-[#6F748C]">
                  {tx('目前沒有符合此篩選條件的物品。', 'No items match the current filter.')}
                </td>
              </tr>
            ) : (
              visibleRows.map(({ item, status }) => {
                const isChecked = selectedIds.includes(item.id);
                return (
                  <tr key={item.id} className="hover:bg-[#F8F7FA]">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelect(item.id)}
                        aria-label={tx(`選取 ${item.id}`, `Select ${item.id}`)}
                        className="accent-[#69056E]"
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold tabular-nums text-[#00868B]">
                      {item.id}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#151C50]">
                        {formatLocalizedItemName(item.name, lang)}
                      </div>
                      <div className="text-[11px] text-[#6F748C]">
                        {translateMainCategory(item.mainCategory, lang)} ·{' '}
                        {translateSubCategory(item.subCategory, lang)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      {status.delisted ? (
                        <div className="text-[#69056E]">
                          <div className="font-semibold">
                            {tx('已下架（搜尋可見）', 'Delisted (Searchable)')}
                          </div>
                          <div className="text-[11px] opacity-85">{status.reason}</div>
                        </div>
                      ) : (
                        <span className="font-medium text-[#00868B]">
                          {tx('公開上架中', 'Publicly Listed')}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="date"
                          value={item.delist?.scheduledDelistAt?.slice(0, 10) || ''}
                          onChange={(e) =>
                            onSetScheduledDelistDate(item.id, e.target.value)
                          }
                          aria-label={tx(
                            `${item.id} 指定定期下架日期`,
                            `Scheduled delist date for ${item.id}`
                          )}
                          className="rounded border border-[#D6D1E4] bg-white px-2 py-1 font-mono text-[11px] tabular-nums focus:border-[#69056E] focus:outline-none"
                        />
                        {item.delist?.scheduledDelistAt && (
                          <button
                            type="button"
                            onClick={() => onSetScheduledDelistDate(item.id, '')}
                            title={tx('清除指定日期', 'Clear scheduled date')}
                            className="rounded px-1.5 py-1 text-[11px] text-[#575C74] hover:bg-[#EFEDF5]"
                          >
                            {tx('清除', 'Clear')}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      {item.delist?.manualDelisted ? (
                        <button
                          type="button"
                          onClick={() => onToggleManualDelist(item.id, false)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#B2D9DA] bg-[#E6F4F4] px-2.5 py-1 text-[11px] font-semibold text-[#00666A] transition-colors hover:bg-[#D2ECEC]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{tx('重新上架', 'Relist')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleManualDelist(item.id, true)}
                          className="rounded-md bg-[#69056E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#4E0352]"
                        >
                          {tx('一鍵下架', 'Delist')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ReservationsPanelProps {
  reservations: ReservationEntry[];
  appsScriptUrl: string;
  teacherEmail?: string;
  adminToken?: string;
  onAdminUnauthorized?: () => void;
  onRetrySyncReservation: (entry: ReservationEntry) => Promise<void>;
  onWithdrawReservation: (entry: ReservationEntry) => Promise<void>;
  onCompleteReservation: (entry: ReservationEntry) => Promise<void>;
  onDeleteReservationRecord: (entryId: string) => void;
  onClearReservations: () => void;
}

export function ReservationsPanel({
  reservations,
  appsScriptUrl,
  teacherEmail = DEFAULT_TEACHER_EMAIL,
  adminToken,
  onAdminUnauthorized,
  onRetrySyncReservation,
  onWithdrawReservation,
  onCompleteReservation,
  onDeleteReservationRecord,
  onClearReservations,
}: ReservationsPanelProps) {
  const { lang, tx } = useI18n();
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [confirmCompleteId, setConfirmCompleteId] = useState<string | null>(null);
  const [triggeringMode, setTriggeringMode] = useState<'test-upcoming' | 'today' | null>(null);
  const [manualNotifyStatus, setManualNotifyStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const pendingCount = reservations.filter(
    (r) => r.syncStatus === 'pending' && (!r.status || r.status === 'active')
  ).length;
  const resolvedTeacherEmail = teacherEmail?.trim() || DEFAULT_TEACHER_EMAIL;

  const handleManualMorningNotify = async (mode: 'test-upcoming' | 'today') => {
    if (!appsScriptUrl) {
      setManualNotifyStatus({
        kind: 'error',
        message: '請先在「Sheets 連動」設定 Google Apps Script /exec 網址後再測試。',
      });
      return;
    }
    setTriggeringMode(mode);
    setManualNotifyStatus({
      kind: 'info',
      message:
        mode === 'test-upcoming'
          ? `正在寄送手動 08:00 測試通知信至 ${resolvedTeacherEmail}…`
          : `正在立即執行今日 08:00 老師通知…`,
    });
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch('/api/reservations/trigger-morning-reminder', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          appsScriptUrl,
          teacherEmail: resolvedTeacherEmail,
          mode,
        }),
      });
      if (res.status === 401) {
        onAdminUnauthorized?.();
        setManualNotifyStatus({
          kind: 'error',
          message: tx(
            '管理員驗證已逾時，請重新登入。',
            'Admin session expired. Please sign in again.'
          ),
        });
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        emailSent?: boolean;
        notifiedCount?: number;
        targetEmail?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setManualNotifyStatus({
          kind: 'error',
          message:
            data.error ||
            '手動觸發 08:00 通知失敗，請確認已將 Apps Script 升級至 v2.3 並完成 authorizeAllPermissions 授權。',
        });
        return;
      }
      setManualNotifyStatus({
        kind: 'success',
        message:
          data.message ||
          `已觸發 08:00 通知（目標信箱：${data.targetEmail || resolvedTeacherEmail}，共 ${data.notifiedCount ?? 0} 件）。`,
      });
    } catch {
      setManualNotifyStatus({
        kind: 'error',
        message: '連線逾時或網路異常，請稍後再試。',
      });
    } finally {
      setTriggeringMode(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFEB] pb-3">
        <div>
          <h3 className="text-sm font-bold text-[#151C50]">
            {tx(
              `領取預約紀錄（共 ${reservations.length} 筆）`,
              `Pickup Reservations (${reservations.length} total)`
            )}
          </h3>
          <p className="mt-0.5 text-xs text-[#575C74]">
            {tx(
              '預約資料會回傳至 Google Sheets「預約紀錄／工作表2」與 Google 日曆，並於預約日 08:00 寄信通知老師；若尚未更新範本，可於此隨時補傳。',
              'Reservations sync to Google Sheets and Google Calendar, triggering an automatic 08:00 reminder email to the teacher on pickup day. Pending records can be retried below.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={reservations.length === 0}
            onClick={() =>
              triggerFileDownload(
                'brady-reservations.csv',
                exportReservationsToCsv(reservations),
                'text/csv;charset=utf-8;'
              )
            }
            className="flex items-center gap-1 rounded-lg border border-[#D6D1E4] px-2.5 py-1.5 text-xs font-medium text-[#202331] transition-colors hover:bg-[#F8F7FA] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{tx('匯出預約 CSV', 'Export CSV')}</span>
          </button>
          {reservations.length > 0 && (
            <button
              type="button"
              onClick={onClearReservations}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{tx('清除', 'Clear')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Manual 08:00 Morning Notification Test Card */}
      <div className="space-y-3 rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#151C50] sm:text-sm">
              <BellRing className="h-4 w-4 text-[#69056E]" />
              <span>{tx('手動測試 08:00 老師通知', 'Manual 08:00 Teacher Reminder Test')}</span>
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-[#575C74]">
              {tx(
                '測試期間不必等到隔天早上 08:00，可直接按下方按鈕立即寄出 08:00 提醒信給老師（目前通知信箱：',
                'Send a test 08:00 reminder email immediately without waiting until morning (target inbox: '
              )}
              <span className="font-mono font-semibold text-[#151C50]">
                {resolvedTeacherEmail}
              </span>
              {tx(
                '）。模擬測試不會取消原本預約日當天的正式自動通知。',
                '). Test emails will not cancel scheduled pickup-day notifications.'
              )}
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#69056E]">
            {tx('上午 09:45–10:05 · 下午 14:50–15:05', 'AM 09:45–10:05 · PM 14:50–15:05')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!appsScriptUrl || triggeringMode !== null}
            onClick={() => void handleManualMorningNotify('test-upcoming')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#69056E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>
              {triggeringMode === 'test-upcoming'
                ? tx('寄送測試信中…', 'Sending test email…')
                : tx('手動模擬 08:00 通知（寄送測試信）', 'Simulate 08:00 Email (Send Test)')}
            </span>
          </button>
          <button
            type="button"
            disabled={!appsScriptUrl || triggeringMode !== null}
            onClick={() => void handleManualMorningNotify('today')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#00868B] bg-white px-3.5 py-2 text-xs font-semibold text-[#00868B] transition-colors hover:bg-[#E6F4F4] hover:text-[#00666A] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>
              {triggeringMode === 'today'
                ? tx('執行中…', 'Running…')
                : tx('立即執行今日 08:00 正式通知', 'Run Today’s 08:00 Notice Now')}
            </span>
          </button>
        </div>

        {manualNotifyStatus && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              manualNotifyStatus.kind === 'success'
                ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                : manualNotifyStatus.kind === 'error'
                  ? 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                  : 'border-[#E2DFEB] bg-white text-[#575C74]'
            }`}
          >
            {manualNotifyStatus.message}
          </div>
        )}
      </div>

      {pendingCount > 0 && (
        <div className="rounded-xl border border-[#D4AF37]/65 bg-[#F6EDF7] px-4 py-3 text-xs text-[#4E0352]">
          {tx(
            `目前有 ${pendingCount} 筆預約尚未回寫到 Google Sheets「預約紀錄／工作表2」與 Google 日曆。在「Sheets 連動」完成 Apps Script v2.3 部署並授權後，點選下方「補傳」即可補寫並排程當日 08:00 通知老師。`,
            `${pendingCount} reservation(s) are pending sync to Google Sheets & Calendar. Deploy and authorize Apps Script v2.3 in Sheets Sync, then click Retry below.`
          )}
        </div>
      )}

      {reservations.length === 0 ? (
        <p className="py-10 text-center text-xs text-[#6F748C]">
          {tx(
            '目前尚無預約領取紀錄。學生可於使用者介面點選任一失物卡片填寫姓名、學號與預約領取時段。',
            'No pickup reservations yet. Students can select any lost item on the User View to submit a pickup reservation.'
          )}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2DFEB]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F7FA] text-[#575C74]">
              <tr>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('預約項目', 'Item')}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('姓名 / 學號', 'Name / ID')}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('預約領取時間', 'Pickup Slot')}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('試算表・日曆・08:00 提醒', 'Sheet · Calendar · 08:00 Reminder')}</th>
                <th className="whitespace-nowrap px-3 py-2 text-right font-medium">{tx('操作', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9F2]">
              {reservations.map((r) => {
                const lifecycle = r.status ?? 'active';
                const isBusy =
                  retryingId === r.id || withdrawingId === r.id || completingId === r.id;
                const isConfirmingComplete = confirmCompleteId === r.id;
                return (
                  <tr
                    key={r.id}
                    className={
                      lifecycle === 'completed'
                        ? 'bg-[#EFF8F3]/60 hover:bg-[#EFF8F3]'
                        : lifecycle === 'withdrawn'
                          ? 'bg-[#F8F7FA]/80 hover:bg-[#F3F1F8]'
                          : 'hover:bg-[#F8F7FA]'
                    }
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold tabular-nums text-[#00868B]">
                          {r.itemId}
                        </span>
                        {lifecycle === 'withdrawn' && (
                          <span className="rounded border border-[#D6D1E4] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#575C74]">
                            {tx('已撤回・已重上架', 'Withdrawn · Relisted')}
                          </span>
                        )}
                        {lifecycle === 'completed' && (
                          <span className="rounded border border-[#B9DCC8] bg-[#EFF8F3] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F5C3A]">
                            {tx('已完成・已永久刪除', 'Completed · Deleted')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#575C74]">
                        {formatLocalizedItemName(r.itemName, lang)} ·{' '}
                        {translateMainCategory(r.mainCategory, lang)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="font-semibold text-[#151C50]">{r.studentName}</div>
                      <div className="font-mono text-[11px] tabular-nums text-[#575C74]">
                        {r.studentId}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-[#202331]">
                      <div>{r.pickupTimeLabel}</div>
                      <div className="text-[10px] text-[#6F748C]">
                        {tx('送出：', 'Submitted: ')}{formatDateTime(r.createdAt)}
                      </div>
                    </td>
                    <td className="max-w-[240px] px-3 py-2.5">
                      <div
                        className={`font-semibold ${
                          lifecycle === 'completed'
                            ? 'text-[#1F5C3A]'
                            : lifecycle === 'withdrawn'
                              ? 'text-[#575C74]'
                              : r.syncStatus === 'synced'
                                ? 'text-[#00868B]'
                                : r.syncStatus === 'sheet-only'
                                  ? 'text-[#69056E]'
                                  : 'text-[#800D40]'
                        }`}
                      >
                        {lifecycle === 'completed'
                          ? tx('已完成領取並永久刪除遺失物', 'Pickup completed & item permanently deleted')
                          : lifecycle === 'withdrawn'
                            ? tx('已撤回預約並重新上架遺失物', 'Reservation withdrawn & item relisted')
                            : r.syncStatus === 'synced'
                              ? tx('已寫入表單與日曆・已排程 08:00 通知', 'Synced to Sheet & Calendar · 08:00 Scheduled')
                              : r.syncStatus === 'sheet-only'
                                ? tx('已寫入表單（日曆／08:00 排程待 v2.4 授權）', 'Sheet Written (Calendar/08:00 needs v2.4 auth)')
                                : tx('本機暫存（待補傳）', 'Saved Locally (Pending Retry)')}
                      </div>
                      {r.syncMessage && (
                        <div className="mt-0.5 line-clamp-2 text-[11px] text-[#575C74]">
                          {r.syncMessage}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {lifecycle === 'active' && r.syncStatus !== 'synced' && (
                          <button
                            type="button"
                            disabled={!appsScriptUrl || isBusy}
                            onClick={async () => {
                              setRetryingId(r.id);
                              try {
                                await onRetrySyncReservation(r);
                              } finally {
                                setRetryingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#D6D1E4] bg-white px-2 py-1 text-[11px] font-semibold text-[#00868B] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E] disabled:opacity-40"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${retryingId === r.id ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {retryingId === r.id ? tx('補傳中…', 'Retrying…') : tx('補傳', 'Retry')}
                            </span>
                          </button>
                        )}

                        {lifecycle === 'active' && !isConfirmingComplete && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setWithdrawingId(r.id);
                                try {
                                  await onWithdrawReservation(r);
                                } finally {
                                  setWithdrawingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-[#D6D1E4] bg-white px-2 py-1 text-[11px] font-semibold text-[#69056E] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] disabled:opacity-40"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>
                                {withdrawingId === r.id
                                  ? tx('撤回中…', 'Withdrawing…')
                                  : tx('撤回預約', 'Withdraw')}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmCompleteId(r.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#B9DCC8] bg-[#EFF8F3] px-2 py-1 text-[11px] font-semibold text-[#1F5C3A] transition-colors hover:border-[#1F5C3A] hover:bg-[#DCF2E5] disabled:opacity-40"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{tx('完成預約', 'Complete')}</span>
                            </button>
                          </>
                        )}

                        {lifecycle === 'active' && isConfirmingComplete && (
                          <div className="inline-flex items-center gap-1 rounded-md border border-[#DFB7C8] bg-[#F9ECF2] px-2 py-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setCompletingId(r.id);
                                try {
                                  await onCompleteReservation(r);
                                } finally {
                                  setCompletingId(null);
                                  setConfirmCompleteId(null);
                                }
                              }}
                              className="rounded bg-[#800D40] px-2 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#640A32] disabled:opacity-50"
                            >
                              {completingId === r.id
                                ? tx('刪除中…', 'Deleting…')
                                : tx('確認完成並永久刪除', 'Confirm & Delete')}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmCompleteId(null)}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[#575C74] hover:bg-white/80"
                            >
                              {tx('取消', 'Cancel')}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (confirmCompleteId === r.id) setConfirmCompleteId(null);
                            onDeleteReservationRecord(r.id);
                          }}
                          title={tx('刪除此筆預約紀錄（避免紀錄爆滿）', 'Remove this reservation record')}
                          aria-label={tx(
                            `刪除 ${r.itemId} 的預約紀錄`,
                            `Delete reservation record for ${r.itemId}`
                          )}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-transparent text-[#6F748C] transition-colors hover:border-[#DFB7C8] hover:bg-[#F9ECF2] hover:text-[#800D40] disabled:opacity-40"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const HANDOVER_CHECKLIST_KEY = 'brady_lf_handover_checklist_v1';

const HANDOVER_STEPS = [
  {
    id: 'school-account',
    titleZh: '1. 建立學校專用公務 Google 帳號（如 lostandfound@學校網域）',
    titleEn: '1. Create a dedicated school Google Workspace account (e.g. lostandfound@school.edu)',
    detailZh:
      '跨網域（個人 Gmail 與學校 Workspace）無法直接轉移檔案擁有權，請由學務處或資訊組申請專用公務帳號持有試算表、腳本與 API 金鑰，避免學生畢業或承辦人異動導致失聯。',
    detailEn:
      'File ownership cannot transfer directly between personal Gmail and school Workspace domains. Provision a dedicated department account to own the Sheet, Apps Script, and API credentials.',
  },
  {
    id: 'clone-sheet',
    titleZh: '2. 共用試算表並由學校帳號「檔案 → 建立副本」',
    titleEn: '2. Share the spreadsheet and click "File → Make a copy" under the school account',
    detailZh:
      '將目前的 Google Sheets 共用給學校公務帳號後，用學校帳號建立副本；容器繫結的 Apps Script 會一併複製，獨立腳本則將本系統的 Apps Script v2.3 貼入新專案即可。',
    detailEn:
      'Making a copy under the school account duplicates container-bound scripts automatically; for standalone scripts, paste Apps Script v2.3 from the Sheets Sync tab into a new project.',
  },
  {
    id: 'redeploy-gas',
    titleZh: '3. 於學校帳號設定「指令碼屬性」並部署新 Web App (/exec)',
    titleEn: '3. Configure Script Properties and deploy a new Web App (/exec)',
    detailZh:
      '在 Apps Script「專案設定 → 指令碼屬性」填入 TARGET_SHEET_ID（新試算表 ID）與 TEACHER_EMAIL（老師正式信箱），執行一次 authorizeAllPermissions，再部署為「執行身分：我、存取權：所有人」並取得新 /exec 網址。',
    detailEn:
      'Set TARGET_SHEET_ID and TEACHER_EMAIL under Project Settings → Script Properties, run authorizeAllPermissions once, then deploy as "Execute as: Me" and "Who has access: Anyone".',
  },
  {
    id: 'transfer-firebase',
    titleZh: '4. 轉移 Firebase 身份驗證與 Firestore 管理員名單',
    titleEn: '4. Transfer Firebase Authentication & Firestore Admin Allowlist',
    detailZh:
      '【方式 A：直接移交現有專案】於 Firebase Console「專案設定 → 使用者和權限」將學校公務帳號設為「擁有者（Owner）」，並於後台「管理員權限」加入老師白名單後再移除原建置者。【方式 B：學校自建新專案】由學校帳號建立 Firebase 專案、啟用 Google 登入與 Firestore，部署 firestore.rules、更新 firebase-applet-config.json 與預設最高管理員信箱，並將正式網域加入 Authentication「已授權網域」。',
    detailEn:
      '[Option A: Transfer Existing Project] Add the school account as Owner in Firebase Console → Users & Permissions, allowlist teachers in the Admin Access tab, then remove the original creator. [Option B: New School Project] Create a school Firebase project, enable Google Sign-In & Firestore, deploy firestore.rules, update firebase-applet-config.json and root owner email, and add your production domain to Auth Authorized Domains.',
  },
  {
    id: 'export-config',
    titleZh: '5. 替換網站連線設定並申請學校 Gemini API Key',
    titleEn: '5. Update site sync URLs and provision a school Gemini API Key',
    detailZh:
      '匯出下方交接設定檔並下載前端專案，將 Sheets 網址、Apps Script /exec 網址與老師信箱更新為學校版；Gemini API Key 僅存於伺服器端環境變數，切勿寫入前端程式碼。',
    detailEn:
      'Export the handover JSON below and replace the Sheets URL, Apps Script /exec URL, and teacher email with school values. Keep the Gemini API Key strictly in server-side environment variables.',
  },
  {
    id: 'deploy-host',
    titleZh: '6. 部署至 Cloudflare Pages / 校內主機並以行動網路實測',
    titleEn: '6. Deploy to Cloudflare Pages / school host and verify over cellular data',
    detailZh:
      '學校日常流量使用 Cloudflare Pages、Firebase Hosting 或校內伺服器即可零成本穩定運作；上線後請用手機行動網路（非校內 Wi-Fi）完成瀏覽、搜尋、管理員 Google 驗證與一筆預約實測。',
    detailEn:
      'School traffic runs reliably on Cloudflare Pages, Firebase Hosting, or an on-campus host. After launch, test browsing, search, admin Google Sign-In, and one live reservation on mobile data (outside school Wi-Fi).',
  },
] as const;

interface HandoverAndResiliencePanelProps {
  sheetsConfig: SheetsConfig;
  delistPolicy: DelistPolicyConfig;
  itemCount: number;
}

export function HandoverAndResiliencePanel({
  sheetsConfig,
  delistPolicy,
  itemCount,
}: HandoverAndResiliencePanelProps) {
  const { tx } = useI18n();
  const [checkedSteps, setCheckedSteps] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HANDOVER_CHECKLIST_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [exported, setExported] = useState(false);

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(HANDOVER_CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleExportHandoverJson = () => {
    const bundle = {
      project: '失物招領處 version 1.0（KCIS Lost & Found）',
      exportedAt: new Date().toISOString(),
      note: '不含任何 API 金鑰；移交學校時請將以下網址與信箱替換為學校公務帳號版本。',
      googleSheetsUrl: sheetsConfig.csvUrl,
      appsScriptWebAppUrl: sheetsConfig.appsScriptUrl,
      teacherNotificationEmail: sheetsConfig.teacherEmail || DEFAULT_TEACHER_EMAIL,
      delistPolicy,
      currentItemCount: itemCount,
      scriptPropertiesToSetInSchoolAccount: {
        TARGET_SHEET_ID: '（貼上學校副本 Google Sheets 的試算表 ID）',
        TEACHER_EMAIL: '（貼上學務處生輔組正式通知信箱）',
      },
      firebaseHandoverGuide: {
        optionA_transferExistingProject:
          '在 Firebase Console 加入學校公務帳號為 Owner，於後台「管理員權限」新增老師信箱並完成接管後，再移除原建置者。',
        optionB_createNewSchoolProject:
          '以學校帳號新建 Firebase 專案、啟用 Google Sign-In 與 Cloud Firestore，部署 firestore.rules、替換 firebase-applet-config.json 與預設最高管理員信箱，並將正式網域加入 Auth Authorized Domains。',
        collectionsUsed: ['admins', 'adminAllowlist', 'adminAuditLogs'],
      },
      handoverContactEmail: DEFAULT_TEACHER_EMAIL,
      completedHandoverSteps: checkedSteps,
    };
    triggerFileDownload(
      'school-handover-config.json',
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8;'
    );
    setExported(true);
    setTimeout(() => setExported(false), 2000);
  };

  return (
    <div className="space-y-5 text-xs leading-relaxed text-[#202331]">
      {/* Formal School Overview Card with Logo 1 (Golden Emblem, 96px) */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/75 bg-gradient-to-br from-[#151C50] via-[#271854] to-[#4E0352] p-4 text-white shadow-sm sm:p-5">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center justify-center rounded-full bg-[#151C50]/45 p-1 ring-1 ring-[#D4AF37]/55">
            <KcisLogo1GoldenEmblem className="h-24 w-24" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#EAD17C]">
              {tx(
                'Kang Chiao International School · 校園系統交接總覽',
                'Kang Chiao International School · Handover Overview'
              )}
            </p>
            <h3 className="font-display text-base font-bold text-white sm:text-lg">
              {tx(
                '康橋國際學校失物招領處（行政移交與維運專區）',
                'KCIS Lost & Found (School Handover & Operations Guide)'
              )}
            </h3>
            <p className="text-xs leading-relaxed text-[#E3E5F2]">
              {tx(
                '本系統設計上已預留無痛移交學校公務帳號、Google Sheets 試算表與日曆通知之完整架構，方便學務處長期自主管理。',
                'Architected for seamless handover to an official school Google Workspace account, Google Sheets database, and automated Calendar/Email reminders.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Built-in Anti-Crash & Performance Safeguards */}
      <section className="rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
            <ShieldCheck className="h-4 w-4 text-[#69056E]" />
            <span>
              {tx(
                '已預先內建的高流量防當機與資源保護',
                'Built-In High-Traffic Safeguards & Reliability'
              )}
            </span>
          </h3>
          <button
            type="button"
            onClick={handleExportHandoverJson}
            className="flex items-center gap-1.5 rounded-lg bg-[#00868B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#00666A]"
          >
            {exported ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#EAD17C]" />
                <span>{tx('已下載交接設定檔', 'Config Exported')}</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>{tx('匯出學校交接設定 JSON', 'Export Handover Config JSON')}</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-[#E2DFEB] bg-white p-3">
            <p className="font-bold text-[#151C50]">
              {tx(
                '1. 並發讀取快取（避免 GAS 30 人上限塞車）',
                '1. Concurrent Read Caching (Avoids GAS 30-User Limit)'
              )}
            </p>
            <p className="mt-1 text-[11px] text-[#575C74]">
              {tx(
                '伺服器已內建 60 秒同步快取與同時間請求合併，且 Apps Script v2.3 內建 CacheService 120 秒快取，全校廣播同時點開也不會打爆試算表。',
                'Server-side 60s sync cache with request coalescing plus Apps Script v2.3 120s CacheService prevents quota spikes during school-wide announcements.'
              )}
            </p>
          </div>
          <div className="rounded-xl border border-[#E2DFEB] bg-white p-3">
            <p className="font-bold text-[#151C50]">
              {tx(
                '2. 多人同時寫入排隊鎖（防止資料覆寫）',
                '2. Concurrent Write Locking (Prevents Overwrites)'
              )}
            </p>
            <p className="mt-1 text-[11px] text-[#575C74]">
              {tx(
                'Apps Script v2.3 於預約寫入與 B～D 欄回寫全程啟用 LockService.getScriptLock()，確保多位同學同時送出預約依序寫入不互蓋。',
                'Apps Script v2.3 uses LockService.getScriptLock() on all reservation appends and Columns B–D write-backs so simultaneous bookings queue safely.'
              )}
            </p>
          </div>
          <div className="rounded-xl border border-[#E2DFEB] bg-white p-3">
            <p className="font-bold text-[#151C50]">
              {tx(
                '3. 照片自動壓縮 + 清單分頁與延遲載入',
                '3. Auto Image Compression + Pagination & Lazy Loading'
              )}
            </p>
            <p className="mt-1 text-[11px] text-[#575C74]">
              {tx(
                'AI 辦公室上傳照片前會自動壓縮至寬度 800px 以內（約 50～150 KB）；首頁清單啟用分頁（每頁 12 件）與 loading="lazy"，避免數十張圖拖垮手機瀏覽器。',
                'AI Office photo uploads auto-compress under 800px (~50–150 KB), while the main catalog paginates 12 items per page with native lazy loading.'
              )}
            </p>
          </div>
          <div className="rounded-xl border border-[#E2DFEB] bg-white p-3">
            <p className="font-bold text-[#151C50]">
              {tx(
                '4. 防連點鎖定、離線暫存與安全 API 架構',
                '4. Double-Submit Guards, Offline Retry & Server-Only Keys'
              )}
            </p>
            <p className="mt-1 text-[11px] text-[#575C74]">
              {tx(
                '預約與 AI 送出按鈕會即時鎖定防連點，遇 429/503 限流提供友善重試提示；預約失敗時會自動暫存本機供補傳，Gemini API Key 嚴格留存伺服器端。',
                'Submission buttons lock during requests, 429/503 throttling surfaces friendly retry prompts, failed bookings queue locally for retry, and API keys stay server-side.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 6-Step School Handover Checklist */}
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-bold text-[#151C50]">
            {tx('移交學校 6 步驟檢核清單（含 Firebase 轉移）', '6-Step School Handover Checklist (incl. Firebase)')}
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-[#69056E]">
            {tx(
              `已完成 ${checkedSteps.length} / ${HANDOVER_STEPS.length}`,
              `Completed ${checkedSteps.length} / ${HANDOVER_STEPS.length}`
            )}
          </span>
        </div>
        <div className="space-y-2">
          {HANDOVER_STEPS.map((step) => {
            const done = checkedSteps.includes(step.id);
            return (
              <label
                key={step.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                  done
                    ? 'border-[#B2D9DA] bg-[#E6F4F4]'
                    : 'border-[#E2DFEB] bg-white hover:bg-[#F8F7FA]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => toggleStep(step.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#69056E]"
                />
                <div>
                  <div
                    className={`font-semibold ${
                      done ? 'text-[#00666A] line-through' : 'text-[#151C50]'
                    }`}
                  >
                    {tx(step.titleZh, step.titleEn)}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#575C74]">
                    {tx(step.detailZh, step.detailEn)}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* Resource & Growth Roadmap Table */}
      <section className="border-t border-[#E2DFEB] pt-4">
        <h3 className="mb-2 text-sm font-bold text-[#151C50]">
          {tx('學校免費資源額度與長期擴充備案', 'Free-Tier Quotas & Long-Term Scaling Roadmap')}
        </h3>
        <div className="overflow-x-auto rounded-xl border border-[#E2DFEB]">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-[#F8F7FA] text-[#575C74]">
              <tr>
                <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('項目', 'Area')}</th>
                <th className="whitespace-nowrap px-3 py-2 font-medium">
                  {tx('建議免費方案', 'Recommended Tier')}
                </th>
                <th className="px-3 py-2 font-medium">
                  {tx('長期維運與升級備案', 'Maintenance & Upgrade Path')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9F2]">
              <tr>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#151C50]">
                  {tx('網站託管', 'Web Hosting')}
                </td>
                <td className="px-3 py-2">
                  {tx('Cloudflare Pages / 校內伺服器', 'Cloudflare Pages / School Server')}
                </td>
                <td className="px-3 py-2 text-[#575C74]">
                  {tx(
                    '靜態頻寬免費且免維運，可綁定校網子網域（如 lost.學校網域）。',
                    'Zero-cost bandwidth with minimal ops; easily maps to a school subdomain (e.g. lost.school.edu).'
                  )}
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#151C50]">
                  {tx('資料庫容量', 'Database Capacity')}
                </td>
                <td className="px-3 py-2">
                  {tx('學校 Workspace Google Sheets', 'School Workspace Google Sheets')}
                </td>
                <td className="px-3 py-2 text-[#575C74]">
                  {tx(
                    '上限 1,000 萬儲存格；建議每學期末將已下架舊資料移至封存分頁，保持主表輕量。',
                    'Up to 10M cells; archive delisted rows at the end of each semester to keep the active tab fast.'
                  )}
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#151C50]">
                  {tx('管理員驗證與權限資料庫', 'Admin Auth & Roster DB')}
                </td>
                <td className="px-3 py-2">Firebase Auth + Cloud Firestore</td>
                <td className="px-3 py-2 text-[#575C74]">
                  {tx(
                    '已啟用 Google 登入驗證與白名單稽核（admins / adminAllowlist / adminAuditLogs）；交接時直接移交 Firebase 專案 Owner 或部署 firestore.rules 至學校新專案即可。',
                    'Active for Google Sign-In admin verification and audit logs (admins / adminAllowlist / adminAuditLogs); transfer Firebase Project Owner or deploy firestore.rules to a new school project.'
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Handover Contact Email */}
      <section className="rounded-2xl border border-[#D6D1E4] bg-[#F8F7FA] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#151C50]">
            <Mail className="h-4 w-4 shrink-0 text-[#69056E]" />
            <span className="font-bold">
              {tx('系統移交與技術聯絡 Email：', 'System Handover & Contact Email:')}
            </span>
          </div>
          <a
            href={`mailto:${DEFAULT_TEACHER_EMAIL}`}
            className="font-mono text-xs font-semibold text-[#00868B] underline-offset-2 transition-colors hover:text-[#69056E] hover:underline"
          >
            {DEFAULT_TEACHER_EMAIL}
          </a>
        </div>
      </section>
    </div>
  );
}
