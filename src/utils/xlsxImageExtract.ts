import crypto from 'node:crypto';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';

export interface ExtractedSheetImage {
  hash: string;
  row: number; // 0-based worksheet row index
  col: number; // 0-based worksheet column index
  mimeType: string;
  buffer: Buffer;
}

export interface ExtractedWorkbookData {
  rows: string[][];
  images: ExtractedSheetImage[];
  /** Maps 0-based worksheet row index -> image content hash */
  rowImageHashes: Record<number, string>;
  /** Name of the matched 「可預約時間」 / 「可預約時間表」 worksheet, if present */
  unavailableSheetName?: string;
  /** Raw 2D cell strings extracted from 「可預約時間」 (Excel Date serials decoded to YYYY/MM/DD) */
  unavailableRawRows?: string[][];
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per embedded image
const MAX_IMAGES_PER_SHEET = 150;

/**
 * Inspects binary magic bytes to determine a safe raster image MIME type.
 * Explicitly excludes SVG/HTML/XML to prevent active content injection.
 */
export function detectSafeImageMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }

  // RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Resolves a relative OOXML target (e.g. "../media/image1.png") against a base folder
 * inside the ZIP (e.g. "xl/drawings/") while confining the path strictly under "xl/".
 */
function resolveXlZipPath(baseDir: string, target: string): string | null {
  const cleanTarget = target.trim().replace(/\\/g, '/');
  if (!cleanTarget || /^https?:\/\//i.test(cleanTarget)) return null;

  const combined = cleanTarget.startsWith('/')
    ? cleanTarget.slice(1)
    : `${baseDir.replace(/\/$/, '')}/${cleanTarget}`;

  const parts: string[] = [];
  for (const segment of combined.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }

  const normalized = parts.join('/');
  if (!normalized.startsWith('xl/')) return null;
  return normalized;
}

/**
 * Parses OOXML `<Relationship ... />` elements regardless of attribute ordering.
 */
function parseRelationshipsXml(xml: string): Array<{ id: string; type: string; target: string }> {
  const rels: Array<{ id: string; type: string; target: string }> = [];
  const tagRegex = /<Relationship\b([^>]+?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const idMatch = /\bId="([^"]+)"/i.exec(attrs);
    const typeMatch = /\bType="([^"]+)"/i.exec(attrs);
    const targetMatch = /\bTarget="([^"]+)"/i.exec(attrs);
    if (idMatch && targetMatch) {
      rels.push({
        id: idMatch[1],
        type: typeMatch?.[1] ?? '',
        target: targetMatch[1],
      });
    }
  }
  return rels;
}

/**
 * Parses `<xdr:oneCellAnchor>` and `<xdr:twoCellAnchor>` blocks from a drawing XML file.
 */
function parseDrawingAnchorsXml(
  xml: string
): Array<{ row: number; col: number; embedId: string }> {
  const anchors: Array<{ row: number; col: number; embedId: string }> = [];
  const anchorRegex =
    /<(?:xdr:)?(?:oneCellAnchor|twoCellAnchor)\b[^>]*>([\s\S]*?)<\/(?:xdr:)?(?:oneCellAnchor|twoCellAnchor)>/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(xml)) !== null) {
    const block = match[1];
    const fromMatch = /<(?:xdr:)?from\b[^>]*>([\s\S]*?)<\/(?:xdr:)?from>/i.exec(block);
    if (!fromMatch) continue;

    const fromBlock = fromMatch[1];
    const rowMatch = /<(?:xdr:)?row>(\d+)<\/(?:xdr:)?row>/i.exec(fromBlock);
    const colMatch = /<(?:xdr:)?col>(\d+)<\/(?:xdr:)?col>/i.exec(fromBlock);
    const embedMatch = /\br:embed="([^"]+)"/i.exec(block);

    if (rowMatch && colMatch && embedMatch) {
      anchors.push({
        row: Number.parseInt(rowMatch[1], 10),
        col: Number.parseInt(colMatch[1], 10),
        embedId: embedMatch[1],
      });
    }
  }

  return anchors;
}

function formatExcelSerialAsSlashDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 61) return null;
  // Excel 1900 date system (post-1900-02-28 leap bug): day 0 is 1899-12-30 UTC
  const utcMs = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000;
  const d = new Date(utcMs);
  const year = d.getUTCFullYear();
  if (year < 2000 || year > 2100) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
}

function findUnavailableSheetName(sheetNames: string[]): string | undefined {
  const exactTargets = ['可預約時間表', '可預約時間', '不可預約時間', '不可預約時間表'];
  for (const target of exactTargets) {
    const found = sheetNames.find((name) => name.trim() === target);
    if (found) return found;
  }
  return sheetNames.find(
    (name) => name.includes('可預約時間') || name.includes('不可預約')
  );
}

function extractWorkbookSheets(buffer: Buffer): {
  rows: string[][];
  unavailableSheetName?: string;
  unavailableRawRows?: string[][];
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellFormula: true });
  const firstSheetName = workbook.SheetNames[0];
  const rows: string[][] = [];

  if (firstSheetName) {
    const sheet = workbook.Sheets[firstSheetName];
    if (sheet && sheet['!ref']) {
      const range = XLSX.utils.decode_range(sheet['!ref']);
      for (let r = 0; r <= range.e.r; r += 1) {
        const rowArr: string[] = [];
        for (let c = 0; c <= range.e.c; c += 1) {
          const addr = XLSX.utils.encode_cell({ r, c });
          const cell = sheet[addr] as XLSX.CellObject | undefined;
          if (!cell) {
            rowArr.push('');
          } else if (typeof cell.f === 'string' && /^IMAGE\(/i.test(cell.f.trim())) {
            rowArr.push(`=${cell.f.trim()}`);
          } else if (typeof cell.w === 'string') {
            rowArr.push(cell.w.trim());
          } else if (cell.v !== undefined && cell.v !== null) {
            rowArr.push(String(cell.v).trim());
          } else {
            rowArr.push('');
          }
        }
        rows.push(rowArr);
      }
    }
  }

  const unavailableSheetName = findUnavailableSheetName(workbook.SheetNames);
  let unavailableRawRows: string[][] | undefined;

  if (unavailableSheetName) {
    const schedSheet = workbook.Sheets[unavailableSheetName];
    if (schedSheet && schedSheet['!ref']) {
      const range = XLSX.utils.decode_range(schedSheet['!ref']);
      const maxRow = Math.min(range.e.r, 500);
      const maxCol = Math.min(range.e.c, 6);
      unavailableRawRows = [];
      for (let r = 0; r <= maxRow; r += 1) {
        const rowArr: string[] = [];
        for (let c = 0; c <= maxCol; c += 1) {
          const addr = XLSX.utils.encode_cell({ r, c });
          const cell = schedSheet[addr] as XLSX.CellObject | undefined;
          if (!cell) {
            rowArr.push('');
          } else if (
            cell.t === 'n' &&
            typeof cell.v === 'number' &&
            cell.v >= 36526 &&
            cell.v <= 73050
          ) {
            // Decode Google Sheets / Excel date serial (e.g. 46381 -> 2026/12/25)
            // even when cell display format hides the year as "12/25".
            rowArr.push(formatExcelSerialAsSlashDate(cell.v) ?? String(cell.w ?? cell.v).trim());
          } else if (cell.t === 'd' && cell.v instanceof Date) {
            const pad = (n: number) => String(n).padStart(2, '0');
            rowArr.push(
              `${cell.v.getFullYear()}/${pad(cell.v.getMonth() + 1)}/${pad(cell.v.getDate())}`
            );
          } else if (typeof cell.w === 'string') {
            rowArr.push(cell.w.trim());
          } else if (cell.v !== undefined && cell.v !== null) {
            rowArr.push(String(cell.v).trim());
          } else {
            rowArr.push('');
          }
        }
        if (rowArr.some((v) => v !== '')) {
          unavailableRawRows.push(rowArr);
        }
      }
    }
  }

  return { rows, unavailableSheetName, unavailableRawRows };
}

/**
 * Extracts both cell text AND embedded in-cell / anchored raster images
 * from a Google Sheets `.xlsx` export buffer, plus any 「可預約時間」 schedule tab.
 */
