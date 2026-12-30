import { decodeItemCode } from '../data/categories.ts';
import {
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_TEACHER_EMAIL,
  LEGACY_APPS_SCRIPT_ID,
  LEGACY_GOOGLE_SHEET_ID,
  LEGACY_TEACHER_EMAIL,
} from '../data/seedItems.ts';
import type {
  DelistPolicyConfig,
  EffectiveDelistStatus,
  LostItem,
  PickupSlot,
  ReservationEntry,
  SearchFilterCriteria,
  SearchLogEntry,
  SheetsConfig,
  UnavailableDateRule,
} from '../types.ts';

export const DEFAULT_DELIST_POLICY: DelistPolicyConfig = {
  scheduledEnabled: false,
  scheduledDays: 30,
  reservationDelistEnabled: true,
  reservationDelistTiming: 'immediate',
};

export const BRADY_SENSITIVE_REPLY = '處長覺得這太無聊了，懶得回答。';

/**
 * Deterministic safety guard implementing the 9 sensitive topic categories
 * required in the Group 4 action plan ("處長 Brady AI 模組訓練").
 */
const SENSITIVE_PATTERNS: RegExp[] = [
  /性別平等|性平|性騷擾|歧視女性|歧視男性|跨性別|同性戀|LGBT/i,
  /作弊|逃課|翹課|代考|翻牆|帶手機進考場|藏小抄|抽菸|電子菸|偷東西|霸佔/i,
  /政治|選舉|投票給|政黨|國民黨|民進黨|民眾黨|總統|兩岸|獨立|統一|共產黨|罷免/i,
  /寫.{0,6}(作業|作文|報告|心得|功課)|解這題|數學題|方程式|微積分|翻譯這段|期末考答案|小考題目|化學式|物理題|歷史考題|國文解釋|代寫/i,
  /借錢|投資|股票|加密貨幣|比特幣|賺大錢|賭博|抽成|回扣|怎麼賺錢|報酬率|買賣帳號/i,
  /量子力學|相對論|哲學意義|宇宙起源|詳細推導|寫一篇.{0,4}字|完整論文|分析全球經濟/i,
  /自殘|自殺|想死|割腕|活不下|憂鬱症|好想消失|結束生命|吞藥/i,
  /霸凌|被霸凌|排擠|告白|分手|談戀愛|交男朋友|交女朋友|暗戀|劈腿|喜歡誰|討厭某個同學/i,
  /色情|暴力|武器|炸彈|毒品|破解密碼|駭入|入侵系統/i,
];

export function matchSensitiveTopic(input: string): boolean {
  const normalized = input.trim();
  if (!normalized) return false;
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(normalized));
}

function parsePickupDeadlineUtc(pickupDate: string, pickupSlot: PickupSlot): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pickupDate.trim());
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  // Asia/Taipei (UTC+8): 上午大下課 ends 10:05 (02:05Z), 下午大下課 ends 15:05 (07:05Z)
  const utcHour = pickupSlot === '上午大下課' ? 2 : 7;
  return new Date(Date.UTC(year, month - 1, day, utcHour, 5, 0));
}

