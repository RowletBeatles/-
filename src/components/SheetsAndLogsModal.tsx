import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_DEFINITIONS } from '../data/categories';
import {
  APPS_SCRIPT_TEMPLATE,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_TEACHER_EMAIL,
} from '../data/seedItems';
import type {
  BradyHistoryEntry,
  DelistPolicyConfig,
  ExcelLinkMeta,
  LostItem,
  ReservationEntry,
  SearchLogEntry,
  SheetsConfig,
  UnavailableDateRule,
} from '../types';
import {
  buildColumnsBDWritebackPayload,
  collectExtraHeaders,
  exportItemsToExcelCsv,
  exportItemsToTsv,
  exportSearchLogsToCsv,
  formatAppsScriptEndpoint,
  formatDateTime,
  formatUnavailableRuleLabel,
  getRowsPendingBDWriteback,
  mergeLostItems,
  parseGoogleSheetCsv,
  parseTabularRows,
  resolveImageUrlForExport,
  type AnalyzedRowWriteback,
} from '../utils/lostFoundLogic';
import {
  AdminDelistPanel,
  HandoverAndResiliencePanel,
  ReservationsPanel,
} from './DelistingAndHandoverPanels';
import { LanguageToggleButton, useI18n } from './I18nContext';
import { KcisLogo1GoldenEmblem, KcisLogo3MinimalistSymbol } from './KcisLogos';
import {
  AnimatedCounter,
  ScrollProgressBar,
  useMotionPreferences,
} from './KcisMotion';
import { OrcaMascotSvg } from './OrcaMascot';
import { AdminAccessPanel } from './AdminAccessPanel';
import {
  AdminChangePasscodeModal,
  type VaultCredentialMode,
} from './AdminAuthGate';
import { AdminItemEditorPanel } from './AdminItemEditorPanel';
import { AdminStatsReportPanel } from './AdminStatsReportPanel';
import { translateMainCategory, translateSubCategory } from '../utils/i18n';

export type AdminModalTab =
  | 'sheets'
  | 'items'
  | 'delist'
  | 'reservations'
  | 'stats'
  | 'logs'
  | 'access'
  | 'plan';

interface SheetsAndLogsModalProps {
  open: boolean;
  pageMode?: boolean;
  initialTab: AdminModalTab;
  onClose: () => void;
  items: LostItem[];
  delistedCount?: number;
  viewCount: number;
  searchLogs: SearchLogEntry[];
  onClearSearchLogs: () => void;
  aiHistory?: BradyHistoryEntry[];
  onClearAiHistory?: () => void;
  reservations: ReservationEntry[];
  onRetrySyncReservation: (entry: ReservationEntry) => Promise<void>;
  onWithdrawReservation: (entry: ReservationEntry) => Promise<void>;
  onCompleteReservation: (entry: ReservationEntry) => Promise<void>;
  onDeleteReservationRecord: (entryId: string) => void;
  onClearReservations: () => void;
  deletedItemIds?: string[];
  delistPolicy: DelistPolicyConfig;
  onUpdateDelistPolicy: (next: DelistPolicyConfig) => void;
  onToggleManualDelist: (itemId: string, delist: boolean) => void;
  onSetScheduledDelistDate: (itemId: string, dateStr: string) => void;
  onBatchManualDelist: (itemIds: string[], delist: boolean) => void;
  onUpsertItem: (item: LostItem, syncToSheet: boolean) => Promise<void>;
  onRenameItem?: (
    item: LostItem,
    newName: string
  ) => Promise<{ sheetUpdated: boolean; message: string }>;
  onDeleteCatalogItem?: (itemId: string) => Promise<void>;
  cloudSynced?: boolean;
  sheetsConfig: SheetsConfig;
  autoWriteBackError?: string;
  onClearAutoWriteBackError?: () => void;
  onUpdateSheetsConfig: (next: SheetsConfig) => void;
  onApplyImportedItems: (
    nextItems: LostItem[],
    source: SheetsConfig['sourceMode'],
    excelMeta?: ExcelLinkMeta
  ) => void;
  onResetConnectionSettings: () => void;
  adminToken?: string;
  adminCredentialMode?: VaultCredentialMode;
  adminExpiresAt?: number | null;
  onAdminTokenRotated?: (token: string, expiresAt: number) => void;
  onAdminLogout?: () => void;
  onAdminUnauthorized?: () => void;
}