export async function extractWorkbookRowsAndImages(
  buffer: Buffer
): Promise<ExtractedWorkbookData> {
  const { rows, unavailableSheetName, unavailableRawRows } = extractWorkbookSheets(buffer);
  const zip = await JSZip.loadAsync(buffer);

  // Locate drawing XML referenced by sheet1.xml.rels (fallback to xl/drawings/drawing1.xml)
  const drawingPaths = new Set<string>();
  const sheetRelsEntry = zip.file('xl/worksheets/_rels/sheet1.xml.rels');
  if (sheetRelsEntry) {
    const sheetRelsXml = await sheetRelsEntry.async('string');
    for (const rel of parseRelationshipsXml(sheetRelsXml)) {
      if (rel.type.toLowerCase().includes('/drawing') || rel.target.includes('drawings/')) {
        const resolved = resolveXlZipPath('xl/worksheets', rel.target);
        if (resolved) drawingPaths.add(resolved);
      }
    }
  }
  if (drawingPaths.size === 0 && zip.file('xl/drawings/drawing1.xml')) {
    drawingPaths.add('xl/drawings/drawing1.xml');
  }

  const images: ExtractedSheetImage[] = [];
  const rowImageHashes: Record<number, string> = {};

  for (const drawingPath of drawingPaths) {
    const drawingFile = zip.file(drawingPath);
    if (!drawingFile) continue;

    const lastSlash = drawingPath.lastIndexOf('/');
    const drawingDir = lastSlash >= 0 ? drawingPath.slice(0, lastSlash) : 'xl/drawings';
    const drawingName = lastSlash >= 0 ? drawingPath.slice(lastSlash + 1) : drawingPath;
    const drawingRelsPath = `${drawingDir}/_rels/${drawingName}.rels`;
    const drawingRelsFile = zip.file(drawingRelsPath);
    if (!drawingRelsFile) continue;

    const [drawingXml, drawingRelsXml] = await Promise.all([
      drawingFile.async('string'),
      drawingRelsFile.async('string'),
    ]);

    const targetByRelId = new Map<string, string>();
    for (const rel of parseRelationshipsXml(drawingRelsXml)) {
      const resolvedMedia = resolveXlZipPath(drawingDir, rel.target);
      if (resolvedMedia) {
        targetByRelId.set(rel.id, resolvedMedia);
      }
    }

    const anchors = parseDrawingAnchorsXml(drawingXml);
    for (const anchor of anchors) {
      if (images.length >= MAX_IMAGES_PER_SHEET) break;
      const mediaPath = targetByRelId.get(anchor.embedId);
      if (!mediaPath) continue;

      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;

      const mediaBuffer = await mediaFile.async('nodebuffer');
      if (mediaBuffer.length === 0 || mediaBuffer.length > MAX_IMAGE_BYTES) continue;

      const mimeType = detectSafeImageMime(mediaBuffer);
      if (!mimeType) continue;

      const hash = crypto
        .createHash('sha256')
        .update(mediaBuffer)
        .digest('hex')
        .slice(0, 24);

      images.push({
        hash,
        row: anchor.row,
        col: anchor.col,
        mimeType,
        buffer: mediaBuffer,
      });

      // Map 0-based worksheet row -> image hash (keep first or rightmost image column)
      if (!(anchor.row in rowImageHashes)) {
        rowImageHashes[anchor.row] = hash;
      }
    }
  }

  return { rows, images, rowImageHashes, unavailableSheetName, unavailableRawRows };
}

export interface AppsScriptUrlInspection {
  ok: boolean;
  normalizedUrl: string | null;
  error?: string;
}

/**
 * Validates and normalizes a user-supplied Google Apps Script Web App URL or bare Deployment ID,
 * returning specific Chinese guidance when a `/dev` test URL or Apps Script editor URL is pasted.
 */
