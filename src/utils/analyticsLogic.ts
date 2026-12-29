import { CATEGORY_DEFINITIONS, MAIN_CATEGORIES } from '../data/categories';
import type {
  DelistPolicyConfig,
  LostItem,
  ReservationEntry,
  SearchLogEntry,
} from '../types';
import {
  getItemEffectiveDelistStatus,
  STUDENT_ID_REGEX,
} from './lostFoundLogic';

export interface CategoryStatRow {
  code: number;
  mainCategory: string;
  itemCount: number;
  activeCount: number;
  delistedCount: number;
  percent: number;
  searchCount: number;
  reservationCount: number;
}

export interface KeywordStatRow {
  keyword: string;
  count: number;
}

export interface DailyActivityRow {
  date: string;
  label: string;
  views: number;
  searches: number;
  reservations: number;
}

export interface AdminStatisticsReport {
  generatedAt: string;
  totalItems: number;
  activeItems: number;
  delistedItems: number;
  completedRecoveries: number;
  recoveryRatePercent: number;
  totalReservations: number;
  activeReservations: number;
  completedReservations: number;
  withdrawnReservations: number;
  totalViews: number;
  totalSearches: number;
  filterSearches: number;
  aiSearches: number;
  categoryBreakdown: CategoryStatRow[];
  topKeywords: KeywordStatRow[];
  dailyActivity: DailyActivityRow[];
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function isPotentialPiiToken(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (STUDENT_ID_REGEX.test(trimmed)) return true;
  if (/@/.test(trimmed)) return true;
  if (/\b(?:ls|lj)\d{5}\b/i.test(trimmed)) return true;
  return false;
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractDayKey(isoOrDate: string): string {
  if (!isoOrDate) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(isoOrDate.trim());
  if (match) return match[1];
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return toDayKey(parsed);
}

/**
 * Computes the next available #mainCode-subCode-seq item code from the current catalog.
 */
export function suggestNextItemCode(
  items: LostItem[],
  mainCode: number,
  subCode: number
): { code: string; seq: number } {
  let maxSeq = 0;
  for (const item of items) {
    if (item.mainCategoryCode === mainCode && item.subCategoryCode === subCode) {
      if (typeof item.itemSeq === 'number' && item.itemSeq > maxSeq) {
        maxSeq = item.itemSeq;
      }
    }
  }
  const nextSeq = maxSeq + 1;
  return {
    code: `#${mainCode}-${subCode}-${nextSeq}`,
    seq: nextSeq,
  };
}

/**
 * Computes pure aggregate, zero-PII operational statistics for the Admin Statistical Report.
 */
export function computeAdminStatistics(
  items: LostItem[],
  reservations: ReservationEntry[],
  searchLogs: SearchLogEntry[],
  localViewCount: number,
  delistPolicy: DelistPolicyConfig,
  now: Date = new Date()
): AdminStatisticsReport {
  let activeItems = 0;
  let delistedItems = 0;

  const categoryItemCount = new Map<string, { total: number; active: number; delisted: number }>();
  for (const cat of MAIN_CATEGORIES) {
    categoryItemCount.set(cat, { total: 0, active: 0, delisted: 0 });
  }

  for (const item of items) {
    const st = getItemEffectiveDelistStatus(item, reservations, delistPolicy, now);
    if (st.delisted) {
      delistedItems += 1;
    } else {
      activeItems += 1;
    }
    const bucket = categoryItemCount.get(item.mainCategory);
    if (bucket) {
      bucket.total += 1;
      if (st.delisted) bucket.delisted += 1;
      else bucket.active += 1;
    }
  }

  let activeReservations = 0;
  let completedReservations = 0;
  let withdrawnReservations = 0;
  const categoryReservationCount = new Map<string, number>();

  for (const r of reservations) {
    if (r.status === 'completed') completedReservations += 1;
    else if (r.status === 'withdrawn') withdrawnReservations += 1;
    else activeReservations += 1;

    if (r.mainCategory) {
      categoryReservationCount.set(
        r.mainCategory,
        (categoryReservationCount.get(r.mainCategory) ?? 0) + 1
      );
    }
  }

  let filterSearches = 0;
  let aiSearches = 0;
  let loggedViews = 0;
  const categorySearchCount = new Map<string, number>();
  const keywordCounts = new Map<string, number>();

  // Prepare last 7 days timeline
  const dailyMap = new Map<string, DailyActivityRow>();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now.getTime() - offset * 86_400_000);
    const key = toDayKey(d);
    dailyMap.set(key, {
      date: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      views: 0,
      searches: 0,
      reservations: 0,
    });
  }