function triggerCsvDownload(filename: string, csvContent: string) {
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

export function SheetsAndLogsModal({
  open,
  pageMode = false,
  initialTab,
  onClose,
  items,
  delistedCount = 0,
  viewCount,
  searchLogs,
  onClearSearchLogs,
  aiHistory = [],
  onClearAiHistory,
  reservations,
  onRetrySyncReservation,
  onWithdrawReservation,
  onCompleteReservation,
  onDeleteReservationRecord,
  onClearReservations,
  deletedItemIds = [],
  delistPolicy,
  onUpdateDelistPolicy,
  onToggleManualDelist,
  onSetScheduledDelistDate,
  onBatchManualDelist,
  onUpsertItem,
  onRenameItem,
  onDeleteCatalogItem,
  cloudSynced = false,
  sheetsConfig,
  autoWriteBackError = '',
  onClearAutoWriteBackError,
  onUpdateSheetsConfig,
  onApplyImportedItems,
  onResetConnectionSettings,
  adminToken,
  adminCredentialMode,
  adminExpiresAt,
  onAdminTokenRotated,
  onAdminLogout,
  onAdminUnauthorized,
}: SheetsAndLogsModalProps) {
  const { lang, tx } = useI18n();
  const { reducedMotion, toggleReducedMotion } = useMotionPreferences();
  const [tab, setTab] = useState<AdminModalTab>(initialTab);
  const [changePasscodeOpen, setChangePasscodeOpen] = useState(false);
  const [csvUrl, setCsvUrl] = useState(sheetsConfig.csvUrl);
  const [appsScriptUrl, setAppsScriptUrl] = useState(sheetsConfig.appsScriptUrl);
  const [teacherEmail, setTeacherEmail] = useState(
    sheetsConfig.teacherEmail || DEFAULT_TEACHER_EMAIL
  );
  const [autoSyncOnLoad, setAutoSyncOnLoad] = useState(
    sheetsConfig.autoSyncOnLoad ?? true
  );
  const [autoWriteBackBD, setAutoWriteBackBD] = useState(
    sheetsConfig.autoWriteBackBD ?? true
  );
  const [importMode, setImportMode] = useState<'sync' | 'merge' | 'replace'>('sync');
  const [syncing, setSyncing] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [testingScript, setTestingScript] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusKind, setStatusKind] = useState<'info' | 'success' | 'error'>('info');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedTsv, setCopiedTsv] = useState(false);
  const [includeFormula, setIncludeFormula] = useState(true);

  useEffect(() => {
    setCsvUrl(sheetsConfig.csvUrl);
    setAppsScriptUrl(sheetsConfig.appsScriptUrl);
    setTeacherEmail(sheetsConfig.teacherEmail || DEFAULT_TEACHER_EMAIL);
    setAutoSyncOnLoad(sheetsConfig.autoSyncOnLoad ?? true);
    setAutoWriteBackBD(sheetsConfig.autoWriteBackBD ?? true);
  }, [
    sheetsConfig.csvUrl,
    sheetsConfig.appsScriptUrl,
    sheetsConfig.teacherEmail,
    sheetsConfig.autoSyncOnLoad,
    sheetsConfig.autoWriteBackBD,
  ]);

  useEffect(() => {
    if (!open || pageMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, pageMode, onClose]);

  if (!open && !pageMode) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const originalHeaders = sheetsConfig.excelMeta?.originalHeaders ?? [];
  const extraHeaders = collectExtraHeaders(items, originalHeaders);

  const commitImportedItems = (
    incoming: LostItem[],
    sourceMode: SheetsConfig['sourceMode'],
    nextMeta?: ExcelLinkMeta,
    extraNote = ''
  ) => {
    const merged = mergeLostItems(items, incoming, importMode, {
      excludedIds: deletedItemIds,
    });
    const summary =
      importMode === 'sync'
        ? `已同步至網站：新增 ${merged.addedCount} 筆、更新 ${merged.updatedCount} 筆、同步移除 ${merged.removedCount} 筆已於試算表刪除的資料（目前共 ${merged.items.length} 筆）。`
        : importMode === 'merge'
          ? `已同步至網站：新增 ${merged.addedCount} 筆、更新 ${merged.updatedCount} 筆、保留原有 ${merged.keptCount} 筆（目前共 ${merged.items.length} 筆）。`
          : `已覆蓋網站資料，目前共 ${merged.items.length} 筆。`;
    onApplyImportedItems(merged.items, sourceMode, nextMeta);
    setStatusKind('success');
    setStatusMessage(extraNote ? `${extraNote}${summary}` : summary);
  };

  const runWriteBackBD = async (
    targetEndpoint: string,
    targetRows: Array<
      Pick<LostItem, 'id' | 'mainCategory' | 'subCategory' | 'itemSeq'> & {
        sheetRow?: number;
      }
    >
  ): Promise<{ ok: boolean; updated?: number; appended?: number; error?: string }> => {
    const payload = buildColumnsBDWritebackPayload(targetRows);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (adminToken) {
      headers.Authorization = `Bearer ${adminToken}`;
    }
    const res = await fetch('/api/sheets/log', {
      method: 'POST',
      headers,
      body: JSON.stringify({ appsScriptUrl: targetEndpoint, payload }),
    });
    if (res.status === 401) {
      onAdminUnauthorized?.();
      return {
        ok: false,
        error: tx(
          '管理員驗證已逾時，請重新驗證身份。',
          'Admin session expired. Please verify again.'
        ),
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      updated?: number;
      appended?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error:
          data.error ||
          '回寫 B～D 欄失敗，請確認 Apps Script 部署權限已設為「所有人」。',
      };
    }
    return { ok: true, updated: data.updated, appended: data.appended };
  };

  const finalizeSyncAndAutoWriteBack = async (
    parsedItems: LostItem[],
    analyzedRows: AnalyzedRowWriteback[],
    nextConfigBase: SheetsConfig,
    nextMeta: ExcelLinkMeta,
    syncPrefix: string
  ) => {
    const merged = mergeLostItems(items, parsedItems, importMode, {
      excludedIds: deletedItemIds,
    });
    onApplyImportedItems(merged.items, 'google-sheet', nextMeta);
    const removedNote =
      merged.removedCount > 0
        ? `（同步移除 ${merged.removedCount} 筆已從試算表刪除的遺失物）`
        : '';

    const pendingBD = getRowsPendingBDWriteback(analyzedRows);
    const endpoint = nextConfigBase.appsScriptUrl;

    if (autoWriteBackBD && endpoint && pendingBD.length > 0) {
      setStatusKind('info');
      setStatusMessage(
        `${syncPrefix}正在將分析完成的 ${pendingBD.length} 列資料回寫至 B～D 欄（總分類、細項分類、個體）…`
      );
      try {
        const wb = await runWriteBackBD(endpoint, pendingBD);
        if (wb.ok) {
          onClearAutoWriteBackError?.();
          onUpdateSheetsConfig({
            ...nextConfigBase,
            lastWriteBackAt: new Date().toISOString(),
            excelMeta: nextMeta,
          });
          setStatusKind('success');
          setStatusMessage(
            `${syncPrefix}已自動將 ${pendingBD.length} 列分析結果回寫至 Google Sheets B～D 欄（更新 ${wb.updated ?? pendingBD.length} 列，保留 E 欄原圖）！`
          );
          return;
        }
        onUpdateSheetsConfig({
          ...nextConfigBase,
          excelMeta: nextMeta,
        });
        setStatusKind('error');
        setStatusMessage(
          `${syncPrefix}網站已更新（共 ${merged.items.length} 筆），但自動回寫 B～D 欄失敗：${wb.error}`
        );
        return;
      } catch {
        onUpdateSheetsConfig({
          ...nextConfigBase,
          excelMeta: nextMeta,
        });
        setStatusKind('error');
        setStatusMessage(
          `${syncPrefix}網站已更新（共 ${merged.items.length} 筆），但自動回寫 B～D 欄逾時，請稍後再試。`
        );
        return;
      }
    }

    onUpdateSheetsConfig({
      ...nextConfigBase,
      excelMeta: nextMeta,
    });
    const bdNote =
      pendingBD.length === 0
        ? 'B～D 欄資料皆已是最新。'
        : `偵測到 ${pendingBD.length} 列待補齊 B～D 欄。`;
    setStatusKind('success');
    setStatusMessage(
      `${syncPrefix}網站目前共 ${merged.items.length} 筆${removedNote}。${bdNote}`
    );
  };

  const handleSyncRemote = async () => {
    const trimmed = csvUrl.trim();
    if (!trimmed) {
      setStatusKind('error');
      setStatusMessage(
        '請先貼上你的 Google Sheets 分享網址或 CSV 發佈連結（權限設為「知道連結的使用者皆可檢視」）。'
      );
      return;
    }

    setSyncing(true);
    onClearAutoWriteBackError?.();
    setStatusMessage('正在從 Google Sheets 讀取最新資料、圖片並分析編號…');
    setStatusKind('info');
    setWarnings([]);

    try {
      const res = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          appsScriptUrl: formatAppsScriptEndpoint(appsScriptUrl),
          forceRefresh: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mode?: 'xlsx' | 'text';
        rows?: string[][];
        rowImages?: Record<number, string>;
        imageCount?: number;
        unavailableSheetName?: string;
        unavailableRules?: UnavailableDateRule[];
        text?: string;
        contentType?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusKind('error');
        setStatusMessage(
          data.error || '讀取失敗，請確認試算表權限已設為「知道連結者可檢視」。'
        );
        return;
      }

      const normalizedEndpoint = formatAppsScriptEndpoint(appsScriptUrl);
      if (normalizedEndpoint !== appsScriptUrl) {
        setAppsScriptUrl(normalizedEndpoint);
      }
      const nextConfigBase: SheetsConfig = {
        ...sheetsConfig,
        csvUrl: trimmed,
        appsScriptUrl: normalizedEndpoint,
        teacherEmail: teacherEmail.trim() || DEFAULT_TEACHER_EMAIL,
        autoSyncOnLoad,
        autoWriteBackBD,
        lastSyncedAt: new Date().toISOString(),
        sourceMode: 'google-sheet',
        unavailableSheetName:
          data.unavailableSheetName ?? sheetsConfig.unavailableSheetName,
        unavailableRules: Array.isArray(data.unavailableRules)
          ? data.unavailableRules
          : sheetsConfig.unavailableRules,
      };

      // Primary path: .xlsx export with extracted in-cell images (allowEmptyItems=true so deleting all sheet rows clears catalog)
      if (data.mode === 'xlsx' && Array.isArray(data.rows)) {
        const parsed = parseTabularRows(
          data.rows,
          {},
          0,
          data.rowImages,
          true
        );
        setWarnings(parsed.warnings);
        if (parsed.mode === 'items') {
          const nextMeta: ExcelLinkMeta = {
            ...(sheetsConfig.excelMeta ?? { originalHeaders: [] }),
            originalHeaders: Array.from(
              new Set([...originalHeaders, ...parsed.originalHeaders])
            ),
            lastUploadedAt: new Date().toISOString(),
          };
          const imgNote =
            typeof data.imageCount === 'number' && data.imageCount > 0
              ? `、${data.imageCount} 張內嵌圖檔`
              : '';
          const schedNote =
            Array.isArray(data.unavailableRules) && data.unavailableRules.length > 0
              ? `、${data.unavailableRules.length} 筆不可預約時間`
              : '';
          await finalizeSyncAndAutoWriteBack(
            parsed.items,
            parsed.analyzedWritebackRows,
            nextConfigBase,
            nextMeta,
            `已讀取並分析 Google Sheets（${parsed.items.length} 件失物${imgNote}${schedNote}）。`
          );
          return;
        }
        setStatusKind(parsed.mode === 'categories-only' ? 'info' : 'error');
        setStatusMessage(parsed.message);
        return;
      }

      if (!data.text) {
        setStatusKind('error');
        setStatusMessage('試算表沒有回傳可解析的資料。');
        return;
      }

      if (data.contentType?.includes('application/json') || data.text.trim().startsWith('{')) {
        const parsedJson = JSON.parse(data.text) as {
          items?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(parsedJson.items) && parsedJson.items.length > 0) {
          const allKeys = Array.from(
            new Set(parsedJson.items.flatMap((row) => Object.keys(row)))
          );
          const fakeCsv = [
            allKeys.map((k) => `"${String(k).replace(/"/g, '""')}"`).join(','),
            ...parsedJson.items.map((row) =>
              allKeys
                .map((k) => `"${String(row[k] ?? '').replace(/"/g, '""')}"`)
                .join(',')
            ),
          ].join('\n');
          const parsed = parseGoogleSheetCsv(fakeCsv);
          setWarnings(parsed.warnings);
          if (parsed.mode === 'items') {
            const nextMeta: ExcelLinkMeta = {
              ...(sheetsConfig.excelMeta ?? { originalHeaders: [] }),
              originalHeaders: Array.from(
                new Set([...originalHeaders, ...parsed.originalHeaders])
              ),
              lastUploadedAt: new Date().toISOString(),
            };
            await finalizeSyncAndAutoWriteBack(
              parsed.items,
              parsed.analyzedWritebackRows,
              nextConfigBase,
              nextMeta,
              '已讀取並分析 Google Sheets。'
            );
            return;
          }
        }
      }

      const parsed = parseGoogleSheetCsv(data.text, {}, true);
      setWarnings(parsed.warnings);
      if (parsed.mode === 'items') {
        const nextMeta: ExcelLinkMeta = {
          ...(sheetsConfig.excelMeta ?? { originalHeaders: [] }),
          originalHeaders: Array.from(
            new Set([...originalHeaders, ...parsed.originalHeaders])
          ),
          lastUploadedAt: new Date().toISOString(),
        };
        await finalizeSyncAndAutoWriteBack(
          parsed.items,
          parsed.analyzedWritebackRows,
          nextConfigBase,
          nextMeta,
          '已讀取並分析 Google Sheets。'
        );
      } else {
        setStatusKind(parsed.mode === 'categories-only' ? 'info' : 'error');
        setStatusMessage(parsed.message);
      }
    } catch {
      setStatusKind('error');
      setStatusMessage('連線發生錯誤，請檢查試算表網址與網路狀態。');
    } finally {
      setSyncing(false);
    }
  };

  const handlePushImagesToSheet = async () => {
    const endpoint = formatAppsScriptEndpoint(appsScriptUrl);
    if (!endpoint) {
      setStatusKind('error');
      setStatusMessage(
        '請先貼上 Google Apps Script Web App 網址或部署 ID（AKfycb...），才能將分析後的 B～D 欄資料回寫至 Google Sheets。'
      );
      return;
    }
    if (endpoint !== appsScriptUrl) {
      setAppsScriptUrl(endpoint);
    }

    setPushing(true);
    onClearAutoWriteBackError?.();
    setStatusKind('info');
    setStatusMessage('正在分析所有編號並回寫 B～D 欄（總分類、細項分類、個體）至 Google Sheets…');
    try {
      const wb = await runWriteBackBD(endpoint, items);
      if (!wb.ok) {
        setStatusKind('error');
        setStatusMessage(
          wb.error || '寫回 Google Sheets 失敗，請確認 Apps Script 部署權限已設為「所有人」。'
        );
        return;
      }
      onUpdateSheetsConfig({
        ...sheetsConfig,
        csvUrl: csvUrl.trim(),
        appsScriptUrl: endpoint,
        autoSyncOnLoad,
        autoWriteBackBD,
        lastSyncedAt: new Date().toISOString(),
        lastWriteBackAt: new Date().toISOString(),
      });
      const detail =
        typeof wb.updated === 'number' || typeof wb.appended === 'number'
          ? `（更新 ${wb.updated ?? 0} 列、新增 ${wb.appended ?? 0} 列，保留 E 欄原圖）`
          : '（已保留 E 欄原圖）';
      setStatusKind('success');
      setStatusMessage(
        `已完成分析並回寫 ${items.length} 筆 B～D 欄資料（總分類、細項分類、個體）至 Google Sheets！${detail}`
      );
    } catch {
      setStatusKind('error');
      setStatusMessage('回寫逾時或網路異常，請確認 Apps Script 部署狀態後再試一次。');
    } finally {
      setPushing(false);
    }
  };

  const handleTestAppsScript = async () => {
    const endpoint = formatAppsScriptEndpoint(appsScriptUrl);
    if (!endpoint) {
      setStatusKind('error');
      setStatusMessage('請先貼上 Google Apps Script Web App 網址（結尾為 /exec）或部署 ID。');
      return;
    }
    if (endpoint !== appsScriptUrl) {
      setAppsScriptUrl(endpoint);
    }

    setTestingScript(true);
    onClearAutoWriteBackError?.();
    setStatusKind('info');
    setStatusMessage('正在測試 Google Apps Script 連線與權限…');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch('/api/sheets/test-script', {
        method: 'POST',
        headers,
        body: JSON.stringify({ appsScriptUrl: endpoint }),
      });
      if (res.status === 401) {
        onAdminUnauthorized?.();
        setStatusKind('error');
        setStatusMessage(
          tx(
            '管理員驗證已逾時，請重新驗證身份。',
            'Admin session expired. Please verify again.'
          )
        );
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        sheetName?: string;
        reservationSheetName?: string;
        rows?: number;
        version?: string;
        calendarOk?: boolean;
        calendarName?: string;
        calendarError?: string;
        mailQuota?: number;
        triggerActive?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusKind('error');
        setStatusMessage(data.error || 'Apps Script 測試連線失敗，請檢查部署權限與程式碼版本。');
        return;
      }
      onUpdateSheetsConfig({
        ...sheetsConfig,
        csvUrl: csvUrl.trim(),
        appsScriptUrl: endpoint,
        teacherEmail: teacherEmail.trim() || DEFAULT_TEACHER_EMAIL,
        autoSyncOnLoad,
        autoWriteBackBD,
      });

      const ver = data.version || '';
      const sheetInfo = data.sheetName
        ? `工作表「${data.sheetName}」（${data.rows ?? 0} 列）`
        : '已連線試算表';

      if (
        ver !== '2.3' &&
        ver !== '2.4' &&
        ver !== '2.5' &&
        ver !== '2.6' &&
        ver !== '2.7'
      ) {
        setStatusKind('error');
        setStatusMessage(
          `${sheetInfo}連線成功，但偵測到目前部署仍為舊版（${ver || 'v2.1 以下'}），尚未啟用失物命名自動回寫、預約即時雙向通知（老師＋學生校園信箱）、Google 日曆與完成預約永久刪除功能！請複製下方 v2.7 範本 → 執行 authorizeAllPermissions → 選「新版本」重新部署。`
        );
        return;
      }

      if (data.calendarOk === false) {
        setStatusKind('error');
        setStatusMessage(
          `Apps Script v${ver} 試算表已連線（${sheetInfo}），但 Google 日曆連動失敗：${data.calendarError || '尚未授權 CalendarApp 權限'}。請到 Apps Script 編輯器執行一次「authorizeAllPermissions」並在權限視窗點「允許」日曆存取，再以「新版本」重新部署！`
        );
        return;
      }

      const calNote = data.calendarName
        ? `｜Google 日曆已連線：「${data.calendarName}」`
        : '｜Google 日曆已就緒';
      const triggerNote = data.triggerActive
        ? '｜每日 08:00 通知排程：已啟用'
        : '｜每日 08:00 排程：尚未啟用（請執行一次 authorizeAllPermissions）';
      const quotaNote =
        typeof data.mailQuota === 'number' && data.mailQuota >= 0
          ? `｜今日剩餘寄信額度：${data.mailQuota}`
          : '';
      const upgradeHint =
        ver !== '2.7'
          ? '（提示：可升級至下方 v2.7 以啟用「失物命名自動回寫 Google Sheets 物品名稱欄」）'
          : '';

      setStatusKind(data.triggerActive === false || ver !== '2.7' ? 'info' : 'success');
      setStatusMessage(
        `Apps Script v${ver} 連線成功！${sheetInfo}${calNote}${triggerNote}${quotaNote}。${upgradeHint}`
      );
    } catch {
      setStatusKind('error');
      setStatusMessage('測試連線逾時，請確認網路與網址。');
    } finally {
      setTestingScript(false);
    }
  };

  const handleLocalCsvUpload = async (file?: File) => {
    if (!file) return;
    setWarnings([]);
    try {
      const text = await file.text();
      const parsed = parseGoogleSheetCsv(text);
      setWarnings(parsed.warnings);
      if (parsed.mode !== 'items') {
        setStatusKind(parsed.mode === 'categories-only' ? 'info' : 'error');
        setStatusMessage(parsed.message);
        return;
      }
      commitImportedItems(
        parsed.items,
        'uploaded-csv',
        {
          fileName: file.name,
          sheetName: 'Items',
          originalHeaders: Array.from(
            new Set([...originalHeaders, ...parsed.originalHeaders])
          ),
          lastUploadedAt: new Date().toISOString(),
        },
        `已匯入 CSV 備份「${file.name}」。`
      );
    } catch {
      setStatusKind('error');
      setStatusMessage('無法讀取 CSV 檔案。');
    }
  };

  const handleCopyTsv = async () => {
    try {
      await navigator.clipboard.writeText(
        exportItemsToTsv(items, origin, originalHeaders)
      );
      setCopiedTsv(true);
      setTimeout(() => setCopiedTsv(false), 1800);
    } catch {
      setStatusKind('error');
      setStatusMessage('瀏覽器未允許複製，請改用下載 CSV。');
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      setStatusKind('error');
      setStatusMessage('瀏覽器未允許複製，請手動選取複製。');
    }
  };

  const activeCount = Math.max(0, items.length - delistedCount);

  const tabItems = [
    { id: 'sheets' as const, label: tx('Sheets 連動', 'Sheets Sync') },
    { id: 'items' as const, label: tx('失物管理', 'Add / Edit Items') },
    { id: 'delist' as const, label: tx('後台下架', 'Delisting') },
    {
      id: 'reservations' as const,
      label:
        reservations.length > 0
          ? tx(`預約紀錄 (${reservations.length})`, `Reservations (${reservations.length})`)
          : tx('預約紀錄', 'Reservations'),
    },
    { id: 'stats' as const, label: tx('統計報表', 'Statistics') },
    { id: 'logs' as const, label: tx('搜尋紀錄', 'Search Logs') },
    { id: 'access' as const, label: tx('鑰匙金庫', 'Key Vault') },
    { id: 'plan' as const, label: tx('交接與說明', 'Handover') },
  ];

  const mainPanelsContent = (
    <div key={tab} className="kcis-tab-panel">
      {tab === 'sheets' && (
        <div className="space-y-5">
          {/* Primary Google Sheets Binding Card */}
          <div className="space-y-4 rounded-2xl border border-[#E2DFEB] bg-[#F8F7FA] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
                  <FileSpreadsheet className="h-4 w-4 text-[#69056E]" />
                  <span>{tx('已綁定 Google Sheets 試算表', 'Connected Google Sheets Spreadsheet')}</span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#575C74]">
                  {tx('對應欄位：', 'Columns: ')}
                  <span className="font-mono font-medium">
                    {tx('編號 | 總分類 | 細項分類 | 個體 | 圖片', 'Code | Main Category | Subcategory | Seq | Image')}
                  </span>
                  {sheetsConfig.lastSyncedAt
                    ? ` · ${tx('上次同步：', 'Last synced: ')}${formatDateTime(sheetsConfig.lastSyncedAt)}`
                    : tx(
                        ' · 開啟網站會自動從你的試算表讀取最新編號',
                        ' · Auto-syncs latest codes from your spreadsheet on load'
                      )}
                </p>
              </div>
              <a
                href={csvUrl.trim() || DEFAULT_GOOGLE_SHEET_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#D6D1E4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#00868B] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E]"
              >
                <span>{tx('開啟試算表', 'Open Sheet')}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="sheets-csv-url"
                      className="mb-1 block text-xs font-semibold text-[#151C50]"
                    >
                      {tx(
                        '1. 讀取來源：Google Sheets 分享網址 / CSV 發佈連結',
                        '1. Read Source: Google Sheets Share URL / Published CSV Link'
                      )}
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="sheets-csv-url"
                        type="url"
                        value={csvUrl}
                        onChange={(e) => setCsvUrl(e.target.value)}
                        placeholder="https://docs.google.com/spreadsheets/d/..."
                        className="flex-1 rounded-lg border border-[#D6D1E4] bg-white px-3 py-2 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                      />
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={handleSyncRemote}
                        className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#69056E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-50"
                      >
                        <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                        <span>{tx('立即同步讀取', 'Sync Now')}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="apps-script-url"
                      className="mb-1 block text-xs font-semibold text-[#151C50]"
                    >
                      {tx(
                        '2. 回寫目標：Google Apps Script Web App 網址或部署 ID',
                        '2. Write-back Target: Google Apps Script Web App URL or Deployment ID'
                      )}
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="apps-script-url"
                        type="text"
                        value={appsScriptUrl}
                        onChange={(e) => setAppsScriptUrl(e.target.value)}
                        placeholder={tx(
                          'https://script.google.com/macros/s/.../exec 或貼上 AKfycb... 部署 ID',
                          'https://script.google.com/macros/s/.../exec or AKfycb... deployment ID'
                        )}
                        className="flex-1 rounded-lg border border-[#D6D1E4] bg-white px-3 py-2 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                      />
                      <button
                        type="button"
                        disabled={testingScript || pushing}
                        onClick={handleTestAppsScript}
                        className="flex items-center justify-center whitespace-nowrap rounded-lg border border-[#D6D1E4] bg-white px-3 py-2 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E] disabled:opacity-50"
                      >
                        {testingScript
                          ? tx('測試中…', 'Testing…')
                          : tx('測試連線', 'Test Connection')}
                      </button>
                      <button
                        type="button"
                        disabled={pushing || testingScript}
                        onClick={handlePushImagesToSheet}
                        className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#00868B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#00666A] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          {pushing
                            ? tx('回寫中…', 'Writing…')
                            : tx('分析並回寫 B～D 欄', 'Write Columns B–D')}
                        </span>
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#575C74]">
                      {tx(
                        '分析編號後自動回寫 B～D 欄（保留原圖）；預約會同步寫入「預約紀錄／工作表2」與 Google 日曆，並於預約日當天早上 08:00 自動通知老師。',
                        'Decoded codes auto-fill Columns B–D while preserving Column E images. Reservations sync to Sheets & Calendar with automated 08:00 teacher emails.'
                      )}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-notify-email"
                      className="mb-1 block text-xs font-semibold text-[#151C50]"
                    >
                      {tx(
                        '3. 預約日 08:00 通知老師 Email（移交學校時可更換為學校公務信箱）',
                        '3. 08:00 Pickup-Day Teacher Notification Email'
                      )}
                    </label>
                    <input
                      id="teacher-notify-email"
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      placeholder={DEFAULT_TEACHER_EMAIL}
                      className="w-full rounded-lg border border-[#D6D1E4] bg-white px-3 py-2 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                    />
                  </div>

                  {/* Synced 「可預約時間」 schedule preview */}
                  <div className="rounded-xl border border-[#E2DFEB] bg-white px-3.5 py-2.5 text-xs text-[#575C74]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#151C50]">
                        {tx(
                          `已連動「${sheetsConfig.unavailableSheetName || '可預約時間'}」排除清單`,
                          `Synced Blocked Dates Sheet: "${sheetsConfig.unavailableSheetName || '可預約時間'}"`
                        )}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#69056E]">
                        {tx('週末自動排除 · 預約上限二個月', 'Weekends Excluded · 2-Month Max Window')}
                      </span>
                    </div>
                    {sheetsConfig.unavailableRules && sheetsConfig.unavailableRules.length > 0 ? (
                      <p className="mt-1 text-[11px] leading-relaxed text-[#575C74]">
                        {tx(
                          `已同步 ${sheetsConfig.unavailableRules.length} 筆不可預約時間：`,
                          `Synced ${sheetsConfig.unavailableRules.length} blocked rule(s): `
                        )}
                        {sheetsConfig.unavailableRules.map(formatUnavailableRuleLabel).join(lang === 'en' ? ', ' : '、')}
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-[#6F748C]">
                        {tx(
                          '在試算表「可預約時間」分頁填入單日（如 2026/12/25）或區間（如 2027/1/20–2027/2/10）後，點「立即同步讀取」即可自動排除。',
                          'Add single dates or ranges in the blocked-dates tab and click "Sync Now" to exclude them from the reservation calendar.'
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {/* Merge mode + Auto-sync / Auto B-D write-back toggles */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DFEB] pt-3 text-xs text-[#202331]">
                  <div className="flex flex-wrap items-center gap-4 font-medium">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="sheets-import-mode"
                        value="sync"
                        checked={importMode === 'sync'}
                        onChange={() => setImportMode('sync')}
                        className="accent-[#69056E]"
                      />
                      <span>{tx('完全同步（試算表刪除即移除）', 'Mirror Sheet (Remove Deleted)')}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="sheets-import-mode"
                        value="merge"
                        checked={importMode === 'merge'}
                        onChange={() => setImportMode('merge')}
                        className="accent-[#69056E]"
                      />
                      <span>{tx('僅加入／更新（保留原有）', 'Merge / Keep Existing')}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="sheets-import-mode"
                        value="replace"
                        checked={importMode === 'replace'}
                        onChange={() => setImportMode('replace')}
                        className="accent-[#69056E]"
                      />
                      <span>{tx('完全覆蓋', 'Replace All')}</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={autoSyncOnLoad}
                        onChange={(e) => setAutoSyncOnLoad(e.target.checked)}
                        className="accent-[#69056E]"
                      />
                      <span>{tx('開啟網站時自動同步', 'Auto-sync on load')}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[#151C50]">
                      <input
                        type="checkbox"
                        checked={autoWriteBackBD}
                        onChange={(e) => setAutoWriteBackBD(e.target.checked)}
                        className="accent-[#00868B]"
                      />
                      <span>{tx('分析編號後自動回寫 B～D 欄', 'Auto-write Columns B–D')}</span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = formatAppsScriptEndpoint(appsScriptUrl);
                      setAppsScriptUrl(normalized);
                      onUpdateSheetsConfig({
                        ...sheetsConfig,
                        csvUrl: csvUrl.trim(),
                        appsScriptUrl: normalized,
                        teacherEmail: teacherEmail.trim() || DEFAULT_TEACHER_EMAIL,
                        autoSyncOnLoad,
                        autoWriteBackBD,
                      });
                      setStatusKind('success');
                      setStatusMessage(
                        tx(
                          '已儲存 Google Sheets、Apps Script 與通知信箱設定。',
                          'Saved Google Sheets, Apps Script, and notification email settings.'
                        )
                      );
                    }}
                    className="rounded-lg bg-[#151C50] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0E133B]"
                  >
                    {tx('儲存綁定設定', 'Save Settings')}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyTsv}
                    className="flex items-center gap-1.5 rounded-lg border border-[#D6D1E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7]"
                  >
                    {copiedTsv ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#00868B]" />
                        <span>{tx('已複製表格', 'Copied TSV')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{tx('複製貼上至 Sheets', 'Copy for Sheets')}</span>
                      </>
                    )}
                  </button>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D1E4] bg-white px-3 py-1.5 text-xs font-medium text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{tx('匯入 CSV 備份', 'Import CSV')}</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="sr-only"
                      onChange={(e) => {
                        void handleLocalCsvUpload(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCsvDownload(
                        'lost-found-sheets.csv',
                        exportItemsToExcelCsv(
                          items,
                          origin,
                          includeFormula,
                          originalHeaders
                        )
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-[#D6D1E4] bg-white px-3 py-1.5 text-xs font-medium text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{tx('下載 CSV', 'Download CSV')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetConnectionSettings}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{tx('重設預設連線', 'Reset Connection Defaults')}</span>
                  </button>
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-[#575C74]">
                  <input
                    type="checkbox"
                    checked={includeFormula}
                    onChange={(e) => setIncludeFormula(e.target.checked)}
                    className="accent-[#69056E]"
                  />
                  <span>
                    {tx(
                      '匯出 CSV 時附加 =IMAGE() 預覽公式欄',
                      'Include =IMAGE() preview formula column when exporting CSV'
                    )}
                  </span>
                </label>
              </div>

              {(statusMessage || autoWriteBackError) && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                    statusMessage
                      ? statusKind === 'success'
                        ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                        : statusKind === 'error'
                          ? 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                          : 'border-[#E2DFEB] bg-[#F8F7FA] text-[#575C74]'
                      : 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                  }`}
                >
                  <p className="font-medium">
                    {statusMessage || `上次自動回寫 B～D 欄未完成：${autoWriteBackError}`}
                  </p>
                  {/doPost|401|所有人|權限|日曆|舊版/.test(statusMessage || autoWriteBackError) && (
                    <div className="mt-2.5 rounded-lg border border-[#DFB7C8] bg-white/95 p-3 text-[11px] text-[#202331]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#800D40]">
                          快速修復「Google 日曆聯動失敗／舊版／權限未公開」3 步驟：
                        </p>
                        <button
                          type="button"
                          onClick={handleCopyScript}
                          className="rounded-md bg-[#69056E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#4E0352]"
                        >
                          {copiedScript ? '已複製 v2.7 範本' : '一鍵複製 v2.7 範本'}
                        </button>
                      </div>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                        <li>
                          在 Google Sheets 點「擴充功能 → Apps Script」，按{' '}
                          <span className="font-mono font-semibold">Ctrl+A</span>{' '}
                          清空原本的程式碼後貼上最新 <span className="font-mono font-semibold">v2.7</span> 範本，按{' '}
                          <span className="font-mono font-semibold">Ctrl+S</span> 儲存。
                        </li>
                        <li>
                          於上方函式選單選{' '}
                          <span className="font-mono font-semibold">authorizeAllPermissions</span>{' '}
                          點「執行」，在 Google 授權視窗允許<span className="font-semibold">試算表、Google 日曆與寄信</span>權限（升級後必須重跑一次，日曆權限才會生效！）。
                        </li>
                        <li>
                          右上角「部署 → 管理部署作業 → 編輯（鉛筆）」→ 版本務必切換為
                          <span className="font-semibold">「新版本」</span>、誰可以存取選
                          <span className="font-semibold">「所有人」</span>→ 按「部署」，再回此頁按「測試連線」確認日曆顯示已連線。
                        </li>
                      </ol>
                    </div>
                  )}
                  {warnings.length > 0 && (
                    <ul className="mt-1 list-disc pl-4">
                      {warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Live preview table */}
              <div>
                <h3 className="mb-2 text-xs font-bold text-[#151C50]">
                  {tx(
                    `目前網站與 Sheets 同步預覽（${items.length} 筆 · 回寫範圍：B～D 欄與 F 欄物品名稱）`,
                    `Live Sheet Sync Preview (${items.length} items · Write-back: Cols B–D & Col F Name)`
                  )}
                </h3>
                <div className="overflow-x-auto rounded-xl border border-[#E2DFEB]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F7FA] text-[#575C74]">
                      <tr>
                        <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('A 編號', 'A Code')}</th>
                        {extraHeaders.map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2 font-medium text-[#69056E]">
                            {h}
                          </th>
                        ))}
                        <th className="whitespace-nowrap px-3 py-2 font-medium text-[#00868B]">{tx('B 總分類', 'B Category')}</th>
                        <th className="whitespace-nowrap px-3 py-2 font-medium text-[#00868B]">{tx('C 細項分類', 'C Subcategory')}</th>
                        <th className="whitespace-nowrap px-3 py-2 font-medium text-[#00868B]">{tx('D 個體', 'D Seq')}</th>
                        <th className="whitespace-nowrap px-3 py-2 font-medium">{tx('E 圖片（保留原圖）', 'E Image (Preserved)')}</th>
                        <th className="whitespace-nowrap px-3 py-2 font-medium text-[#69056E]">{tx('F 物品名稱', 'F Item Name')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE9F2]">
                      {items.map((it) => (
                        <tr key={it.id} className="hover:bg-[#F8F7FA]">
                          <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#00868B]">
                            {it.id}
                          </td>
                          {extraHeaders.map((h) => (
                            <td key={h} className="whitespace-nowrap px-3 py-2 text-[#202331]">
                              {it.extraColumns?.[h] || '—'}
                            </td>
                          ))}
                          <td className="whitespace-nowrap px-3 py-2 text-[#202331]">
                            {translateMainCategory(it.mainCategory, lang)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[#202331]">
                            {translateSubCategory(it.subCategory, lang)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-[#575C74]">
                            {it.itemSeq}
                          </td>
                          <td className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px] text-[#575C74]">
                            {it.imageUrl?.startsWith('/api/sheets/image/') ? (
                              <span className="inline-flex items-center gap-1.5 font-sans text-xs text-[#00868B]">
                                <img
                                  src={it.imageUrl}
                                  alt={it.id}
                                  className="h-5 w-5 rounded border border-[#E2DFEB] bg-[#F8F7FA] object-contain"
                                />
                                <span>{tx('已同步儲存格圖檔', 'Synced Cell Image')}</span>
                              </span>
                            ) : (
                              resolveImageUrlForExport(it.imageUrl, origin) || '—'
                            )}
                          </td>
                          <td className="max-w-[180px] truncate px-3 py-2 font-medium text-[#151C50]">
                            {it.name}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Copyable Apps Script template */}
              <div className="border-t border-[#E2DFEB] pt-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#151C50]">
                    {tx(
                      'Google Apps Script v2.7 完整程式碼（含失物命名自動回寫「物品名稱」欄、預約即時通知老師與學生校園信箱、完成預約刪除試算表列、撤回預約同步、Google 日曆、08:00 提醒與可預約時間排除）',
                      'Google Apps Script v2.7 Full Template (Auto Item Naming Write-back, Instant Teacher & Student Campus Email Notice, Sheet Row Delete on Complete, Withdraw Sync, Calendar, 08:00 Reminders & Blocked Dates)'
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-[#D6D1E4] bg-[#F8F7FA] px-2.5 py-1.5 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:bg-[#F6EDF7] hover:text-[#69056E]"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#00868B]" />
                        <span>{tx('已複製', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{tx('複製程式碼', 'Copy Code')}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-xl border border-[#2B336B] bg-[#151C50] p-4 font-mono text-[11px] leading-relaxed text-[#E8E9F5]">
                  {APPS_SCRIPT_TEMPLATE}
                </pre>
              </div>
            </div>
          )}

          {tab === 'items' && (
            <AdminItemEditorPanel
              items={items}
              appsScriptConnected={Boolean(formatAppsScriptEndpoint(appsScriptUrl))}
              onUpsertItem={onUpsertItem}
              onRenameItem={onRenameItem}
              onDeleteItem={onDeleteCatalogItem}
            />
          )}

          {tab === 'delist' && (
            <AdminDelistPanel
              items={items}
              reservations={reservations}
              delistPolicy={delistPolicy}
              onUpdateDelistPolicy={onUpdateDelistPolicy}
              onToggleManualDelist={onToggleManualDelist}
              onSetScheduledDelistDate={onSetScheduledDelistDate}
              onBatchManualDelist={onBatchManualDelist}
            />
          )}

          {tab === 'reservations' && (
            <ReservationsPanel
              reservations={reservations}
              appsScriptUrl={formatAppsScriptEndpoint(appsScriptUrl)}
              teacherEmail={teacherEmail.trim() || DEFAULT_TEACHER_EMAIL}
              adminToken={adminToken}
              onAdminUnauthorized={onAdminUnauthorized}
              onRetrySyncReservation={onRetrySyncReservation}
              onWithdrawReservation={onWithdrawReservation}
              onCompleteReservation={onCompleteReservation}
              onDeleteReservationRecord={onDeleteReservationRecord}
              onClearReservations={onClearReservations}
            />
          )}

          {tab === 'stats' && (
            <AdminStatsReportPanel
              items={items}
              reservations={reservations}
              searchLogs={searchLogs}
              viewCount={viewCount}
              delistPolicy={delistPolicy}
              cloudSynced={cloudSynced}
            />
          )}

          {tab === 'logs' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-4 border-b border-[#E2DFEB] pb-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-[#6F748C]">{tx('網站瀏覽次數', 'Page Views')}</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#151C50]">
                    {viewCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6F748C]">{tx('搜尋與查詢紀錄', 'Search & Activity Logs')}</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#00868B]">
                    {searchLogs.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6F748C]">{tx('AI 辦公室對話紀錄', 'AI Office History')}</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#69056E]">
                    {aiHistory.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6F748C]">{tx('回傳目標', 'Sync Target')}</p>
                  <p className="mt-1 text-sm font-semibold text-[#69056E]">
                    {sheetsConfig.appsScriptUrl
                      ? tx('已綁定 Apps Script', 'Apps Script Connected')
                      : tx('僅記錄於本機', 'Local Storage Only')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#151C50]">
                  {tx('網站搜尋與瀏覽痕跡', 'Search & Browsing History')}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={searchLogs.length === 0}
                    onClick={() =>
                      triggerCsvDownload(
                        'brady-search-logs.csv',
                        exportSearchLogsToCsv(searchLogs)
                      )
                    }
                    className="flex items-center gap-1 rounded-lg border border-[#D6D1E4] px-2.5 py-1.5 text-xs font-medium text-[#202331] transition-colors hover:bg-[#F8F7FA] disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{tx('匯出紀錄 CSV', 'Export Logs CSV')}</span>
                  </button>
                  {searchLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearSearchLogs}
                      className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{tx('清除', 'Clear')}</span>
                    </button>
                  )}
                </div>
              </div>

              {searchLogs.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6F748C]">
                  {tx(
                    '目前尚無搜尋痕跡。進行分類篩選、編號搜尋或向處長 Brady 查詢後會自動記錄於此。',
                    'No search logs yet. Category filters, code lookups, and AI Office inquiries are recorded here automatically.'
                  )}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E2DFEB]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F7FA] text-[#575C74]">
                      <tr>
                        <th className="px-3 py-2 font-medium">{tx('時間', 'Time')}</th>
                        <th className="px-3 py-2 font-medium">{tx('動作', 'Action')}</th>
                        <th className="px-3 py-2 font-medium">{tx('分類 / 關鍵字', 'Category / Keyword')}</th>
                        <th className="px-3 py-2 text-right font-medium">{tx('筆數', 'Matches')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE9F2]">
                      {searchLogs.slice(0, 80).map((log) => (
                        <tr key={log.id} className="hover:bg-[#F8F7FA]">
                          <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums text-[#575C74]">
                            {formatDateTime(log.timestamp)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[#202331]">
                            {log.source === 'ai'
                              ? tx('AI 辦公室', 'AI Office')
                              : log.source === 'view'
                                ? tx('點閱失物', 'Item View')
                                : log.source === 'reservation'
                                  ? tx('預約領取', 'Reservation')
                                  : tx('分類搜尋', 'Category Filter')}
                          </td>
                          <td className="px-3 py-2 text-[#151C50]">
                            {[
                              log.mainCategory !== 'all'
                                ? translateMainCategory(log.mainCategory, lang)
                                : '',
                              log.subCategory !== 'all'
                                ? translateSubCategory(log.subCategory, lang)
                                : '',
                              log.keyword,
                            ]
                              .filter(Boolean)
                              .join(' · ') || tx('瀏覽全部', 'Browse All')}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[#00868B]">
                            {log.resultCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Admin-only AI Office Chat History */}
              <div className="border-t border-[#E2DFEB] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#151C50]">
                      {tx(
                        `AI 辦公室歷史對話紀錄（${aiHistory.length}）`,
                        `AI Office Chat History (${aiHistory.length})`
                      )}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6F748C]">
                      {tx(
                        '僅限已登入之管理員檢視與清除，一般學生端不顯示歷史對話紀錄。',
                        'Visible only to signed-in administrators; hidden from students.'
                      )}
                    </p>
                  </div>
                  {aiHistory.length > 0 && onClearAiHistory && (
                    <button
                      type="button"
                      onClick={onClearAiHistory}
                      className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{tx('清除 AI 紀錄', 'Clear AI History')}</span>
                    </button>
                  )}
                </div>

                {aiHistory.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#6F748C]">
                    {tx(
                      '目前尚無 AI 辦公室的對話紀錄。',
                      'No AI Office conversation history recorded yet.'
                    )}
                  </p>
                ) : (
                  <div className="mt-3 max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
                    {aiHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-[#E2DFEB] bg-[#F8F7FA] p-3 text-xs leading-relaxed"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6F748C]">
                          <span className="font-semibold text-[#69056E]">
                            {tx('同學提問', 'Student Query')}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        {entry.imagePreview && (
                          <img
                            src={entry.imagePreview}
                            alt={tx('當時上傳的照片', 'Uploaded photo')}
                            className="mt-1.5 max-h-24 rounded border border-[#E2DFEB] bg-white object-cover"
                          />
                        )}
                        <p className="mt-1 text-[#202331]">{entry.query}</p>
                        <div className="mt-2 border-t border-[#E6E2EE] pt-2">
                          <span className="text-[11px] font-semibold text-[#00868B]">
                            {tx('處長 Brady 回覆', 'Director Brady Reply')}
                          </span>
                          <p
                            className={`mt-0.5 whitespace-pre-wrap ${
                              entry.isError ? 'text-[#800D40]' : 'text-[#202331]'
                            }`}
                          >
                            {entry.reply}
                          </p>
                          {entry.matchedIds.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {entry.matchedIds.map((id) => (
                                <span
                                  key={id}
                                  className="rounded bg-[#F6EDF7] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#69056E]"
                                >
                                  {id}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'access' && (
            <AdminAccessPanel
              credentialMode={adminCredentialMode}
              expiresAt={adminExpiresAt}
              onOpenChangePasscode={
                adminCredentialMode === 'claimed' && adminToken
                  ? () => setChangePasscodeOpen(true)
                  : undefined
              }
            />
          )}

          {tab === 'plan' && (
            <div className="space-y-5 text-sm leading-relaxed text-[#202331]">
              <HandoverAndResiliencePanel
                sheetsConfig={sheetsConfig}
                delistPolicy={delistPolicy}
                itemCount={items.length}
              />

              <section className="border-t border-[#E2DFEB] pt-4">
                <h3 className="text-base font-bold text-[#151C50]">
                  {tx(
                    '編號邏輯對照表（#總分類-細分類-序號）',
                    'Item Code Reference (#Category-Subcategory-Seq)'
                  )}
                </h3>
                <p className="mt-1 text-xs text-[#575C74]">
                  {tx('例如 ', 'Example: ')}
                  <span className="font-mono font-semibold text-[#00868B]">#2-1-1</span>
                  {tx(
                    ' = 第 2 類「日常用品」／第 1 項「（一）水壺」／第 1 件物品。在 Google Sheets 填入編號後，網站會自動解讀分類並可透過 Apps Script 回寫整理結果與圖片網址。',
                    ' = Category 2 (Daily Essentials) / Subcategory 1 (Water Bottle) / Item #1. Entering codes in Google Sheets automatically decodes categories.'
                  )}
                </p>
                <div className="mt-3 overflow-x-auto rounded-xl border border-[#E2DFEB]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8F7FA] text-[#575C74]">
                      <tr>
                        <th className="px-3 py-2 font-medium">{tx('代碼', 'Code')}</th>
                        <th className="px-3 py-2 font-medium">{tx('總分類', 'Main Category')}</th>
                        <th className="px-3 py-2 font-medium">{tx('細分類代碼', 'Subcategory Codes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE9F2]">
                      {CATEGORY_DEFINITIONS.map((cat) => (
                        <tr key={cat.code}>
                          <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-[#00868B]">
                            #{cat.code}-x-x
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-[#151C50]">
                            {translateMainCategory(cat.mainCategory, lang)}
                          </td>
                          <td className="px-3 py-2 text-[#575C74]">
                            {cat.subCategories
                              .map((s) => {
                                const displaySub =
                                  lang === 'en'
                                    ? translateSubCategory(s.label, 'en').replace(/^\(\d+\)\s*/, '')
                                    : s.label.replace(/^（[^）]+）/, '');
                                return `${cat.code}-${s.code} ${displaySub}`;
                              })
                              .join(lang === 'en' ? ', ' : '、')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
    </div>
  );

  if (pageMode) {
    return (
      <div className="kcis-page-canvas flex min-h-screen flex-col text-[#202331]">
        {/* Dedicated Full-Page KCIS Admin Header */}
        <div className="sticky top-0 z-30">
          <header className="kcis-navy-bar relative flex items-center justify-between gap-2 px-4 py-3 text-white shadow-sm sm:gap-4 sm:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <KcisLogo3MinimalistSymbol interactive className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate font-display text-sm font-bold tracking-tight text-white sm:text-base">
                    {tx('康橋失物管理員介面', 'KCIS Lost & Found Admin Portal')}
                  </h1>
                  <span className="hidden items-center gap-1 rounded-md border border-[#D4AF37]/60 bg-[#69056E]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#EAD17C] sm:inline-flex">
                    <Shield className="h-3 w-3" />
                    <span>{tx('鑰匙金庫', 'KEY VAULT')}</span>
                  </span>
                </div>
                <p className="hidden truncate text-[11px] text-[#C7C9DD] sm:block">
                  {tx(
                    'Kang Chiao International School · 試算表連動、失物命名、後台下架與鑰匙金庫控制台',
                    'Kang Chiao International School · Sheets Sync, Naming, Delisting & Key Vault Console'
                  )}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <LanguageToggleButton />
              {adminCredentialMode === 'claimed' && adminToken && onAdminTokenRotated && (
                <button
                  type="button"
                  onClick={() => setChangePasscodeOpen(true)}
                  className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4AF37]/50 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-[#EAD17C] transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] sm:inline-flex"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{tx('變更密碼', 'Passcode')}</span>
                </button>
              )}
              {onAdminLogout && (
                <button
                  type="button"
                  onClick={onAdminLogout}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:border-[#F2C6D6] hover:bg-[#800D40]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{tx('登出', 'Sign Out')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="kcis-btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D4AF37]/65 bg-[#00868B] px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#006F73] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{tx('返回使用者介面', 'User View')}</span>
              </button>
            </div>
          </header>
          <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />
          <ScrollProgressBar />
        </div>

        {/* Dedicated Full-Page Admin Workspace */}
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
          {/* Live Admin KPI Strip */}
          <section
            aria-label={tx('後台即時概覽', 'Admin Live Overview')}
            className="grid grid-cols-2 gap-3 sm:grid-cols-5"
          >
            <div className="rounded-xl border border-[#E2DFEB] bg-white px-4 py-3 shadow-2xs">
              <p className="text-[11px] font-medium text-[#6F748C]">
                {tx('總收錄失物', 'Total Items')}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[#151C50]">
                <AnimatedCounter value={items.length} />
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFEB] bg-white px-4 py-3 shadow-2xs">
              <p className="text-[11px] font-medium text-[#6F748C]">
                {tx('公開上架中', 'Active')}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[#00868B]">
                <AnimatedCounter value={activeCount} />
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFEB] bg-white px-4 py-3 shadow-2xs">
              <p className="text-[11px] font-medium text-[#6F748C]">
                {tx('已下架物品', 'Delisted')}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[#69056E]">
                <AnimatedCounter value={delistedCount} />
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFEB] bg-white px-4 py-3 shadow-2xs">
              <p className="text-[11px] font-medium text-[#6F748C]">
                {tx('預約紀錄', 'Reservations')}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[#800D40]">
                <AnimatedCounter value={reservations.length} />
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-[#E2DFEB] bg-white px-4 py-3 shadow-2xs sm:col-span-1">
              <p className="text-[11px] font-medium text-[#6F748C]">
                {tx('網站瀏覽次數', 'Page Views')}
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-[#151C50]">
                <AnimatedCounter value={viewCount} />
              </p>
            </div>
          </section>

          {/* Admin Console Tabs + Content Card */}
          <div className="overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-sm">
            <div className="border-b border-[#E2DFEB] bg-[#F8F7FA] px-4 py-3 sm:px-6">
              <div
                role="tablist"
                aria-label={tx('管理員功能分頁', 'Admin Portal Tabs')}
                className="flex w-full gap-1 overflow-x-auto rounded-lg bg-white p-1 ring-1 ring-[#E2DFEB]"
              >
                {tabItems.map((item) => (
                  <button
                    key={item.id}
                    role="tab"
                    type="button"
                    aria-selected={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-all duration-200 active:scale-[0.98] sm:text-sm ${
                      tab === item.id
                        ? 'bg-[#69056E] text-white shadow-xs'
                        : 'text-[#575C74] hover:bg-[#E6F4F4] hover:text-[#00666A]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 sm:p-6">{mainPanelsContent}</div>
          </div>
        </main>

        {/* Formal Admin Deep Navy Footer */}
        <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />
        <footer className="bg-[#151C50] px-4 py-5 text-xs text-[#E4E3EE] sm:px-8">
          <div className="mx-auto flex max-w-5xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <KcisLogo1GoldenEmblem className="h-12 w-12 shrink-0 sm:h-14 sm:w-14" />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white">
                  {tx('康橋國際學校 · 失物招領管理員介面', 'Kang Chiao International School · Admin Portal')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#C7C9DD]">
                  {tx('校園失物協尋與線上預約領取平台', 'Campus Lost & Found Search & Pickup Reservation Platform')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#C7C9DD]">
                  {tx('聯絡信箱：', 'Contact Email: ')}
                  <a
                    href="mailto:chuxunqiu@gmail.com"
                    className="font-mono text-[#5EEAD4] underline-offset-2 transition-colors hover:text-[#EAD17C] hover:underline"
                  >
                    chuxunqiu@gmail.com
                  </a>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <OrcaMascotSvg variant="emblem" className="h-6 w-6 shrink-0" animated={false} />
              <button
                type="button"
                onClick={onClose}
                className="font-semibold text-[#5EEAD4] underline-offset-2 transition-colors hover:text-[#EAD17C] hover:underline"
              >
                {tx('切換至使用者介面', 'Switch to User View')}
              </button>
              <button
                type="button"
                aria-pressed={reducedMotion}
                onClick={toggleReducedMotion}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                  reducedMotion
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#EAD17C]'
                    : 'border-white/20 bg-white/5 text-[#C7C9DD] hover:border-white/40 hover:text-white'
                }`}
              >
                {reducedMotion
                  ? tx('減少動畫：已開啟', 'Reduce Motion: On')
                  : tx('減少動畫', 'Reduce Motion')}
              </button>
            </div>
          </div>
        </footer>
        {adminToken && onAdminTokenRotated && (
          <AdminChangePasscodeModal
            open={changePasscodeOpen}
            adminToken={adminToken}
            onClose={() => setChangePasscodeOpen(false)}
            onTokenRotated={onAdminTokenRotated}
            onUnauthorized={onAdminUnauthorized}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="kcis-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#151C50]/55 p-3 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="kcis-modal-panel flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-xl">
        {/* Academic Deep Navy (#151C50) Header with Logo 3 Minimalist Symbol + Orca Emblem */}
        <div className="kcis-navy-bar flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-white sm:px-6">
          <div className="flex items-center gap-2.5">
            <KcisLogo3MinimalistSymbol interactive className="h-9 w-9 shrink-0" />
            <OrcaMascotSvg variant="emblem" className="h-7 w-7 shrink-0" animated={false} />
            <div>
              <h2 id="admin-modal-title" className="font-display text-lg font-bold text-white">
                {tx('康橋失物後台與 Google Sheets 連動', 'KCIS Admin & Google Sheets Console')}
              </h2>
              <p className="text-[11px] text-[#C7C9DD]">
                {tx(
                  'Kang Chiao International School · 試算表同步、預約管理與下架控制台',
                  'Kang Chiao International School · Sync, Reservations & Delisting Console'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('關閉視窗', 'Close')}
            className="rounded-lg p-1.5 text-white/85 transition-all duration-150 hover:bg-white/15 hover:text-white active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full shrink-0" />

        <div className="border-b border-[#E2DFEB] bg-[#F8F7FA] px-5 py-2.5 sm:px-6">
          <div
            role="tablist"
            aria-label={tx('管理分頁', 'Admin Tabs')}
            className="flex w-full gap-1 overflow-x-auto rounded-lg bg-white p-1 ring-1 ring-[#E2DFEB]"
          >
            {tabItems.map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.98] sm:text-sm ${
                  tab === item.id
                    ? 'bg-[#69056E] text-white shadow-xs'
                    : 'text-[#575C74] hover:bg-[#E6F4F4] hover:text-[#00666A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body with smooth tab transition */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">{mainPanelsContent}</div>
      </div>
    </div>
  );
}