export function inspectAppsScriptUrl(rawInput: string): AppsScriptUrlInspection {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, normalizedUrl: null, error: '請先輸入 Google Apps Script 網址或部署 ID。' };
  }

  // Bare Apps Script Deployment ID (typically starts with AKfycb)
  if (/^[A-Za-z0-9_-]{20,160}$/.test(trimmed)) {
    return {
      ok: true,
      normalizedUrl: `https://script.google.com/macros/s/${trimmed}/exec`,
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        normalizedUrl: null,
        error: 'Google Apps Script 網址必須使用 https:// 開頭。',
      };
    }
    const host = parsed.hostname.toLowerCase();

    if (host === 'script.google.com') {
      // Detect Apps Script editor URL instead of Web App deployment URL
      if (/^\/(?:home\/projects|d|u\/\d+\/home\/projects|a\/[^/]+\/d)\//i.test(parsed.pathname)) {
        return {
          ok: false,
          normalizedUrl: null,
          error:
            '你貼上的是 Apps Script「編輯器網址」，不是網頁應用程式網址。請在 Apps Script 右上角點選「部署 → 新增部署作業 → 網頁應用程式」，複製結尾為 /exec 的網址。',
        };
      }

      // Standard consumer URL: /macros/s/<id>/exec or /macros/u/0/s/<id>/exec
      const standardMatch =
        /^\/macros(?:\/u\/\d+)?\/s\/([A-Za-z0-9_-]{20,160})\/(exec|dev)\/?$/i.exec(
          parsed.pathname
        );
      if (standardMatch) {
        if (standardMatch[2].toLowerCase() === 'dev') {
          return {
            ok: false,
            normalizedUrl: null,
            error:
              '你貼上的是「測試部署網址（結尾為 /dev）」，外部網站無法呼叫 /dev。請在 Apps Script 點選「部署 → 新增部署作業 → 網頁應用程式」，複製結尾為 /exec 的正式網址。',
          };
        }
        return {
          ok: true,
          normalizedUrl: `https://script.google.com/macros/s/${standardMatch[1]}/exec`,
        };
      }

      // Google Workspace / school domain URL: /a/macros/<domain>/s/<id>/exec
      const workspaceMatch =
        /^\/a\/macros\/([a-zA-Z0-9.-]+)\/s\/([A-Za-z0-9_-]{20,160})\/(exec|dev)\/?$/i.exec(
          parsed.pathname
        );
      if (workspaceMatch) {
        if (workspaceMatch[3].toLowerCase() === 'dev') {
          return {
            ok: false,
            normalizedUrl: null,
            error:
              '你貼上的是「測試部署網址（結尾為 /dev）」，請改用「部署 → 新增部署作業」產生的 /exec 正式網址。',
          };
        }
        return {
          ok: true,
          normalizedUrl: `https://script.google.com/a/macros/${workspaceMatch[1]}/s/${workspaceMatch[2]}/exec`,
        };
      }

      return {
        ok: false,
        normalizedUrl: null,
        error:
          'Google Apps Script 網址格式不完整，請確認結尾為 /exec（或直接貼上 AKfycb... 部署 ID）。',
      };
    }

    if (host === 'script.googleusercontent.com') {
      return { ok: true, normalizedUrl: parsed.toString() };
    }

    return {
      ok: false,
      normalizedUrl: null,
      error: '僅允許連線至 Google Apps Script（script.google.com）網址。',
    };
  } catch {
    return {
      ok: false,
      normalizedUrl: null,
      error:
        'Google Apps Script 網址或部署 ID 格式無效（可貼上完整 /exec 網址或 AKfycb... 部署 ID）。',
    };
  }
}

/**
 * Normalizes a user-supplied Google Apps Script Web App URL or bare Deployment ID
 * into its canonical HTTPS `/exec` endpoint, or returns null if invalid.
 */
export function normalizeAppsScriptUrl(rawInput: string): string | null {
  return inspectAppsScriptUrl(rawInput).normalizedUrl;
}

export interface AppsScriptHtmlDiagnostic {
  httpStatus: number;
  code: string;
  error: string;
  snippet: string;
}

function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

/**
 * Strips `<head>`, `<script>`, and `<style>` blocks from a Google Apps Script HTML error page
 * and diagnoses the specific root cause across English, Traditional/Simplified Chinese, and Japanese.
 */
