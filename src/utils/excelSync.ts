import * as XLSX from 'xlsx';
import { CATEGORY_DEFINITIONS } from '../data/categories';
import { BUILTIN_IMAGE_BY_CODE } from '../data/seedItems';
import type { LostItem, SearchLogEntry } from '../types';
import {
  buildEnrichedSheetRows,
  formatDateTime,
  parseTabularRows,
  type SheetParseResult,
} from './lostFoundLogic';

export interface ExcelParseResult extends SheetParseResult {
  sheetName: string;
  fileName: string;
}

/**
 * Extracts visible text or `=IMAGE("...")` formula string from a worksheet so
 * Google Sheets / Excel image formulas survive `.xlsx` upload.
 */
function sheetToStringRows(sheet: XLSX.WorkSheet): string[][] {
  const ref = sheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr];
      if (!cell) {
        row.push('');
      } else if (typeof cell.f === 'string' && /^IMAGE\(/i.test(cell.f.trim())) {
        row.push(`=${cell.f.trim()}`);
      } else {
        row.push(String(cell.w ?? cell.v ?? '').trim());
      }
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Parses a real Excel (.xlsx / .xls) or CSV ArrayBuffer into LostItem records.
 * Automatically picks the first sheet containing a `編號` column, decodes `#X-Y-Z`,
 * and preserves all custom columns from the user's file.
 */
export function parseExcelFileBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  knownImages: Record<string, string> = BUILTIN_IMAGE_BY_CODE,
  existingItemsCount = 0
): ExcelParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array', cellFormula: true });
  } catch {
    return {
      mode: 'invalid',
      items: [],
      originalHeaders: [],
      analyzedWritebackRows: [],
      sheetName: '',
      fileName,
      message: `無法讀取檔案「${fileName}」，請確認為有效的 .xlsx、.xls 或 .csv 檔案。`,
      warnings: [],
    };
  }

  if (!workbook.SheetNames.length) {
    return {
      mode: 'invalid',
      items: [],
      originalHeaders: [],
      analyzedWritebackRows: [],
      sheetName: '',
      fileName,
      message: `檔案「${fileName}」中找不到任何工作表。`,
      warnings: [],
    };
  }

  // Pick the first worksheet that parses as valid items; otherwise fall back to first sheet's error
  let fallback: ExcelParseResult | null = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = sheetToStringRows(sheet);
    const parsed = parseTabularRows(rows, knownImages, existingItemsCount);
    const wrapped: ExcelParseResult = {
      ...parsed,
      sheetName,
      fileName,
    };
    if (parsed.mode === 'items') {
      return wrapped;
    }
    if (!fallback) fallback = wrapped;
  }

  return (
    fallback ?? {
      mode: 'invalid',
      items: [],
      originalHeaders: [],
      analyzedWritebackRows: [],
      sheetName: workbook.SheetNames[0],
      fileName,
      message: `檔案「${fileName}」中找不到包含「編號」欄位的工作表。`,
      warnings: [],
    }
  );
}

export interface BuildWorkbookOptions {
  baseOrigin?: string;
  includeImageFormula?: boolean;
  originalHeaders?: string[];
  sheetName?: string;
}

/**
 * Generates an enriched multi-sheet Excel (.xlsx) workbook combining:
 * 1. Main sheet (preserves original sheet name & custom columns + adds website-organized `#X-Y-Z` columns)
 * 2. `分類代碼表` (full #1–#6 reference chart for Excel VLOOKUP/XLOOKUP)
 * 3. `搜尋紀錄痕跡` (website search/view trace log)
 */
export function buildEnrichedExcelWorkbook(
  items: LostItem[],
  searchLogs: SearchLogEntry[],
  options: BuildWorkbookOptions = {}
): XLSX.WorkBook {
  const {
    baseOrigin = '',
    includeImageFormula = true,
    originalHeaders = [],
    sheetName = '失物清單',
  } = options;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Enriched Lost & Found Items
  const { headers, rows } = buildEnrichedSheetRows(
    items,
    baseOrigin,
    includeImageFormula,
    originalHeaders
  );
  const itemsAoA: (string | number)[][] = [headers, ...rows];
  const wsItems = XLSX.utils.aoa_to_sheet(itemsAoA);

  // Write real Excel formula cell for `圖片預覽公式` column when present
  const formulaColIdx = headers.indexOf('圖片預覽公式');
  if (formulaColIdx >= 0) {
    rows.forEach((row, rIdx) => {
      const val = String(row[formulaColIdx] ?? '');
      if (val.startsWith('=IMAGE(')) {
        const addr = XLSX.utils.encode_cell({ r: rIdx + 1, c: formulaColIdx });
        wsItems[addr] = { t: 's', f: val.slice(1) };
      }
    });
  }

  wsItems['!cols'] = headers.map((h, idx) => {
    let maxLen = h.length * 2;
    for (const r of rows) {
      const s = String(r[idx] ?? '');
      maxLen = Math.max(maxLen, Math.min(48, s.length + 2));
    }
    return { wch: Math.max(12, maxLen) };
  });

  const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || '失物清單';
  XLSX.utils.book_append_sheet(wb, wsItems, safeSheetName);

  // Sheet 2: Category Code Reference Table
  const codeRows: (string | number)[][] = [
    ['編號前綴', '總分類代碼', '總分類', '細分類代碼', '細分類'],
  ];
  for (const cat of CATEGORY_DEFINITIONS) {
    for (const sub of cat.subCategories) {
      codeRows.push([
        `#${cat.code}-${sub.code}-`,
        cat.code,
        cat.mainCategory,
        sub.code,
        sub.label,
      ]);
    }
  }
  const wsCodes = XLSX.utils.aoa_to_sheet(codeRows);
  wsCodes['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsCodes, '分類代碼表');

  // Sheet 3: Search Logs
  const logRows: (string | number)[][] = [
    ['時間', '來源', '總分類', '細分類', '關鍵字', '結果數量'],
    ...searchLogs.map((log) => [
      formatDateTime(log.timestamp),
      log.source === 'ai'
        ? 'AI 辦公室'
        : log.source === 'view'
          ? '點閱失物'
          : '分類搜尋',
      log.mainCategory === 'all' ? '全部' : log.mainCategory,
      log.subCategory === 'all' ? '全部' : log.subCategory,
      log.keyword,
      log.resultCount,
    ]),
  ];
  const wsLogs = XLSX.utils.aoa_to_sheet(logRows);
  wsLogs['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
    { wch: 18 },
    { wch: 28 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLogs, '搜尋紀錄痕跡');

  return wb;
}

/**
 * Triggers browser download of the enriched `.xlsx` Excel workbook.
 */
export function downloadEnrichedExcelFile(
  items: LostItem[],
  searchLogs: SearchLogEntry[],
  options: BuildWorkbookOptions & { baseFileName?: string } = {}
): string {
  const wb = buildEnrichedExcelWorkbook(items, searchLogs, options);
  const cleanBase = (options.baseFileName || '失物招領處')
    .replace(/\.(xlsx|xls|csv)$/i, '')
    .trim();
  const fileName = `${cleanBase || '失物招領處'}_已整合.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