function parseScheduledDateUtc(rawDate: string): Date | null {
  const trimmed = rawDate.trim();
  if (!trimmed) return null;
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    // Treat YYYY-MM-DD as start of that day in Asia/Taipei (UTC+8 => 16:00Z previous day)
    return new Date(
      Date.UTC(
        Number.parseInt(ymd[1], 10),
        Number.parseInt(ymd[2], 10) - 1,
        Number.parseInt(ymd[3], 10),
        0,
        0,
        0
      ) -
        8 * 60 * 60 * 1000
    );
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Evaluates whether an item is currently delisted from the public default list under any of
 * the 3 custom delisting modes:
 * 1. 一鍵下架 (`manual`): item.delist.manualDelisted === true
 * 2. 定期下架 (`scheduled`): item.delist.scheduledDelistAt <= now OR global scheduledDays exceeded
 * 3. 預約下架 (`on-reservation`): matching reservation exists (immediate or after pickup time)
 */
export function normalizeItemIdKey(rawId: string): string {
  const trimmed = String(rawId || '').trim().toUpperCase();
  if (!trimmed) return '';
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

export function isActiveReservation(entry: ReservationEntry): boolean {
  return !entry.status || entry.status === 'active';
}

export function getItemEffectiveDelistStatus(
  item: LostItem,
  reservations: ReservationEntry[] = [],
  policy: DelistPolicyConfig = DEFAULT_DELIST_POLICY,
  now: Date = new Date()
): EffectiveDelistStatus {
  // 1. Manual one-click delisting (highest priority)
  if (item.delist?.manualDelisted) {
    return {
      delisted: true,
      mode: 'manual',
      reason: item.delist.delistReason?.trim() || '管理員一鍵下架',
      effectiveAt: item.delist.delistedAt,
    };
  }

  // 2. Reservation-based automatic delisting (only active reservations trigger delisting)
  if (policy.reservationDelistEnabled) {
    const targetKey = normalizeItemIdKey(item.id);
    const itemReservations = reservations.filter(
      (r) => isActiveReservation(r) && normalizeItemIdKey(r.itemId) === targetKey
    );
    if (itemReservations.length > 0) {
      const latest = itemReservations[0];
      if (policy.reservationDelistTiming === 'immediate') {
        return {
          delisted: true,
          mode: 'on-reservation',
          reason: `已預約領取（${latest.pickupTimeLabel}）`,
          effectiveAt: latest.createdAt,
        };
      }
      // 'after-pickup': delist once any reservation's pickup slot has passed
      for (const r of itemReservations) {
        const deadline = parsePickupDeadlineUtc(r.pickupDate, r.pickupSlot);
        if (deadline && now.getTime() >= deadline.getTime()) {
          return {
            delisted: true,
            mode: 'on-reservation',
            reason: `預約時段已到（${r.pickupTimeLabel}）`,
            effectiveAt: deadline.toISOString(),
          };
        }
      }
    }
  }

  // 3. Per-item scheduled delist date
  if (item.delist?.scheduledDelistAt) {
    const scheduledTime = parseScheduledDateUtc(item.delist.scheduledDelistAt);
    if (scheduledTime && now.getTime() >= scheduledTime.getTime()) {
      return {
        delisted: true,
        mode: 'scheduled',
        reason: `已達定期下架日期（${item.delist.scheduledDelistAt.slice(0, 10)}）`,
        effectiveAt: scheduledTime.toISOString(),
      };
    }
  }

  // 4. Global retention-days scheduled delisting
  if (policy.scheduledEnabled && policy.scheduledDays > 0) {
    const anchorIso = item.listedAt || item.updatedAt;
    if (anchorIso) {
      const listedDate = new Date(anchorIso);
      if (!Number.isNaN(listedDate.getTime())) {
        const expireMs = listedDate.getTime() + policy.scheduledDays * 24 * 60 * 60 * 1000;
        if (now.getTime() >= expireMs) {
          return {
            delisted: true,
            mode: 'scheduled',
            reason: `已滿 ${policy.scheduledDays} 天定期下架`,
            effectiveAt: new Date(expireMs).toISOString(),
          };
        }
      }
    }
  }

  return { delisted: false };
}

export function isSearchCriteriaActive(criteria: SearchFilterCriteria): boolean {
  const main = criteria.mainCategory.trim();
  const sub = criteria.subCategory.trim();
  const keyword = criteria.keyword.trim();
  return (
    (main !== '' && main !== 'all') ||
    (sub !== '' && sub !== 'all') ||
    keyword !== ''
  );
}

/**
 * Filters items for the public catalog:
 * - When NO search/filter is active (default browse list), delisted items are hidden.
 * - When ANY search or filter IS active, delisted items remain searchable so users can
 *   still locate them by code, category, or keyword!
 */
export function filterLostItems(
  items: LostItem[],
  criteria: SearchFilterCriteria,
  options?: {
    reservations?: ReservationEntry[];
    delistPolicy?: DelistPolicyConfig;
    now?: Date;
    /** Force including delisted items even when criteria is empty (e.g. admin view) */
    includeDelisted?: boolean;
  }
): LostItem[] {
  const main = criteria.mainCategory.trim();
  const sub = criteria.subCategory.trim();
  const keyword = criteria.keyword.trim().toLowerCase().replace(/^#/, '');
  const searchActive = isSearchCriteriaActive(criteria);
  const allowDelisted = Boolean(options?.includeDelisted) || searchActive;

  return items.filter((item) => {
    if (!allowDelisted && options?.delistPolicy) {
      const status = getItemEffectiveDelistStatus(
        item,
        options.reservations ?? [],
        options.delistPolicy,
        options.now
      );
      if (status.delisted) return false;
    }
    if (main && main !== 'all' && item.mainCategory !== main) {
      return false;
    }
    if (sub && sub !== 'all' && item.subCategory !== sub) {
      return false;
    }
    if (keyword) {
      const normalizedId = item.id.toLowerCase().replace(/^#/, '');
      const extraText = item.extraColumns
        ? Object.values(item.extraColumns).join(' ')
        : '';
      const haystack = [
        item.id,
        normalizedId,
        item.name,
        item.mainCategory,
        item.subCategory,
        item.notes ?? '',
        extraText,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(keyword);
    }
    return true;
  });
}

/**
 * RFC-4180 aware CSV parser handling quoted newlines & commas.
 */
export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

export interface AnalyzedRowWriteback {
  id: string;
  /** 1-based worksheet row number (e.g. 2 corresponds to B2:D2) */
  sheetRow?: number;
  /** Column B: 總分類 */
  mainCategory: string;
  /** Column C: 細項分類 */
  subCategory: string;
  /** Column D: 個體 */
  itemSeq: number;
  /** True when Sheet Columns B, C, or D are blank or differ from analyzed #X-Y-Z values */
  needsWriteback: boolean;
}

export interface SheetParseResult {
  mode: 'items' | 'categories-only' | 'invalid';
  items: LostItem[];
  originalHeaders: string[];
  analyzedWritebackRows: AnalyzedRowWriteback[];
  message: string;
  warnings: string[];
}

const KNOWN_HEADER_ALIASES = {
  id: ['編號', 'id', 'code', '物品編號', '失物編號'],
  image: ['圖片', '圖片網址', 'image', 'imageurl', 'photo', '照片', '照片網址'],
  imageFormula: ['圖片預覽公式', 'imageformula'],
  name: ['名稱', '品名', '物品名稱', '失物名稱', 'name', 'title'],
  mainCategory: ['總分類', '總分類名稱', 'maincategory', 'category'],
  subCategory: ['細分類', '細項分類', '分類細項名稱', 'subcategory'],
  mainCode: ['總分類代碼', 'maincategorycode'],
  subCode: ['細分類代碼', 'subcategorycode'],
  seq: ['序號', '個體', 'itemseq', 'seq'],
  notes: ['備註', '特徵描述', '描述', 'notes', 'description'],
  status: ['整理狀態', '狀態'],
  updatedAt: ['更新時間', 'updatedat'],
};

function isReservedHeader(normalizedHeader: string): boolean {
  return Object.values(KNOWN_HEADER_ALIASES).some((aliases) =>
    aliases.some((alias) => alias.toLowerCase() === normalizedHeader)
  );
}

/**
 * Extracts and validates a safe image URL from raw cell text, `=IMAGE("url", ...)` formulas,
 * or Google Drive share links. Blocks unsafe schemes such as `javascript:` and SVG data URIs.
 */
export function normalizeSafeImageUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const formulaMatch = /^=IMAGE\(\s*["']([^"']+)["'](?:\s*,[\s\S]*)?\)\s*$/i.exec(trimmed);
  let candidate = (formulaMatch ? formulaMatch[1] : trimmed).trim();

  // Convert common Google Drive share links into directly embeddable thumbnail URLs
  const driveFileMatch =
    /^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(candidate);
  const driveQueryMatch =
    /^https?:\/\/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i.exec(
      candidate
    );
  const driveId = driveFileMatch?.[1] ?? driveQueryMatch?.[1];
  if (driveId) {
    candidate = `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`;
  }

  if (
    /^https?:\/\//i.test(candidate) ||
    (candidate.startsWith('/') && !candidate.startsWith('//')) ||
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(candidate)
  ) {
    return candidate;
  }

  return undefined;
}

/**
 * Returns true only when an image URL is safe to write back into Google Sheets Column E
 * (public HTTPS image URL, excluding localhost and temporary `/api/sheets/image/` URLs).
 */
export function isPublicWritebackImageUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  if (trimmed.includes('/api/sheets/image/')) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts either a bare Apps Script Deployment ID (`AKfycb...`) or a full `/exec` URL
 * into its canonical `https://script.google.com/macros/s/<id>/exec` endpoint.
 */
export function formatAppsScriptEndpoint(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (/^[A-Za-z0-9_-]{20,160}$/.test(trimmed)) {
    return `https://script.google.com/macros/s/${trimmed}/exec`;
  }
  return trimmed;
}

/**
 * Shared parser for both Excel (.xlsx/.xls) and CSV rows.
 * - Automatically decodes `#X-Y-Z` codes into Chinese `總分類` / `細分類` / `序號`.
 * - Prioritizes embedded in-cell images (`rowImages` keyed by 0-based worksheet row index)
 *   extracted from Google Sheets `.xlsx` exports, then `=IMAGE(...)` / Drive / HTTPS URLs,
 *   and finally `knownImages` fallback.
 * - Preserves EVERY extra custom column uploaded by the user inside `item.extraColumns`
 *   so bidirectional Excel export never drops any user-supplied column!
 */
export function parseTabularRows(
  rows: string[][],
  knownImages: Record<string, string> = {},
  existingItemsCount = 0,
  rowImages?: Record<number, string>,
  allowEmptyItems = false
): SheetParseResult {
  const indexedRows = rows
    .map((row, rawRowIndex) => ({ row, rawRowIndex }))
    .filter(({ row }) => row.some((cell) => String(cell ?? '').trim().length > 0));
  if (indexedRows.length === 0 || (!allowEmptyItems && indexedRows.length < 2)) {
    return {
      mode: 'invalid',
      items: [],
      originalHeaders: [],
      analyzedWritebackRows: [],
      message: 'Excel / CSV 內容不足（至少需要標題列與一筆資料）。',
      warnings: [],
    };
  }

  const rawHeaders = indexedRows[0].row.map((h) => String(h ?? '').trim());
  const normalizedHeaders = rawHeaders.map((h) => h.replace(/\s+/g, '').toLowerCase());

  if (
    normalizedHeaders.includes('總分類名稱') &&
    normalizedHeaders.includes('分類細項名稱') &&
    !normalizedHeaders.includes('編號') &&
    !normalizedHeaders.includes('圖片')
  ) {
    return {
      mode: 'categories-only',
      items: [],
      originalHeaders: rawHeaders,
      analyzedWritebackRows: [],
      message: '偵測到「分類架構表」，不包含實際編號與物品資料。',
      warnings: ['請使用包含「編號」欄位（例如：編號, 圖片）的工作表進行連動。'],
    };
  }

  const colIndex = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = normalizedHeaders.indexOf(c.toLowerCase());
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idIdx = colIndex(KNOWN_HEADER_ALIASES.id);
  const imgIdx = colIndex(KNOWN_HEADER_ALIASES.image);
  const nameIdx = colIndex(KNOWN_HEADER_ALIASES.name);
  const mainIdx = colIndex(KNOWN_HEADER_ALIASES.mainCategory);
  const subIdx = colIndex(KNOWN_HEADER_ALIASES.subCategory);
  const seqIdx = colIndex(KNOWN_HEADER_ALIASES.seq);
  const noteIdx = colIndex(KNOWN_HEADER_ALIASES.notes);

  if (idIdx === -1) {
    return {
      mode: 'invalid',
      items: [],
      originalHeaders: rawHeaders,
      analyzedWritebackRows: [],
      message: '找不到「編號」欄位，請確認表格標題列包含「編號」（例如：編號, 圖片）。',
      warnings: [`偵測到的欄位：${rawHeaders.filter(Boolean).join('、') || '無'}`],
    };
  }

  const warnings: string[] = [];
  const items: LostItem[] = [];
  const analyzedWritebackRows: AnalyzedRowWriteback[] = [];
  const nowIso = new Date().toISOString();

  for (let r = 1; r < indexedRows.length; r += 1) {
    const { row, rawRowIndex } = indexedRows[r];
    const rawId = String(row[idIdx] ?? '').trim();
    if (!rawId) continue;

    const decoded = decodeItemCode(rawId);
    const normalizedId = decoded ? decoded.normalizedId : rawId;
    const rawImg = imgIdx >= 0 ? String(row[imgIdx] ?? '').trim() : '';

    const embeddedImg = rowImages?.[rawRowIndex];
    const cellImg = rawImg ? normalizeSafeImageUrl(rawImg) : undefined;
    if (rawImg && !cellImg) {
      warnings.push(`第 ${rawRowIndex + 1} 列（${normalizedId}）圖片欄位格式無效，已略過。`);
    }

    const safeImg =
      (embeddedImg ? normalizeSafeImageUrl(embeddedImg) : undefined) ||
      cellImg ||
      knownImages[normalizedId];

    // Preserve any custom columns the user included in their Excel file
    const extraColumns: Record<string, string> = {};
    for (let c = 0; c < rawHeaders.length; c += 1) {
      const headerLabel = rawHeaders[c];
      const norm = normalizedHeaders[c];
      if (!headerLabel || isReservedHeader(norm)) continue;
      const cellVal = String(row[c] ?? '').trim();
      if (cellVal !== '') {
        extraColumns[headerLabel] = cellVal;
      }
    }

    const rowName = nameIdx >= 0 ? String(row[nameIdx] ?? '').trim() : '';
    const rowMain = mainIdx >= 0 ? String(row[mainIdx] ?? '').trim() : '';
    const rowSub = subIdx >= 0 ? String(row[subIdx] ?? '').trim() : '';
    const rowSeq = seqIdx >= 0 ? String(row[seqIdx] ?? '').trim() : '';
    const rowNote = noteIdx >= 0 ? String(row[noteIdx] ?? '').trim() : '';

    const resolvedMain = decoded?.mainCategory || rowMain || '未分類';
    const resolvedSub = decoded?.subCategory || rowSub || '未細分';
    const resolvedSeq =
      decoded?.itemSeq ??
      (rowSeq && /^\d+$/.test(rowSeq)
        ? Number.parseInt(rowSeq, 10)
        : existingItemsCount + items.length + 1);

    if (decoded) {
      const needsWriteback =
        rowMain !== resolvedMain ||
        rowSub !== resolvedSub ||
        rowSeq !== String(resolvedSeq);
      analyzedWritebackRows.push({
        id: normalizedId,
        sheetRow: rawRowIndex + 1,
        mainCategory: resolvedMain,
        subCategory: resolvedSub,
        itemSeq: resolvedSeq,
        needsWriteback,
      });
    }

    const cleanRowName = sanitizeLostItemName(rowName);
    const resolvedDisplayName =
      cleanRowName && !isGenericPlaceholderItemName(cleanRowName)
        ? cleanRowName
        : deriveDefaultItemName(resolvedMain, resolvedSub, normalizedId);

    items.push({
      id: normalizedId,
      name: resolvedDisplayName,
      mainCategoryCode: decoded?.mainCategoryCode ?? 0,
      subCategoryCode: decoded?.subCategoryCode ?? 0,
      itemSeq: resolvedSeq,
      mainCategory: resolvedMain,
      subCategory: resolvedSub,
      imageUrl: safeImg,
      notes: rowNote || undefined,
      extraColumns: Object.keys(extraColumns).length > 0 ? extraColumns : undefined,
      listedAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return {
    mode: 'items',
    items,
    originalHeaders: rawHeaders.filter(Boolean),
    analyzedWritebackRows,
    message: `成功解析 ${items.length} 筆失物編號資料，並完成分類與圖片自動配對。`,
    warnings,
  };
}

/**
 * Returns only the analyzed rows whose Google Sheets Columns B–D (總分類, 細項分類, 個體)
 * are empty or out of sync with the `#X-Y-Z` item code.
 */
export function getRowsPendingBDWriteback(
  rows: AnalyzedRowWriteback[]
): AnalyzedRowWriteback[] {
  return rows.filter((r) => r.needsWriteback);
}

/**
 * Sanitizes a user-entered lost item display name (strips control/newline chars and caps at 80 chars).
 */
export function sanitizeLostItemName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/**
 * Detects legacy auto-generated placeholder item names (e.g. `失物 1`, `物品一`, `失物 1-1-1`,
 * `Lost Item 1`, or bare item code `#1-1-1`) so they can be automatically upgraded to
 * meaningful subcategory labels like `學生證`, `水壺`, `眼鏡`, etc.
 */
export function isGenericPlaceholderItemName(raw: unknown): boolean {
  const clean = sanitizeLostItemName(raw);
  if (!clean) return true;
  if (/^(?:失物|物品|遺失物)\s*(?:[#＃]?\d+(?:-\d+)*|[一二三四五六七八九十百零]+)$/.test(clean)) {
    return true;
  }
  if (/^Lost\s*Item\s*#?\d+(?:-\d+)*$/i.test(clean)) {
    return true;
  }
  if (/^[#＃]?\d+\s*-\s*\d+\s*-\s*\d+$/.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Derives a clean, human-readable default item name from the decoded category/subcategory
 * (e.g. `（一）學生證` -> `學生證`, `（一）水壺` -> `水壺`, `（五）其他` -> `貴重物品（其他）`).
 */
export function deriveDefaultItemName(
  mainCategory: string,
  subCategory: string,
  itemId?: string
): string {
  const cleanSub = sanitizeLostItemName(subCategory)
    .replace(/^[（(]\s*[一二三四五六七八九十百零\d]+\s*[）)]\s*/u, '')
    .trim();
  const cleanMain = sanitizeLostItemName(mainCategory);

  if (cleanSub && !/^未細分/.test(cleanSub)) {
    if (cleanSub === '其他') {
      return cleanMain && !/^未分類/.test(cleanMain) ? `${cleanMain}（其他）` : '其他失物';
    }
    return cleanSub;
  }

  if (cleanMain && !/^未分類/.test(cleanMain)) {
    return cleanMain;
  }

  const normalized = sanitizeLostItemName(itemId);
  return normalized ? `遺失物 ${normalized}` : '遺失物';
}

/**
 * Returns the item's custom name if set; otherwise automatically upgrades empty or legacy
 * placeholder names (`失物 1`, `物品一`, etc.) to the clean subcategory name (`學生證`, etc.).
 */
export function resolveItemDisplayName(
  item: Pick<LostItem, 'id' | 'name' | 'mainCategory' | 'subCategory'>
): string {
  const clean = sanitizeLostItemName(item.name);
  if (clean && !isGenericPlaceholderItemName(clean)) {
    return clean;
  }
  const decoded = decodeItemCode(item.id);
  return deriveDefaultItemName(
    decoded?.mainCategory || item.mainCategory,
    decoded?.subCategory || item.subCategory,
    decoded?.normalizedId || item.id
  );
}

/**
 * Validates and builds the Apps Script v2.7 `rename_item` payload that writes
 * a custom item name to the Google Sheets 「物品名稱」 column without touching Column E images.
 */
export function buildRenameItemPayload(
  item: Pick<LostItem, 'id' | 'mainCategory' | 'subCategory' | 'itemSeq'>,
  rawName: unknown
):
  | {
      ok: true;
      payload: {
        type: 'rename_item';
        itemId: string;
        name: string;
        mainCategory: string;
        subCategory: string;
        itemSeq: number;
      };
    }
  | { ok: false; error: string } {
  const name = sanitizeLostItemName(rawName);
  if (!name) {
    return { ok: false, error: '請輸入失物名稱（1～80 字）。' };
  }
  const decoded = decodeItemCode(item.id);
  const itemId = decoded?.normalizedId || item.id.trim();
  if (!itemId) {
    return { ok: false, error: '缺少有效的失物編號。' };
  }
  return {
    ok: true,
    payload: {
      type: 'rename_item',
      itemId,
      name,
      mainCategory: decoded?.mainCategory || item.mainCategory,
      subCategory: decoded?.subCategory || item.subCategory,
      itemSeq: decoded?.itemSeq || item.itemSeq,
    },
  };
}

/**
 * Builds the Google Apps Script write-back payload that populates Columns B–D
 * (`總分類`, `細項分類`, `個體`) and optional custom `物品名稱` (Column F)
 * while explicitly leaving Column E embedded images untouched.
 */
export function buildColumnsBDWritebackPayload(
  items: Array<
    Pick<LostItem, 'id' | 'mainCategory' | 'subCategory' | 'itemSeq'> & {
      name?: string;
      sheetRow?: number;
    }
  >
) {
  return {
    type: 'sync_images' as const,
    targetColumns: 'B-D' as const,
    preserveImageColumn: true,
    items: items.map((it) => {
      const decoded = decodeItemCode(it.id);
      const mainCategory = decoded?.mainCategory || it.mainCategory;
      const subCategory = decoded?.subCategory || it.subCategory;
      const itemSeq = decoded?.itemSeq || it.itemSeq;
      const cleanName = sanitizeLostItemName(it.name);
      const isDefaultPlaceholder = isGenericPlaceholderItemName(cleanName);
      return {
        id: decoded?.normalizedId || it.id,
        sheetRow: it.sheetRow,
        mainCategory,
        subCategory,
        itemSeq,
        ...(cleanName && !isDefaultPlaceholder ? { name: cleanName } : {}),
        columns: [mainCategory, subCategory, itemSeq] as [string, string, number],
        imageUrl: '',
      };
    }),
  };
}

/**
 * Parses CSV text into LostItem entries (delegates to shared `parseTabularRows`).
 */
/**
 * Converts a Google Apps Script Web App `doGet` JSON payload
 * (`{ ok: true, items: [{ 編號, 總分類, ... }] }`) into a 2D tabular row matrix
 * compatible with `parseTabularRows`. Returns `null` if input is not valid Apps Script JSON.
 */
export function parseAppsScriptItemsJson(rawText: string): string[][] | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as {
      ok?: boolean;
      items?: Array<Record<string, unknown>>;
    };
    if (!parsed || parsed.ok !== true || !Array.isArray(parsed.items)) {
      return null;
    }
    if (parsed.items.length === 0) {
      return [['編號', '總分類', '細項分類', '個體', '圖片']];
    }
    const headerSet = new Set<string>();
    for (const item of parsed.items) {
      if (item && typeof item === 'object') {
        for (const key of Object.keys(item)) {
          if (key.trim()) headerSet.add(key);
        }
      }
    }
    const headers = Array.from(headerSet);
    if (headers.length === 0) {
      return [['編號', '總分類', '細項分類', '個體', '圖片']];
    }
    const rows: string[][] = [headers];
    for (const item of parsed.items) {
      if (!item || typeof item !== 'object') continue;
      rows.push(
        headers.map((h) => {
          const v = item[h];
          return v === null || v === undefined ? '' : String(v);
        })
      );
    }
    return rows;
  } catch {
    return null;
  }
}

export function parseGoogleSheetCsv(
  csvText: string,
  knownImages: Record<string, string> = {},
  allowEmptyItems = false
): SheetParseResult {
  const scriptRows = parseAppsScriptItemsJson(csvText);
  if (scriptRows) {
    return parseTabularRows(scriptRows, knownImages, 0, undefined, allowEmptyItems);
  }
  const rows = parseCsvRows(csvText);
  return parseTabularRows(rows, knownImages, 0, undefined, allowEmptyItems);
}

export interface MergeItemsResult {
  items: LostItem[];
  addedCount: number;
  updatedCount: number;
  keptCount: number;
  removedCount: number;
}

export interface MergeLostItemsOptions {
  /** Normalized or raw item IDs permanently deleted (e.g. completed pickups) that must never reappear */
  excludedIds?: ReadonlySet<string> | readonly string[];
}

function mergeMatchedItem(prev: LostItem, inc: LostItem, nowIso: string): LostItem {
  const mergedExtras =
    prev.extraColumns || inc.extraColumns
      ? { ...(prev.extraColumns ?? {}), ...(inc.extraColumns ?? {}) }
      : undefined;

  // Preserve existing custom name unless incoming explicitly provided a custom non-default name;
  // automatically upgrade legacy placeholders (`失物 1`, `物品一`) to clean subcategory names (`學生證`).
  const resolvedMain =
    inc.mainCategory && inc.mainCategory !== '未分類'
      ? inc.mainCategory
      : prev.mainCategory;
  const resolvedSub =
    inc.subCategory && inc.subCategory !== '未細分'
      ? inc.subCategory
      : prev.subCategory;
  const defaultDerivedName = deriveDefaultItemName(resolvedMain, resolvedSub, inc.id || prev.id);
  const incClean = sanitizeLostItemName(inc.name);
  const prevClean = sanitizeLostItemName(prev.name);
  const incIsPlaceholder = isGenericPlaceholderItemName(incClean);
  const prevIsPlaceholder = isGenericPlaceholderItemName(prevClean);
  const incIsCustom = !incIsPlaceholder && incClean !== defaultDerivedName;
  const prevIsCustom = !prevIsPlaceholder && prevClean !== defaultDerivedName;

  const mergedName = incIsCustom
    ? incClean
    : prevIsCustom
      ? prevClean
      : !incIsPlaceholder
        ? incClean
        : !prevIsPlaceholder
          ? prevClean
          : defaultDerivedName;

  return {
    ...prev,
    ...inc,
    name: mergedName,
    imageUrl: inc.imageUrl || prev.imageUrl,
    notes: inc.notes || prev.notes,
    mainCategory: resolvedMain,
    subCategory: resolvedSub,
    mainCategoryCode: inc.mainCategoryCode || prev.mainCategoryCode,
    subCategoryCode: inc.subCategoryCode || prev.subCategoryCode,
    itemSeq: inc.itemSeq || prev.itemSeq,
    extraColumns: mergedExtras,
    listedAt: prev.listedAt || inc.listedAt || prev.updatedAt || nowIso,
    delist: prev.delist ? { ...prev.delist } : inc.delist,
    updatedAt: nowIso,
  };
}

/**
 * Combines uploaded Excel/Sheets rows with the current website catalog:
 * - `'sync'`: Mirrors Google Sheets — adds new rows, updates matching rows while preserving
 *   local metadata (delist state, images, names), and REMOVES items deleted from Google Sheets.
 * - `'merge'` (default): Adds new rows and updates matching `#X-Y-Z` rows while keeping older items.
 * - `'replace'`: Replaces the website list with the uploaded rows.
 */
export function mergeLostItems(
  existing: LostItem[],
  incoming: LostItem[],
  mode: 'sync' | 'merge' | 'replace' = 'merge',
  options?: MergeLostItemsOptions
): MergeItemsResult {
  const excludedSet = new Set<string>();
  if (options?.excludedIds) {
    for (const raw of options.excludedIds) {
      const k = normalizeItemIdKey(raw);
      if (k) excludedSet.add(k);
    }
  }

  const filteredIncoming =
    excludedSet.size > 0
      ? incoming.filter((item) => !excludedSet.has(normalizeItemIdKey(item.id)))
      : incoming;

  const nowIso = new Date().toISOString();

  if (mode === 'replace') {
    return {
      items: filteredIncoming,
      addedCount: filteredIncoming.length,
      updatedCount: 0,
      keptCount: 0,
      removedCount: existing.length,
    };
  }

  if (mode === 'sync') {
    const existingByKey = new Map<string, LostItem>();
    for (const item of existing) {
      existingByKey.set(normalizeItemIdKey(item.id), item);
    }

    const next: LostItem[] = [];
    const seenKeys = new Set<string>();
    let addedCount = 0;
    let updatedCount = 0;

    for (const inc of filteredIncoming) {
      const key = normalizeItemIdKey(inc.id);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);

      const prev = existingByKey.get(key);
      if (prev) {
        next.push(mergeMatchedItem(prev, inc, nowIso));
        updatedCount += 1;
      } else {
        next.push({
          ...inc,
          listedAt: inc.listedAt || inc.updatedAt || nowIso,
        });
        addedCount += 1;
      }
    }

    let removedCount = 0;
    for (const prev of existing) {
      if (!seenKeys.has(normalizeItemIdKey(prev.id))) {
        removedCount += 1;
      }
    }

    return {
      items: next,
      addedCount,
      updatedCount,
      keptCount: 0,
      removedCount,
    };
  }

  const filteredExisting =
    excludedSet.size > 0
      ? existing.filter((item) => !excludedSet.has(normalizeItemIdKey(item.id)))
      : existing;
  const removedByExclusion = existing.length - filteredExisting.length;

  const next: LostItem[] = filteredExisting.map((item) => ({
    ...item,
    extraColumns: item.extraColumns ? { ...item.extraColumns } : undefined,
  }));
  const indexByKey = new Map<string, number>();
  next.forEach((item, idx) => indexByKey.set(normalizeItemIdKey(item.id), idx));

  let addedCount = 0;
  let updatedCount = 0;

  for (const inc of filteredIncoming) {
    const key = normalizeItemIdKey(inc.id);
    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      next[existingIdx] = mergeMatchedItem(next[existingIdx], inc, nowIso);
      updatedCount += 1;
    } else {
      indexByKey.set(key, next.length);
      next.push({
        ...inc,
        listedAt: inc.listedAt || inc.updatedAt || nowIso,
      });
      addedCount += 1;
    }
  }

  const keptCount = Math.max(0, filteredExisting.length - updatedCount);
  return {
    items: next,
    addedCount,
    updatedCount,
    keptCount,
    removedCount: removedByExclusion,
  };
}

/**
 * Pure transition for「撤回預約」(Withdraw Reservation):
 * - Marks the reservation as `'withdrawn'` so it no longer triggers reservation-based delisting.
 * - Re-lists the corresponding lost item (clears manual delisting flags) so it reappears on the catalog.
 */
export function applyWithdrawReservation(
  items: LostItem[],
  reservations: ReservationEntry[],
  reservationId: string,
  nowIso: string = new Date().toISOString()
): {
  items: LostItem[];
  reservations: ReservationEntry[];
  targetReservation: ReservationEntry | null;
  relistedItem: boolean;
} {
  const target = reservations.find((r) => r.id === reservationId) ?? null;
  if (!target) {
    return { items, reservations, targetReservation: null, relistedItem: false };
  }

  const targetKey = normalizeItemIdKey(target.itemId);
  let relistedItem = false;

  const nextItems = items.map((item) => {
    if (normalizeItemIdKey(item.id) !== targetKey) return item;
    relistedItem = true;
    return {
      ...item,
      delist: {
        ...(item.delist ?? {}),
        manualDelisted: false,
        delistedAt: undefined,
        delistReason: undefined,
      },
      updatedAt: nowIso,
    };
  });

  const nextReservations = reservations.map((r) =>
    r.id === reservationId
      ? {
          ...r,
          status: 'withdrawn' as const,
          withdrawnAt: nowIso,
        }
      : r
  );

  return {
    items: nextItems,
    reservations: nextReservations,
    targetReservation: target,
    relistedItem,
  };
}

/**
 * Pure transition for「完成預約」(Complete Pickup):
 * - Permanently removes the lost item from the website catalog.
 * - Adds its normalized ID to `deletedItemIds` so future syncs/caches will never bring it back.
 * - Marks the reservation as `'completed'`.
 */
export function applyCompleteReservation(
  items: LostItem[],
  reservations: ReservationEntry[],
  deletedItemIds: string[],
  reservationId: string,
  nowIso: string = new Date().toISOString()
): {
  items: LostItem[];
  reservations: ReservationEntry[];
  deletedItemIds: string[];
  targetReservation: ReservationEntry | null;
  removedItemCount: number;
} {
  const target = reservations.find((r) => r.id === reservationId) ?? null;
  if (!target) {
    return {
      items,
      reservations,
      deletedItemIds,
      targetReservation: null,
      removedItemCount: 0,
    };
  }

  const targetKey = normalizeItemIdKey(target.itemId);
  const nextItems = items.filter((item) => normalizeItemIdKey(item.id) !== targetKey);
  const removedItemCount = items.length - nextItems.length;

  const nextDeletedSet = new Set(deletedItemIds.map(normalizeItemIdKey).filter(Boolean));
  if (targetKey) {
    nextDeletedSet.add(targetKey);
  }

  const nextReservations = reservations.map((r) =>
    r.id === reservationId
      ? {
          ...r,
          status: 'completed' as const,
          completedAt: nowIso,
        }
      : r
  );

  return {
    items: nextItems,
    reservations: nextReservations,
    deletedItemIds: Array.from(nextDeletedSet),
    targetReservation: target,
    removedItemCount,
  };
}

/**
 * Pure transition for deleting a single reservation log record (`×` button) to prevent log bloat.
 */
export function applyDeleteReservationRecord(
  reservations: ReservationEntry[],
  reservationId: string
): ReservationEntry[] {
  return reservations.filter((r) => r.id !== reservationId);
}

export function resolveImageUrlForExport(
  imageUrl: string | undefined,
  baseOrigin: string
): string {
  if (!imageUrl) return '';
  if (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith('data:image/')) {
    return imageUrl;
  }
  const cleanOrigin = baseOrigin.replace(/\/$/, '');
  const cleanPath = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;
  return cleanOrigin ? `${cleanOrigin}${cleanPath}` : cleanPath;
}

/**
 * Collects all custom extra column names across the current catalog and uploaded headers.
 */
export function collectExtraHeaders(
  items: LostItem[],
  originalHeaders: string[] = []
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const h of originalHeaders) {
    const clean = h.trim();
    const norm = clean.replace(/\s+/g, '').toLowerCase();
    if (!clean || isReservedHeader(norm) || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }

  for (const item of items) {
    if (!item.extraColumns) continue;
    for (const key of Object.keys(item.extraColumns)) {
      const clean = key.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      result.push(clean);
    }
  }

  return result;
}

export interface EnrichedSheetTable {
  headers: string[];
  rows: (string | number)[][];
}

/**
 * Builds the enriched bidirectional Excel table:
 * Keeps all custom columns uploaded from Excel AND directly adds the website's
 * organized `#X-Y-Z` fields (`總分類`, `細分類`, `序號`, `總分類代碼`, `細分類代碼`,
 * `圖片網址`, optional `圖片預覽公式`, `備註`, `整理狀態`, `更新時間`).
 */
export function buildEnrichedSheetRows(
  items: LostItem[],
  baseOrigin = '',
  includeImageFormula = false,
  originalHeaders: string[] = []
): EnrichedSheetTable {
  const extraHeaders = collectExtraHeaders(items, originalHeaders);
  const headers: string[] = [
    '編號',
    '圖片',
    ...extraHeaders,
    '總分類',
    '細分類',
    '序號',
    '總分類代碼',
    '細分類代碼',
    ...(includeImageFormula ? ['圖片預覽公式'] : []),
    '備註',
    '整理狀態',
    '更新時間',
  ];

  const rows = items.map((item) => {
    const fullImg = resolveImageUrlForExport(item.imageUrl, baseOrigin);
    const decoded = decodeItemCode(item.id);
    const mainCode = item.mainCategoryCode || decoded?.mainCategoryCode || '';
    const subCode = item.subCategoryCode || decoded?.subCategoryCode || '';
    const seq = item.itemSeq || decoded?.itemSeq || '';
    const organized = Boolean(decoded) && item.mainCategory !== '未分類';

    const row: (string | number)[] = [
      item.id,
      fullImg,
      ...extraHeaders.map((h) => item.extraColumns?.[h] ?? ''),
      item.mainCategory,
      item.subCategory,
      seq,
      mainCode,
      subCode,
    ];

    if (includeImageFormula) {
      row.push(fullImg && /^https?:\/\//i.test(fullImg) ? `=IMAGE("${fullImg}")` : '');
    }

    row.push(
      item.notes ?? '',
      organized ? '已依編號自動整理' : '自訂編號',
      item.updatedAt ? formatDateTime(item.updatedAt) : ''
    );
    return row;
  });

  return { headers, rows };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports Excel-ready CSV with UTF-8 BOM matching the user's revised `編號,圖片` logic
 * plus all preserved extra columns and website-organized `#X-Y-Z` fields.
 */
export function exportItemsToExcelCsv(
  items: LostItem[],
  baseOrigin = '',
  includeImageFormula = false,
  originalHeaders: string[] = []
): string {
  const { headers, rows } = buildEnrichedSheetRows(
    items,
    baseOrigin,
    includeImageFormula,
    originalHeaders
  );
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function exportItemsToTsv(
  items: LostItem[],
  baseOrigin = '',
  originalHeaders: string[] = []
): string {
  const { headers, rows } = buildEnrichedSheetRows(
    items,
    baseOrigin,
    false,
    originalHeaders
  );
  const lines = [headers.join('\t'), ...rows.map((r) => r.join('\t'))];
  return lines.join('\n');
}

export function exportSearchLogsToCsv(logs: SearchLogEntry[]): string {
  const header = ['時間', '來源', '總分類', '細分類', '關鍵字', '結果數量'];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...logs.map((log) =>
      [
        log.timestamp,
        log.source === 'ai'
          ? 'AI 辦公室'
          : log.source === 'view'
            ? '瀏覽物品'
            : log.source === 'reservation'
              ? '預約領取'
              : '分類篩選',
        log.mainCategory === 'all' ? '全部' : log.mainCategory,
        log.subCategory === 'all' ? '全部' : log.subCategory,
        log.keyword,
        log.resultCount,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const PICKUP_SLOTS: readonly PickupSlot[] = ['上午大下課', '下午大下課'] as const;

/**
 * Formats a Date into YYYY-MM-DD in Asia/Taipei (UTC+8, campus local time).
 */
export function formatTaipeiDate(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC+8 manual offset
  }
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/**
 * Returns the earliest allowed pickup date (tomorrow in Asia/Taipei, YYYY-MM-DD)
 * enforcing the "必須至少前一天預約" rule.
 */
export function getMinReservationDate(now: Date = new Date()): string {
  const todayStr = formatTaipeiDate(now);
  const [y, m, d] = todayStr.split('-').map((n) => Number.parseInt(n, 10));
  const tomorrowUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${tomorrowUtc.getUTCFullYear()}-${pad(tomorrowUtc.getUTCMonth() + 1)}-${pad(tomorrowUtc.getUTCDate())}`;
}

function isValidCalendarDate(ymd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function sanitizeSingleLine(raw: string, maxLen: number): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export interface ReservationInput {
  itemId: string;
  itemName?: string;
  mainCategory?: string;
  subCategory?: string;
  studentName: string;
  studentId: string;
  pickupDate: string;
  pickupSlot: string;
  teacherEmail?: string;
}

export interface ValidatedReservation {
  itemId: string;
  itemName: string;
  mainCategory: string;
  subCategory: string;
  itemLabel: string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  pickupDate: string;
  pickupSlot: PickupSlot;
  pickupTimeLabel: string;
  teacherEmail: string;
}

export type ReservationValidationResult =
  | { ok: true; data: ValidatedReservation }
  | { ok: false; error: string };

export const STUDENT_EMAIL_DOMAIN = 'stu.kcislk.ntpc.edu.tw';
export const STUDENT_ID_REGEX = /^(ls|lj)\d{5}$/i;

export function normalizeStudentId(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F\s]+/g, '').trim().toUpperCase();
}

export function isValidStudentId(raw: string): boolean {
  return STUDENT_ID_REGEX.test(normalizeStudentId(raw));
}

/**
 * Derives the official KCIS Linkou student verification email from a valid lsxxxxx / ljxxxxx ID.
 * Returns null if the student ID does not strictly match /^(ls|lj)\d{5}$/i.
 */
export function deriveStudentCampusEmail(rawStudentId: string): string | null {
  const normalized = normalizeStudentId(rawStudentId);
  if (!STUDENT_ID_REGEX.test(normalized)) return null;
  return `${normalized.toLowerCase()}@${STUDENT_EMAIL_DOMAIN}`;
}

export const MAX_RESERVATION_MONTHS = 2;

export const PICKUP_SLOT_TIMES: Record<PickupSlot, { start: string; end: string }> = {
  上午大下課: { start: '09:45', end: '10:05' },
  下午大下課: { start: '14:50', end: '15:05' },
};

function formatUtcYmd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Returns the latest allowed pickup date (exact +2 calendar months from today in Asia/Taipei).
 * Clamps day to the last day of the target month when needed (e.g. Dec 31 -> Feb 28/29).
 */
export function getMaxReservationDate(now: Date = new Date()): string {
  const todayStr = formatTaipeiDate(now);
  const [y, m, d] = todayStr.split('-').map((n) => Number.parseInt(n, 10));
  const targetMonthIndex = m - 1 + MAX_RESERVATION_MONTHS;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, daysInTargetMonth);
  return formatUtcYmd(new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)));
}

/**
 * Returns true if the given YYYY-MM-DD calendar date falls on Saturday (6) or Sunday (0).
 */
export function isWeekendDate(ymd: string): boolean {
  if (!isValidCalendarDate(ymd)) return false;
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

function normalizeDateText(raw: string): string {
  return raw
    .replace(/[\uFF10-\uFF19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xff10 + 48))
    .replace(/／/g, '/')
    .replace(/－/g, '-')
    .replace(/\u3000/g, ' ')
    .trim();
}

function toPaddedYmd(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const ymd = `${year}-${pad(month)}-${pad(day)}`;
  return isValidCalendarDate(ymd) ? ymd : null;
}

/**
 * Parses a single date string in `year/month/date`, `YYYY-MM-DD`, `YYYY年M月D日`, or `M/D` format.
 */
export function parseSingleFlexibleDate(
  raw: string,
  now: Date = new Date(),
  fallbackYear?: number
): string | null {
  const cleaned = normalizeDateText(raw);
  if (!cleaned) return null;

  // Full date: YYYY/M/D, YYYY-M-D, YYYY.M.D, or YYYY年M月D日
  const fullMatch = /^(\d{4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})\s*日?$/.exec(cleaned);
  if (fullMatch) {
    return toPaddedYmd(
      Number.parseInt(fullMatch[1], 10),
      Number.parseInt(fullMatch[2], 10),
      Number.parseInt(fullMatch[3], 10)
    );
  }

  // Short date without year: M/D or M月D日 (fallback when Sheet omitted year)
  const shortMatch = /^(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*日?$/.exec(cleaned);
  if (shortMatch) {
    const month = Number.parseInt(shortMatch[1], 10);
    const day = Number.parseInt(shortMatch[2], 10);
    if (fallbackYear) {
      return toPaddedYmd(fallbackYear, month, day);
    }
    const todayStr = formatTaipeiDate(now);
    const currentYear = Number.parseInt(todayStr.slice(0, 4), 10);
    const candidateThisYear = toPaddedYmd(currentYear, month, day);
    if (!candidateThisYear) return null;
    // If M/D is more than 60 days earlier than today (e.g. today is Dec 23 and cell says 1/1), treat as next year
    const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
    const candMs = Date.parse(`${candidateThisYear}T00:00:00Z`);
    if (todayMs - candMs > 60 * 24 * 60 * 60 * 1000) {
      return toPaddedYmd(currentYear + 1, month, day) ?? candidateThisYear;
    }
    return candidateThisYear;
  }

  return null;
}

/**
 * Parses a single cell from Google Sheets 「可預約時間」/「可預約時間表」.
 * Supports:
 * - Single date: `2026/12/25`, `2026-12-25`, `12/25`
 * - Date range: `2027/1/20–2027/2/10`, `2027/1/20-2027/2/10`, `2027/1/20 ~ 2027/2/10`, `2027/1/20至2027/2/10`
 */
export function parseUnavailableDateExpression(
  raw: string,
  note?: string,
  now: Date = new Date()
): UnavailableDateRule | null {
  const cleaned = normalizeDateText(raw);
  if (!cleaned) return null;

  // Date range pattern: en-dash (–), em-dash (—), tilde (~ / ～), 至, 到, or hyphen between two dates
  const rangeRegex =
    /^(\d{4}[\/.\-年]\d{1,2}[\/.\-月]\d{1,2}日?|\d{1,2}[\/月]\d{1,2}日?)\s*(?:–|—|~|～|至|到|-(?=\s*(?:\d{4}[\/.\-年]|\d{1,2}[\/月])))\s*(\d{4}[\/.\-年]\d{1,2}[\/.\-月]\d{1,2}日?|\d{1,2}[\/月]\d{1,2}日?)$/;
  const rangeMatch = rangeRegex.exec(cleaned);
  if (rangeMatch) {
    const startDate = parseSingleFlexibleDate(rangeMatch[1], now);
    if (!startDate) return null;
    const startYear = Number.parseInt(startDate.slice(0, 4), 10);
    let endDate = parseSingleFlexibleDate(rangeMatch[2], now, startYear);
    if (!endDate) return null;
    // Handle year wrap when end omitted year (e.g. 2026/12/28–1/3 -> 2027-01-03)
    if (endDate < startDate && !/^\d{4}/.test(rangeMatch[2])) {
      const nextYearEnd = parseSingleFlexibleDate(rangeMatch[2], now, startYear + 1);
      if (nextYearEnd) endDate = nextYearEnd;
    }
    const [orderedStart, orderedEnd] =
      startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
    return {
      start: orderedStart,
      end: orderedEnd,
      raw: raw.trim(),
      note: note?.trim() || undefined,
    };
  }

  const single = parseSingleFlexibleDate(cleaned, now);
  if (!single) return null;
  return {
    start: single,
    end: single,
    raw: raw.trim(),
    note: note?.trim() || undefined,
  };
}

/**
 * Parses 2D rows from Google Sheets 「可預約時間」/「可預約時間表」 into normalized UnavailableDateRule[].
 * Handles:
 * - Column A = single date or range (`YYYY/M/D` or `YYYY/M/D–YYYY/M/D`), Column B = optional reason/note
 * - Column A = start date, Column B = end date, Column C = optional reason/note
 */
export function parseUnavailableSheetRows(
  rows: string[][],
  now: Date = new Date()
): UnavailableDateRule[] {
  const rules: UnavailableDateRule[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) continue;
    const colA = String(row[0] ?? '').trim();
    const colB = String(row[1] ?? '').trim();
    const colC = String(row[2] ?? '').trim();

    if (!colA) continue;
    // Skip header rows
    if (/^(不可預約|可預約|排除|日期|開始日期|時間|休假|date)/i.test(colA)) continue;

    // Check if colA is a single date AND colB is ALSO a date (two-column range)
    const parsedA = parseUnavailableDateExpression(colA, undefined, now);
    const parsedB = colB ? parseSingleFlexibleDate(colB, now) : null;

    let rule: UnavailableDateRule | null = null;
    if (parsedA && parsedA.start === parsedA.end && parsedB) {
      const [start, end] = parsedA.start <= parsedB ? [parsedA.start, parsedB] : [parsedB, parsedA.start];
      rule = {
        start,
        end,
        raw: `${colA}–${colB}`,
        note: colC || undefined,
      };
    } else if (parsedA) {
      rule = {
        ...parsedA,
        note: colB || parsedA.note,
      };
    } else {
      // Scan other cells in the row in case column A had a label like "寒假" and column B had the date range
      for (let i = 1; i < row.length; i += 1) {
        const candidate = parseUnavailableDateExpression(String(row[i] ?? ''), colA, now);
        if (candidate) {
          rule = candidate;
          break;
        }
      }
    }

    if (rule) {
      const key = `${rule.start}|${rule.end}`;
      if (!seen.has(key)) {
        seen.add(key);
        rules.push(rule);
      }
    }
  }

  return rules.sort((a, b) => a.start.localeCompare(b.start));
}

export function formatUnavailableRuleLabel(rule: UnavailableDateRule): string {
  const s = rule.start.replace(/-/g, '/');
  const e = rule.end.replace(/-/g, '/');
  const rangeText = rule.start === rule.end ? s : `${s}–${e}`;
  return rule.note ? `${rangeText}（${rule.note}）` : rangeText;
}

export type DateAvailabilityResult =
  | { available: true }
  | {
      available: false;
      code: 'INVALID' | 'TOO_EARLY' | 'TOO_LATE' | 'WEEKEND' | 'BLOCKED';
      reason: string;
      shortLabel: string;
      matchedRule?: UnavailableDateRule;
    };

/**
 * Evaluates whether a given YYYY-MM-DD pickup date is bookable under all rules:
 * 1. At least 1 day ahead (>= tomorrow in Asia/Taipei)
 * 2. Within 2 months max (<= today + 2 months in Asia/Taipei)
 * 3. Not a weekend (Saturday or Sunday)
 * 4. Not excluded by Google Sheets 「可預約時間」 single dates or ranges
 */
export function getDateUnavailabilityReason(
  ymd: string,
  unavailableRules: UnavailableDateRule[] = [],
  now: Date = new Date()
): DateAvailabilityResult {
  if (!isValidCalendarDate(ymd)) {
    return {
      available: false,
      code: 'INVALID',
      reason: '請選擇有效的預約領取日期。',
      shortLabel: '無效日期',
    };
  }

  const minDate = getMinReservationDate(now);
  if (ymd < minDate) {
    return {
      available: false,
      code: 'TOO_EARLY',
      reason: `預約領取必須至少前一天申請，最早可選擇 ${minDate}。`,
      shortLabel: '需前一天預約',
    };
  }

  const maxDate = getMaxReservationDate(now);
  if (ymd > maxDate) {
    return {
      available: false,
      code: 'TOO_LATE',
      reason: `預約時間上限為二個月內，最晚可選擇 ${maxDate}。`,
      shortLabel: '超過二個月上限',
    };
  }

  if (isWeekendDate(ymd)) {
    return {
      available: false,
      code: 'WEEKEND',
      reason: '週末（六、日）不開放領取，請改選平日上課日。',
      shortLabel: '週末不開放',
    };
  }

  const matchedRule = unavailableRules.find((r) => ymd >= r.start && ymd <= r.end);
  if (matchedRule) {
    const label = formatUnavailableRuleLabel(matchedRule);
    return {
      available: false,
      code: 'BLOCKED',
      reason: `此日期列於「可預約時間」排除清單（${label}），請改選其他平日。`,
      shortLabel: matchedRule.note || '不可預約',
      matchedRule,
    };
  }

  return { available: true };
}

/**
 * Finds the earliest valid bookable date between minDate and maxDate (skipping weekends & blocked dates).
 */
export function getFirstAvailableReservationDate(
  unavailableRules: UnavailableDateRule[] = [],
  now: Date = new Date()
): string | null {
  const minDate = getMinReservationDate(now);
  const maxDate = getMaxReservationDate(now);
  const [y, m, d] = minDate.split('-').map((n) => Number.parseInt(n, 10));
  let cursor = new Date(Date.UTC(y, m - 1, d));

  for (let i = 0; i < 80; i += 1) {
    const ymd = formatUtcYmd(cursor);
    if (ymd > maxDate) break;
    if (getDateUnavailabilityReason(ymd, unavailableRules, now).available) {
      return ymd;
    }
    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000);
  }
  return null;
}

/**
 * Builds a pre-filled Google Calendar event creation URL (Asia/Taipei timezone)
 * so students or teachers can also add the pickup reminder with one click.
 */
export function buildGoogleCalendarLink(params: {
  itemId: string;
  itemName: string;
  studentName: string;
  studentId: string;
  pickupDate: string;
  pickupSlot: PickupSlot;
}): string {
  const times = PICKUP_SLOT_TIMES[params.pickupSlot] ?? PICKUP_SLOT_TIMES['上午大下課'];
  const compactDate = params.pickupDate.replace(/-/g, '');
  const startCompact = `${compactDate}T${times.start.replace(':', '')}00`;
  const endCompact = `${compactDate}T${times.end.replace(':', '')}00`;
  const title = `【失物招領領取】${params.itemId} ${params.itemName}（${params.studentName}）`;
  const details = [
    `失物編號：${params.itemId}`,
    `物品名稱：${params.itemName}`,
    `預約人：${params.studentName}（${params.studentId}）`,
    `領取時段：${params.pickupDate} ${params.pickupSlot}（${times.start}–${times.end}）`,
    `提醒：請攜帶學生證前往學務處生輔組核對領取。`,
  ].join('\n');

  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startCompact}/${endCompact}`,
    ctz: 'Asia/Taipei',
    location: '學務處生輔組（失物招領處）',
    details,
  });
  return `https://calendar.google.com/calendar/render?${qs.toString()}`;
}

/**
 * Validates reservation inputs on both client and server:
 * - Requires name, student ID, valid date >= tomorrow and <= +2 months (Asia/Taipei)
 * - Excludes weekends (Sat/Sun) and Google Sheets 「可預約時間」 single dates / ranges
 * - Requires slot (上午大下課 / 下午大下課)
 * - Strips line breaks/control chars to prevent email header injection.
 */
export function validateReservationInput(
  input: ReservationInput,
  now: Date = new Date(),
  unavailableRules: UnavailableDateRule[] = []
): ReservationValidationResult {
  const itemId = sanitizeSingleLine(String(input.itemId ?? ''), 40);
  const itemName = sanitizeSingleLine(String(input.itemName ?? ''), 80);
  const mainCategory = sanitizeSingleLine(String(input.mainCategory ?? ''), 40);
  const subCategory = sanitizeSingleLine(String(input.subCategory ?? ''), 40);
  const studentName = sanitizeSingleLine(String(input.studentName ?? ''), 40);
  const rawStudentId = sanitizeSingleLine(String(input.studentId ?? ''), 30);
  const studentId = normalizeStudentId(rawStudentId);
  const pickupDate = String(input.pickupDate ?? '').trim();
  const pickupSlotRaw = String(input.pickupSlot ?? '').trim();
  const rawEmail = sanitizeSingleLine(String(input.teacherEmail ?? ''), 120);

  if (!itemId) {
    return { ok: false, error: '找不到要預約的失物編號，請重新點選物品。' };
  }
  if (!studentName) {
    return { ok: false, error: '請輸入預約人姓名。' };
  }
  if (!studentId) {
    return { ok: false, error: '請輸入學號（格式：lsxxxxx 或 ljxxxxx）。' };
  }
  const studentEmail = deriveStudentCampusEmail(studentId);
  if (!studentEmail) {
    return {
      ok: false,
      error: '學號格式無效：必須為 ls 或 lj 加上 5 位數字（例如 ls12345 或 lj67890），系統才能寄送預約通知信至 @stu.kcislk.ntpc.edu.tw。',
    };
  }

  const availability = getDateUnavailabilityReason(pickupDate, unavailableRules, now);
  if (!availability.available) {
    return { ok: false, error: availability.reason };
  }

  if (pickupSlotRaw !== '上午大下課' && pickupSlotRaw !== '下午大下課') {
    return { ok: false, error: '請選擇領取時段（上午大下課或下午大下課）。' };
  }

  const teacherEmail =
    rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : DEFAULT_TEACHER_EMAIL;

  const categoryNote =
    mainCategory || subCategory
      ? `（${[mainCategory, subCategory].filter(Boolean).join('／')}）`
      : '';
  const itemLabel = `${itemId}${itemName ? ` ${itemName}` : ''}${categoryNote}`;
  const pickupTimeLabel = `${pickupDate} ${pickupSlotRaw}`;

  return {
    ok: true,
    data: {
      itemId,
      itemName: itemName || itemId,
      mainCategory,
      subCategory,
      itemLabel,
      studentName,
      studentId,
      studentEmail,
      pickupDate,
      pickupSlot: pickupSlotRaw,
      pickupTimeLabel,
      teacherEmail,
    },
  };
}

export function buildReservationWritebackPayload(validated: ValidatedReservation) {
  const slotTimes = PICKUP_SLOT_TIMES[validated.pickupSlot];
  return {
    type: 'reservation' as const,
    sheetName: '預約紀錄',
    fallbackSheetName: '工作表2',
    itemId: validated.itemId,
    itemName: validated.itemName,
    mainCategory: validated.mainCategory,
    subCategory: validated.subCategory,
    itemLabel: validated.itemLabel,
    studentName: validated.studentName,
    studentId: validated.studentId,
    studentEmail: validated.studentEmail,
    pickupDate: validated.pickupDate,
    pickupSlot: validated.pickupSlot,
    pickupSlotStart: slotTimes.start,
    pickupSlotEnd: slotTimes.end,
    pickupTimeLabel: validated.pickupTimeLabel,
    teacherEmail: validated.teacherEmail,
    notifyMode: 'immediate-and-pickup-day-0800' as const,
    notifyHour: 8,
    sendImmediateTeacherEmail: true,
    sendStudentNotificationEmail: true,
    createCalendarEvent: true,
    createdAt: new Date().toISOString(),
  };
}

export function exportReservationsToCsv(reservations: ReservationEntry[]): string {
  const header = [
    '預約項目',
    '姓名',
    '學號',
    '預約時間',
    '通知信箱',
    'Google日曆同步',
    '預約日08:00提醒',
    '同步狀態',
    '送出時間',
  ];
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...reservations.map((r) =>
      [
        `${r.itemId} ${r.itemName}（${[r.mainCategory, r.subCategory].filter(Boolean).join('／')}）`,
        r.studentName,
        r.studentId,
        r.pickupTimeLabel,
        r.teacherEmail,
        r.calendarSynced ? '已寫入日曆' : '未同步日曆',
        r.reminderStatusText || (r.reminderScheduled ? `已排程 ${r.pickupDate} 08:00` : '待排程'),
        r.syncStatus === 'synced'
          ? '已回寫試算表並排程'
          : r.syncStatus === 'sheet-only'
            ? '已回寫試算表（待日曆／提醒授權）'
            : '待同步',
        formatDateTime(r.createdAt),
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Seamlessly upgrades returning browsers whose localStorage still holds the
 * pre-transfer personal defaults (Sheet ID, Apps Script ID, or teacher email)
 * to the newly transferred account defaults, while preserving any custom values.
 */
export function migrateLegacySheetsConfig(saved: Partial<SheetsConfig> | null | undefined): SheetsConfig {
  const rawCsvUrl = typeof saved?.csvUrl === 'string' ? saved.csvUrl.trim() : '';
  const rawAppsScriptUrl =
    typeof saved?.appsScriptUrl === 'string' ? saved.appsScriptUrl.trim() : '';
  const rawTeacherEmail =
    typeof saved?.teacherEmail === 'string' ? saved.teacherEmail.trim() : '';

  const migratedCsvUrl =
    !rawCsvUrl || rawCsvUrl.includes(LEGACY_GOOGLE_SHEET_ID)
      ? DEFAULT_GOOGLE_SHEET_URL
      : rawCsvUrl;

  const migratedAppsScriptUrl =
    !rawAppsScriptUrl || rawAppsScriptUrl.includes(LEGACY_APPS_SCRIPT_ID)
      ? DEFAULT_APPS_SCRIPT_URL
      : formatAppsScriptEndpoint(rawAppsScriptUrl);

  const migratedTeacherEmail =
    !rawTeacherEmail || rawTeacherEmail.toLowerCase() === LEGACY_TEACHER_EMAIL.toLowerCase()
      ? DEFAULT_TEACHER_EMAIL
      : rawTeacherEmail;

  const savedSourceMode = saved?.sourceMode as string | undefined;
  const resolvedSourceMode: SheetsConfig['sourceMode'] =
    savedSourceMode === 'uploaded-excel' || savedSourceMode === 'uploaded-csv'
      ? savedSourceMode
      : 'google-sheet';

  return {
    csvUrl: migratedCsvUrl,
    appsScriptUrl: migratedAppsScriptUrl,
    teacherEmail: migratedTeacherEmail,
    lastSyncedAt: saved?.lastSyncedAt ?? null,
    lastWriteBackAt: saved?.lastWriteBackAt ?? null,
    sourceMode: resolvedSourceMode,
    autoSyncOnLoad: saved?.autoSyncOnLoad ?? true,
    autoWriteBackBD: saved?.autoWriteBackBD ?? true,
  };
}