  for (const log of searchLogs) {
    const dayKey = extractDayKey(log.timestamp);
    const dayBucket = dailyMap.get(dayKey);

    if (log.source === 'view') {
      loggedViews += 1;
      if (dayBucket) dayBucket.views += 1;
      continue;
    }

    if (log.source === 'reservation') {
      if (dayBucket) dayBucket.reservations += 1;
      continue;
    }

    if (log.source === 'ai') {
      aiSearches += 1;
      if (dayBucket) dayBucket.searches += 1;
    } else {
      filterSearches += 1;
      if (dayBucket) dayBucket.searches += 1;
    }

    if (log.mainCategory && log.mainCategory !== 'all') {
      categorySearchCount.set(
        log.mainCategory,
        (categorySearchCount.get(log.mainCategory) ?? 0) + 1
      );
    }

    const kw = (log.keyword || '').trim();
    if (
      kw &&
      kw !== '（上傳照片比對失物）' &&
      !isPotentialPiiToken(kw)
    ) {
      const normalizedKw = kw.slice(0, 32);
      keywordCounts.set(normalizedKw, (keywordCounts.get(normalizedKw) ?? 0) + 1);
    }
  }

  // Also reflect reservations created in the last 7 days if not already counted via search logs
  for (const r of reservations) {
    const dayKey = extractDayKey(r.createdAt);
    const dayBucket = dailyMap.get(dayKey);
    if (dayBucket && dayBucket.reservations === 0) {
      dayBucket.reservations += 1;
    }
  }

  const totalItems = items.length;
  const totalEverTracked = totalItems + completedReservations;
  const recoveryRatePercent =
    totalEverTracked > 0
      ? Math.round((completedReservations / totalEverTracked) * 1000) / 10
      : 0;

  const categoryBreakdown: CategoryStatRow[] = CATEGORY_DEFINITIONS.map((def) => {
    const counts = categoryItemCount.get(def.mainCategory) ?? {
      total: 0,
      active: 0,
      delisted: 0,
    };
    return {
      code: def.code,
      mainCategory: def.mainCategory,
      itemCount: counts.total,
      activeCount: counts.active,
      delistedCount: counts.delisted,
      percent: totalItems > 0 ? Math.round((counts.total / totalItems) * 1000) / 10 : 0,
      searchCount: categorySearchCount.get(def.mainCategory) ?? 0,
      reservationCount: categoryReservationCount.get(def.mainCategory) ?? 0,
    };
  });

  const topKeywords: KeywordStatRow[] = Array.from(keywordCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([keyword, count]) => ({ keyword, count }));

  return {
    generatedAt: now.toISOString(),
    totalItems,
    activeItems,
    delistedItems,
    completedRecoveries: completedReservations,
    recoveryRatePercent,
    totalReservations: reservations.length,
    activeReservations,
    completedReservations,
    withdrawnReservations,
    totalViews: Math.max(localViewCount, loggedViews),
    totalSearches: filterSearches + aiSearches,
    filterSearches,
    aiSearches,
    categoryBreakdown,
    topKeywords,
    dailyActivity: Array.from(dailyMap.values()),
  };
}

/**
 * Exports a strictly anonymized pure-number CSV report (UTF-8 BOM for Excel).
 * Contains ZERO student names, ZERO student IDs, and ZERO email addresses.
 */
export function exportAnonymizedStatsCsv(stats: AdminStatisticsReport): string {
  const lines: string[] = [];

  lines.push(['康橋失物招領處 — 匿名統計報表（不含任何個人資料）', stats.generatedAt].map(escapeCsvCell).join(','));
  lines.push('');
  lines.push(['指標項目', '數值'].map(escapeCsvCell).join(','));
  const summaryRows: Array<[string, string | number]> = [
    ['目前收錄失物總數', stats.totalItems],
    ['公開上架中失物數', stats.activeItems],
    ['已下架失物數', stats.delistedItems],
    ['已完成領回件數', stats.completedRecoveries],
    ['整體領回率 (%)', `${stats.recoveryRatePercent}%`],
    ['總預約紀錄數', stats.totalReservations],
    ['待領取預約數', stats.activeReservations],
    ['已撤回預約數', stats.withdrawnReservations],
    ['網站總瀏覽次數', stats.totalViews],
    ['總搜尋次數（分類 + AI）', stats.totalSearches],
    ['分類篩選搜尋次數', stats.filterSearches],
    ['AI 辦公室查詢次數', stats.aiSearches],
  ];
  for (const row of summaryRows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }

  lines.push('');
  lines.push(
    ['分類代碼', '總分類', '現有失物件數', '公開上架中', '已下架', '佔比 (%)', '被搜尋次數', '預約次數']
      .map(escapeCsvCell)
      .join(',')
  );
  for (const cat of stats.categoryBreakdown) {
    lines.push(
      [
        cat.code,
        cat.mainCategory,
        cat.itemCount,
        cat.activeCount,
        cat.delistedCount,
        `${cat.percent}%`,
        cat.searchCount,
        cat.reservationCount,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  lines.push('');
  lines.push(['最近 7 日趨勢日期', '瀏覽次數', '搜尋次數', '預約次數'].map(escapeCsvCell).join(','));
  for (const day of stats.dailyActivity) {
    lines.push([day.date, day.views, day.searches, day.reservations].map(escapeCsvCell).join(','));
  }

  if (stats.topKeywords.length > 0) {
    lines.push('');
    lines.push(['熱門搜尋關鍵字（已去識別化）', '搜尋次數'].map(escapeCsvCell).join(','));
    for (const kw of stats.topKeywords) {
      lines.push([kw.keyword, kw.count].map(escapeCsvCell).join(','));
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