export function extractAppsScriptHtmlDiagnostics(html: string): AppsScriptHtmlDiagnostic {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const titleText = titleMatch ? decodeBasicHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const bodyOnly = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html;
  const cleaned = decodeBasicHtmlEntities(
    bodyOnly
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();

  const combined = [titleText, cleaned].filter(Boolean).join(' — ');
  const snippet = (cleaned || titleText).slice(0, 180);

  if (
    /Script function not found:\s*doPost|找不到(?:以下)?指令碼函式[：:]\s*doPost|找不到(?:以下)?脚本函数[：:]\s*doPost|スクリプト関数が見つかりません[：:]\s*doPost/i.test(
      combined
    )
  ) {
    return {
      httpStatus: 502,
      code: 'MISSING_DOPOST',
      error:
        'Apps Script 部署版本中找不到 doPost 函式（Google 回報：「找不到以下指令碼函式：doPost」）。請檢查 3 件事：① 貼上程式碼前是否先按 Ctrl+A 全選刪除原本的 function myFunction() {}（不可貼進大括號裡）；② 貼上後有無按 Ctrl+S 儲存；③「管理部署作業 → 編輯」時版本是否已切換成「新版本」（或複製新的 /exec 網址貼回此處）。',
      snippet,
    };
  }

  if (
    /Script function not found:\s*doGet|找不到(?:以下)?指令碼函式[：:]\s*doGet|找不到(?:以下)?脚本函数[：:]\s*doGet|スクリプト関数が見つかりません[：:]\s*doGet/i.test(
      combined
    )
  ) {
    return {
      httpStatus: 502,
      code: 'MISSING_DOGET',
      error:
        'Apps Script 部署版本中找不到 doGet / doPost 函式：請先在 Apps Script 編輯器按 Ctrl+A 清空原本程式碼，貼上最新範本並按 Ctrl+S 儲存，再於「管理部署作業 → 編輯」選擇「新版本」重新部署。',
      snippet,
    };
  }

  if (
    /ServiceLogin|accounts\.google\.com|Sign in to continue|登入 Google|Google アカウント/i.test(
      html
    )
  ) {
    return {
      httpStatus: 403,
      code: 'APPS_SCRIPT_AUTH_REQUIRED',
      error:
        'Apps Script 要求登入 Google 帳號：請在「部署 → 管理部署作業 → 編輯」將「執行身分」設為「我」、「誰可以存取」改為「所有人（Anyone）」，儲存部署後再試。',
      snippet,
    };
  }

  if (
    /Authorization is required|需要授權|需要授权|承認が必要|permission to call/i.test(
      combined
    )
  ) {
    return {
      httpStatus: 403,
      code: 'SCRIPT_NEEDS_PERMISSION',
      error:
        'Apps Script 尚未授予存取試算表或寄信權限：請在 Apps Script 編輯器上方選擇「authorizeAllPermissions」並點「執行」，完成 Google 授權審查後再重新部署。',
      snippet,
    };
  }

  if (
    /unable to open the file|無法開啟這個檔案|无法打开此文件|ファイルを開くことができません|Page Not Found|找不到網頁|404/i.test(
      combined
    )
  ) {
    return {
      httpStatus: 502,
      code: 'SCRIPT_FILE_UNAVAILABLE',
      error:
        'Google Apps Script 回報「無法開啟檔案」：通常是使用了舊部署 ID、/dev 測試網址，或學校 Workspace 帳號限制外部存取。請改用個人 Gmail 建立「新增部署作業 → 誰可以存取：所有人」並貼上新的 /exec 網址。',
      snippet,
    };
  }

  const runtimeErrMatch =
    /((?:Exception|TypeError|ReferenceError|SyntaxError|RangeError|Error)\s*[:：][^\n]{1,160})/i.exec(
      cleaned
    );
  if (runtimeErrMatch) {
    return {
      httpStatus: 502,
      code: 'SCRIPT_RUNTIME_ERROR',
      error: `Apps Script 執行錯誤：${runtimeErrMatch[1].trim()}（請確認已貼上最新範本程式碼並以「新版本」重新部署）。`,
      snippet,
    };
  }

  return {
    httpStatus: 502,
    code: 'SCRIPT_HTML_RESPONSE',
    error: snippet
      ? `Apps Script 回傳了錯誤頁面而非 JSON（Google 回應內容：「${snippet}」）。請確認程式碼已儲存並以「新版本」重新部署。`
      : 'Apps Script 回傳了空白或非 JSON 頁面，請確認程式碼已儲存並以「新版本」重新部署。',
    snippet,
  };
}
