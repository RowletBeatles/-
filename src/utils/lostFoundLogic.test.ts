import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { CATEGORY_DEFINITIONS, decodeItemCode } from '../data/categories';
import {
  BRADY_SENSITIVE_REPLY,
  DEFAULT_DELIST_POLICY,
  applyCompleteReservation,
  applyDeleteReservationRecord,
  applyWithdrawReservation,
  buildColumnsBDWritebackPayload,
  buildEnrichedSheetRows,
  buildGoogleCalendarLink,
  buildRenameItemPayload,
  buildReservationWritebackPayload,
  deriveDefaultItemName,
  deriveStudentCampusEmail,
  exportItemsToExcelCsv,
  exportItemsToTsv,
  filterLostItems,
  formatAppsScriptEndpoint,
  getDateUnavailabilityReason,
  getFirstAvailableReservationDate,
  getItemEffectiveDelistStatus,
  getMaxReservationDate,
  getMinReservationDate,
  getRowsPendingBDWriteback,
  isGenericPlaceholderItemName,
  isPublicWritebackImageUrl,
  isValidStudentId,
  isWeekendDate,
  matchSensitiveTopic,
  mergeLostItems,
  migrateLegacySheetsConfig,
  normalizeSafeImageUrl,
  normalizeStudentId,
  parseAppsScriptItemsJson,
  parseGoogleSheetCsv,
  parseTabularRows,
  parseUnavailableDateExpression,
  parseUnavailableSheetRows,
  resolveItemDisplayName,
  sanitizeLostItemName,
  validateReservationInput,
} from './lostFoundLogic';
import {
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_TEACHER_EMAIL,
  LEGACY_APPS_SCRIPT_ID,
  LEGACY_GOOGLE_SHEET_ID,
  LEGACY_TEACHER_EMAIL,
} from '../data/seedItems';
import {
  computeAdminStatistics,
  exportAnonymizedStatsCsv,
  suggestNextItemCode,
} from './analyticsLogic';
import {
  buildEnrichedExcelWorkbook,
  parseExcelFileBuffer,
} from './excelSync';
import {
  detectSafeImageMime,
  extractAppsScriptHtmlDiagnostics,
  extractWorkbookRowsAndImages,
  inspectAppsScriptUrl,
  normalizeAppsScriptUrl,
} from './xlsxImageExtract';
import type { DelistPolicyConfig, LostItem, ReservationEntry, SearchLogEntry } from '../types';

test('decodeItemCode maps #X-Y-Z (including fullwidth Excel IME chars) to exact Chinese categories', () => {
  const c1 = decodeItemCode('#1-1-1');
  assert.ok(c1);
  assert.equal(c1.normalizedId, '#1-1-1');
  assert.equal(c1.mainCategory, '貴重物品');
  assert.equal(c1.subCategory, '（一）學生證');
  assert.equal(c1.itemSeq, 1);

  const c2 = decodeItemCode('＃２－１－１');
  assert.ok(c2);
  assert.equal(c2.normalizedId, '#2-1-1');
  assert.equal(c2.mainCategory, '日常用品');
  assert.equal(c2.subCategory, '（一）水壺');
});

test('parseGoogleSheetCsv parses user 編號,圖片 attachment format and maps supplied knownImages', () => {
  const csv = `編號,圖片
#1-1-1,
#1-1-2,
#1-2-1,
#2-1-1,`;
  const result = parseGoogleSheetCsv(csv, {
    '#1-1-1': 'https://example.com/1-1-1.png',
    '#2-1-1': 'https://example.com/2-1-1.png',
  });
  assert.equal(result.mode, 'items');
  assert.equal(result.items.length, 4);
  assert.equal(result.items[0].id, '#1-1-1');
  assert.equal(result.items[0].mainCategory, '貴重物品');
  assert.equal(result.items[0].imageUrl, 'https://example.com/1-1-1.png');
  assert.equal(result.items[2].subCategory, '（二）其他重要證件');
  assert.equal(result.items[3].mainCategory, '日常用品');
  assert.equal(result.items[3].imageUrl, 'https://example.com/2-1-1.png');
});

test('parseGoogleSheetCsv handles live Google Sheet headers (編號,總分類,細項分類,個體,圖片) including #3-1-3', () => {
  const csv = `編號,總分類,細項分類,個體,圖片
#1-1-1,,,,
#1-1-2,,,,
#1-2-1,,,,
#2-1-1,,,,
#3-1-3,,,,`;
  const result = parseGoogleSheetCsv(csv);
  assert.equal(result.mode, 'items');
  assert.equal(result.items.length, 5);
  assert.equal(result.items[4].id, '#3-1-3');
  assert.equal(result.items[4].mainCategory, '電子用品');
  assert.equal(result.items[4].subCategory, '（一）電子手錶');
  assert.equal(result.items[4].itemSeq, 3);
  assert.equal(result.items[4].extraColumns, undefined);
});

test('parseGoogleSheetCsv extracts URL from =IMAGE() formula and rejects unsafe schemes', () => {
  const csv = `編號,圖片
#3-6-1,"=IMAGE(""https://example.com/ear.png"")"
#3-7-1,javascript:alert(1)`;
  const result = parseGoogleSheetCsv(csv, {});
  assert.equal(result.items[0].imageUrl, 'https://example.com/ear.png');
  assert.equal(result.items[1].imageUrl, undefined);
  assert.equal(result.warnings.length, 1);
});

test('mergeLostItems adds new Excel items directly while preserving existing items and images', () => {
  const existing: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      imageUrl: '/assets/aistudio/1-1-1_9991aee5.png',
    },
    {
      id: '#2-1-1',
      name: '失物 4',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
    },
  ];
  const incoming: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      extraColumns: { 拾獲地點: '圖書館' },
    },
    {
      id: '#3-2-1',
      name: '黑色手機',
      mainCategoryCode: 3,
      subCategoryCode: 2,
      itemSeq: 1,
      mainCategory: '電子用品',
      subCategory: '（二）手機',
      extraColumns: { 拾獲地點: '操場' },
    },
  ];

  const merged = mergeLostItems(existing, incoming, 'merge');
  assert.equal(merged.items.length, 3);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.keptCount, 1);
  // Existing image must survive blank incoming image
  assert.equal(merged.items[0].imageUrl, '/assets/aistudio/1-1-1_9991aee5.png');
  assert.equal(merged.items[0].extraColumns?.['拾獲地點'], '圖書館');
  assert.equal(merged.items[2].id, '#3-2-1');
  assert.equal(merged.items[2].subCategory, '（二）手機');
});

test('Excel (.xlsx) round-trip preserves custom uploaded columns and adds website-organized fields', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['編號', '圖片', '拾獲地點', '備註'],
    ['#1-1-1', 'https://example.com/id-card.png', '圖書館二樓', ''],
    ['#3-6-1', 'https://example.com/airpods.png', '體育館', '白色外殼'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, '失物登記表');
  const rawBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseExcelFileBuffer(rawBuffer, 'test-upload.xlsx');
  assert.equal(parsed.mode, 'items');
  assert.equal(parsed.sheetName, '失物登記表');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].imageUrl, 'https://example.com/id-card.png');
  assert.equal(parsed.items[0].extraColumns?.['拾獲地點'], '圖書館二樓');
  assert.equal(parsed.items[1].mainCategory, '電子用品');
  assert.equal(parsed.items[1].subCategory, '（六）耳機');

  const enrichedWb = buildEnrichedExcelWorkbook(
    parsed.items,
    [
      {
        id: 'LOG-1',
        timestamp: '2026-12-21T06:00:00.000Z',
        source: 'filter',
        mainCategory: '電子用品',
        subCategory: 'all',
        keyword: '#3-6-1',
        resultCount: 1,
      },
    ],
    {
      baseOrigin: 'https://app.example.com',
      includeImageFormula: true,
      originalHeaders: parsed.originalHeaders,
      sheetName: parsed.sheetName,
    }
  );

  assert.deepEqual(enrichedWb.SheetNames, ['失物登記表', '分類代碼表', '搜尋紀錄痕跡']);
  const outRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    enrichedWb.Sheets['失物登記表']
  );
  assert.equal(outRows.length, 2);
  assert.equal(outRows[0]['拾獲地點'], '圖書館二樓');
  assert.equal(outRows[0]['總分類'], '貴重物品');
  assert.equal(outRows[0]['細分類'], '（一）學生證');
  assert.equal(outRows[0]['圖片'], 'https://example.com/id-card.png');
  assert.equal(outRows[1]['拾獲地點'], '體育館');
  assert.equal(outRows[1]['總分類'], '電子用品');
  assert.equal(outRows[1]['細分類'], '（六）耳機');
  assert.equal(outRows[1]['備註'], '白色外殼');
});

test('filterLostItems matches with or without leading # and extra Excel columns', () => {
  const items: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      extraColumns: { 拾獲地點: '圖書館' },
    },
    {
      id: '#2-1-1',
      name: '失物 4',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
    },
  ];
  assert.equal(
    filterLostItems(items, { mainCategory: 'all', subCategory: 'all', keyword: '1-1-1' }).length,
    1
  );
  assert.equal(
    filterLostItems(items, { mainCategory: 'all', subCategory: 'all', keyword: '圖書館' }).length,
    1
  );
  assert.equal(
    filterLostItems(items, { mainCategory: '日常用品', subCategory: '（一）水壺', keyword: '' }).length,
    1
  );
});

test('exportItemsToExcelCsv writes enriched headers, image URLs, and optional IMAGE formula', () => {
  const items: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      imageUrl: '/assets/aistudio/1-1-1_9991aee5.png',
      extraColumns: { 拾獲地點: '操場' },
    },
  ];
  const enriched = buildEnrichedSheetRows(items, 'https://app.example.com', true);
  assert.ok(enriched.headers.includes('拾獲地點'));
  assert.ok(enriched.headers.includes('總分類'));
  assert.ok(enriched.headers.includes('序號'));
  assert.ok(enriched.headers.includes('圖片預覽公式'));

  const csv = exportItemsToExcelCsv(items, 'https://app.example.com', true);
  assert.ok(csv.startsWith('\uFEFF編號,圖片,拾獲地點,總分類,細分類'));
  assert.ok(csv.includes('https://app.example.com/assets/aistudio/1-1-1_9991aee5.png'));
  assert.ok(csv.includes('=IMAGE(""https://app.example.com/assets/aistudio/1-1-1_9991aee5.png"")'));

  const tsv = exportItemsToTsv(items, 'https://app.example.com');
  assert.ok(tsv.includes('#1-1-1\thttps://app.example.com/assets/aistudio/1-1-1_9991aee5.png\t操場\t貴重物品'));
});

test('matchSensitiveTopic catches natural Chinese sensitive prompts', () => {
  assert.equal(matchSensitiveTopic('可以幫我寫數學作業嗎？'), true);
  assert.equal(matchSensitiveTopic('你覺得今年政治選舉怎麼樣'), true);
  assert.equal(matchSensitiveTopic('我有丟一個 #2-1-1 水壺'), false);
  assert.equal(BRADY_SENSITIVE_REPLY, '處長覺得這太無聊了，懶得回答。');
});

test('normalizeSafeImageUrl supports extended =IMAGE() args, Google Drive links, and blocks unsafe schemes', () => {
  assert.equal(
    normalizeSafeImageUrl('=IMAGE("https://example.com/watch.png", 1)'),
    'https://example.com/watch.png'
  );
  assert.equal(
    normalizeSafeImageUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=sharing'),
    'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQr&sz=w1000'
  );
  assert.equal(normalizeSafeImageUrl('javascript:alert(1)'), undefined);
  assert.equal(
    normalizeSafeImageUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    undefined
  );
  assert.equal(normalizeSafeImageUrl('/api/sheets/image/abcdef0123456789'), '/api/sheets/image/abcdef0123456789');
});

test('parseTabularRows maps rowImages by exact worksheet row index even with blank rows', () => {
  const rows = [
    ['編號', '總分類', '細項分類', '個體', '圖片'],
    ['#1-1-1', '', '', '', ''],
    ['', '', '', '', ''],
    ['#3-1-3', '', '', '', ''],
  ];
  const parsed = parseTabularRows(rows, { '#1-1-1': '/assets/old.png' }, 0, {
    1: '/api/sheets/image/1111111111111111',
    3: '/api/sheets/image/3333333333333333',
  });
  assert.equal(parsed.mode, 'items');
  assert.equal(parsed.items.length, 2);
  // Extracted live sheet image overrides stale fallback
  assert.equal(parsed.items[0].imageUrl, '/api/sheets/image/1111111111111111');
  // Blank row at index 2 does not shift row 3's embedded image
  assert.equal(parsed.items[1].id, '#3-1-3');
  assert.equal(parsed.items[1].imageUrl, '/api/sheets/image/3333333333333333');
});

test('extractWorkbookRowsAndImages extracts PNG in-cell anchors and rejects non-raster binaries', async () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['編號', '總分類', '細項分類', '個體', '圖片'],
    ['#1-1-1', '', '', '', ''],
    ['#3-1-3', '', '', '', ''],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const baseXlsx = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  const zip = await JSZip.loadAsync(baseXlsx);
  // Minimal 1x1 PNG header bytes (valid PNG signature)
  const pngA = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const pngB = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0e, 0x49, 0x48, 0x44, 0x52,
  ]);
  const svgFake = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  zip.file(
    'xl/worksheets/_rels/sheet1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`
  );
  zip.file(
    'xl/drawings/drawing1.xml',
    `<?xml version="1.0" encoding="UTF-8"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <xdr:oneCellAnchor><xdr:from><xdr:col>4</xdr:col><xdr:row>1</xdr:row></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></xdr:oneCellAnchor>
      <xdr:twoCellAnchor><xdr:from><xdr:col>4</xdr:col><xdr:row>2</xdr:row></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rId2"/></xdr:blipFill></xdr:pic></xdr:twoCellAnchor>
      <xdr:oneCellAnchor><xdr:from><xdr:col>4</xdr:col><xdr:row>3</xdr:row></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rId3"/></xdr:blipFill></xdr:pic></xdr:oneCellAnchor>
    </xdr:wsDr>`
  );
  zip.file(
    'xl/drawings/_rels/drawing1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
      <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image2.png"/>
      <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image3.svg"/>
    </Relationships>`
  );
  zip.file('xl/media/image1.png', pngA);
  zip.file('xl/media/image2.png', pngB);
  zip.file('xl/media/image3.svg', svgFake);

  const syntheticBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const extracted = await extractWorkbookRowsAndImages(syntheticBuf);

  assert.equal(extracted.rows.length, 3);
  assert.equal(extracted.images.length, 2);
  assert.ok(extracted.rowImageHashes[1]);
  assert.ok(extracted.rowImageHashes[2]);
  assert.notEqual(extracted.rowImageHashes[1], extracted.rowImageHashes[2]);
  assert.equal(extracted.rowImageHashes[3], undefined);
  assert.equal(detectSafeImageMime(svgFake), null);
});

test('Apps Script URL normalization and write-back image URL safety checks', () => {
  const id = 'AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw';
  const expected = `https://script.google.com/macros/s/${id}/exec`;
  assert.equal(normalizeAppsScriptUrl(id), expected);
  assert.equal(normalizeAppsScriptUrl(expected), expected);
  assert.equal(formatAppsScriptEndpoint(id), expected);
  assert.equal(normalizeAppsScriptUrl('https://evil.example.com/macros/s/abc/exec'), null);
  assert.equal(normalizeAppsScriptUrl('http://127.0.0.1:3000/test'), null);

  assert.equal(isPublicWritebackImageUrl('https://cdn.example.com/item.png'), true);
  assert.equal(isPublicWritebackImageUrl('https://app.example.com/api/sheets/image/abcdef1234567890'), false);
  assert.equal(isPublicWritebackImageUrl('http://localhost:3000/assets/1.png'), false);
  assert.equal(isPublicWritebackImageUrl('/api/sheets/image/abcdef1234567890'), false);
});

test('parseTabularRows detects blank or mismatched B–D columns and builds B–D-only write-back payload', () => {
  const rows = [
    ['編號', '總分類', '細項分類', '個體', '圖片'],
    ['#1-1-1', '貴重物品', '（一）學生證', '1', ''], // Already matches B–D
    ['#1-1-2', '', '', '', ''], // Blank B–D -> needs write-back
    ['#3-1-3', '日常用品', '錯誤分類', '9', ''], // Wrong B–D -> needs write-back with analyzed values
  ];
  const parsed = parseTabularRows(rows, {}, 0);
  assert.equal(parsed.analyzedWritebackRows.length, 3);
  assert.equal(parsed.analyzedWritebackRows[0].needsWriteback, false);
  assert.equal(parsed.analyzedWritebackRows[1].needsWriteback, true);
  assert.equal(parsed.analyzedWritebackRows[1].sheetRow, 3);
  assert.equal(parsed.analyzedWritebackRows[2].needsWriteback, true);
  assert.equal(parsed.analyzedWritebackRows[2].sheetRow, 4);
  assert.equal(parsed.analyzedWritebackRows[2].mainCategory, '電子用品');
  assert.equal(parsed.analyzedWritebackRows[2].subCategory, '（一）電子手錶');
  assert.equal(parsed.analyzedWritebackRows[2].itemSeq, 3);

  const pending = getRowsPendingBDWriteback(parsed.analyzedWritebackRows);
  assert.equal(pending.length, 2);

  const payload = buildColumnsBDWritebackPayload(pending);
  assert.equal(payload.type, 'sync_images');
  assert.equal(payload.targetColumns, 'B-D');
  assert.equal(payload.preserveImageColumn, true);
  assert.equal(payload.items.length, 2);
  assert.deepEqual(payload.items[1].columns, ['電子用品', '（一）電子手錶', 3]);
  assert.equal(payload.items[1].imageUrl, '');
});

test('inspectAppsScriptUrl rejects /dev and editor URLs clearly and accepts Workspace /a/macros/ URLs', () => {
  const devCheck = inspectAppsScriptUrl(
    'https://script.google.com/macros/s/AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw/dev'
  );
  assert.equal(devCheck.ok, false);
  assert.match(devCheck.error || '', /\/dev/);

  const editorCheck = inspectAppsScriptUrl(
    'https://script.google.com/home/projects/1234567890abcdef/edit'
  );
  assert.equal(editorCheck.ok, false);
  assert.match(editorCheck.error || '', /編輯器網址/);

  const wsCheck = inspectAppsScriptUrl(
    'https://script.google.com/a/macros/school.edu.tw/s/AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw/exec'
  );
  assert.equal(wsCheck.ok, true);
  assert.equal(
    wsCheck.normalizedUrl,
    'https://script.google.com/a/macros/school.edu.tw/s/AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw/exec'
  );
});

test('extractAppsScriptHtmlDiagnostics detects multilingual doPost, auth, file unavailable, and runtime errors', () => {
  const jaDoPost = extractAppsScriptHtmlDiagnostics(
    '<html lang="ja"><head><script>var a=1;</script></head><body><div>スクリプト関数が見つかりません: doPost</div></body></html>'
  );
  assert.equal(jaDoPost.code, 'MISSING_DOPOST');

  const zhDoPost = extractAppsScriptHtmlDiagnostics(
    '<html><body><p>找不到指令碼函式：doPost</p></body></html>'
  );
  assert.equal(zhDoPost.code, 'MISSING_DOPOST');

  const authReq = extractAppsScriptHtmlDiagnostics(
    '<html><body><div>Authorization is required to perform that action.</div></body></html>'
  );
  assert.equal(authReq.code, 'SCRIPT_NEEDS_PERMISSION');
  assert.equal(authReq.httpStatus, 403);

  const unableOpen = extractAppsScriptHtmlDiagnostics(
    '<html><head><title>Google 雲端硬碟</title></head><body><p>抱歉，目前無法開啟這個檔案。</p></body></html>'
  );
  assert.equal(unableOpen.code, 'SCRIPT_FILE_UNAVAILABLE');

  const zhExactDoPost = extractAppsScriptHtmlDiagnostics(
    '<html><body><p>找不到以下指令碼函式：doPost</p></body></html>'
  );
  assert.equal(zhExactDoPost.code, 'MISSING_DOPOST');

  const runtimeErr = extractAppsScriptHtmlDiagnostics(
    '<html><body><script>ignore()</script><div>TypeError: Cannot read properties of undefined (reading "contents")</div></body></html>'
  );
  assert.equal(runtimeErr.code, 'SCRIPT_RUNTIME_ERROR');
  assert.match(runtimeErr.error, /TypeError:/);
});

test('validateReservationInput enforces at-least-1-day-ahead Taipei date, slots, and builds Sheet2 payload', () => {
  // 2026-12-22 10:00 Asia/Taipei => 2026-12-22T02:00:00Z
  const now = new Date('2026-12-22T02:00:00Z');
  assert.equal(getMinReservationDate(now), '2026-12-23');

  // Same-day booking must be rejected
  const sameDay = validateReservationInput(
    {
      itemId: '#1-1-1',
      itemName: '失物 1',
      studentName: '邱楚洵',
      studentId: 'LS10011',
      pickupDate: '2026-12-22',
      pickupSlot: '上午大下課',
    },
    now
  );
  assert.equal(sameDay.ok, false);
  if (!sameDay.ok) assert.match(sameDay.error, /至少前一天/);

  // Invalid slot rejected
  const badSlot = validateReservationInput(
    {
      itemId: '#1-1-1',
      studentName: '邱楚洵',
      studentId: 'LS10011',
      pickupDate: '2026-12-23',
      pickupSlot: '中午',
    },
    now
  );
  assert.equal(badSlot.ok, false);

  // Non-ls/lj student ID must be rejected
  const badStudentId = validateReservationInput(
    {
      itemId: '#1-1-1',
      studentName: '邱楚洵',
      studentId: '10B11',
      pickupDate: '2026-12-23',
      pickupSlot: '上午大下課',
    },
    now
  );
  assert.equal(badStudentId.ok, false);
  if (!badStudentId.ok) assert.match(badStudentId.error, /ls 或 lj 加上 5 位數字/);

  // Valid next-day booking with CRLF stripped, derived campus email, and default transferred email
  const valid = validateReservationInput(
    {
      itemId: '#2-1-1',
      itemName: '失物 4',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      studentName: '邱楚洵\r\nBcc:evil@example.com',
      studentId: 'LS10011',
      pickupDate: '2026-12-23',
      pickupSlot: '下午大下課',
    },
    now
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.studentId, 'LS10011');
    assert.equal(valid.data.studentEmail, 'ls10011@stu.kcislk.ntpc.edu.tw');
    assert.equal(valid.data.teacherEmail, 'chuxunqiu@gmail.com');
    assert.equal(valid.data.pickupTimeLabel, '2026-12-23 下午大下課');
    assert.ok(!/[\r\n]/.test(valid.data.studentName));

    const payload = buildReservationWritebackPayload(valid.data);
    assert.equal(payload.type, 'reservation');
    assert.equal(payload.sheetName, '預約紀錄');
    assert.equal(payload.fallbackSheetName, '工作表2');
    assert.equal(payload.studentEmail, 'ls10011@stu.kcislk.ntpc.edu.tw');
    assert.equal(payload.pickupSlot, '下午大下課');
    assert.equal(payload.pickupSlotStart, '14:50');
    assert.equal(payload.pickupSlotEnd, '15:05');
    assert.equal(payload.notifyHour, 8);
    assert.equal(payload.createCalendarEvent, true);
  }
});

test('3 custom delisting modes (manual, scheduled, on-reservation) hide from default list yet remain searchable', () => {
  const now = new Date('2026-12-22T06:00:00Z'); // 14:00 Taipei
  const baseItems: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      listedAt: '2026-12-20T00:00:00Z',
      delist: { manualDelisted: true, delistReason: '管理員一鍵下架' },
    },
    {
      id: '#1-1-2',
      name: '失物 2',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 2,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      listedAt: '2026-11-01T00:00:00Z', // > 30 days old
    },
    {
      id: '#2-1-1',
      name: '失物 4',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      listedAt: '2026-12-21T00:00:00Z',
    },
    {
      id: '#3-1-3',
      name: '失物 5',
      mainCategoryCode: 3,
      subCategoryCode: 1,
      itemSeq: 3,
      mainCategory: '電子用品',
      subCategory: '（一）電子手錶',
      listedAt: '2026-12-21T00:00:00Z',
    },
  ];

  const reservations: ReservationEntry[] = [
    {
      id: 'RES-1',
      itemId: '#2-1-1',
      itemName: '失物 4',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      studentName: '測試同學',
      studentId: '10B11',
      pickupDate: '2026-12-23',
      pickupSlot: '上午大下課',
      pickupTimeLabel: '2026-12-23 上午大下課',
      teacherEmail: 'chuxunqiu@gmail.com',
      createdAt: '2026-12-22T05:00:00Z',
      syncStatus: 'synced',
    },
  ];

  const policy: DelistPolicyConfig = {
    scheduledEnabled: true,
    scheduledDays: 30,
    reservationDelistEnabled: true,
    reservationDelistTiming: 'immediate',
  };

  assert.equal(
    getItemEffectiveDelistStatus(baseItems[0], reservations, policy, now).mode,
    'manual'
  );
  assert.equal(
    getItemEffectiveDelistStatus(baseItems[1], reservations, policy, now).mode,
    'scheduled'
  );
  assert.equal(
    getItemEffectiveDelistStatus(baseItems[2], reservations, policy, now).mode,
    'on-reservation'
  );
  assert.equal(
    getItemEffectiveDelistStatus(baseItems[3], reservations, policy, now).delisted,
    false
  );

  // 'after-pickup' keeps #2-1-1 active before 2026-12-23 上午大下課, then delists after
  const afterPolicy: DelistPolicyConfig = {
    ...policy,
    reservationDelistTiming: 'after-pickup',
  };
  assert.equal(
    getItemEffectiveDelistStatus(baseItems[2], reservations, afterPolicy, now).delisted,
    false
  );
  assert.equal(
    getItemEffectiveDelistStatus(
      baseItems[2],
      reservations,
      afterPolicy,
      new Date('2026-12-23T04:00:00Z') // 12:00 Taipei (after 上午大下課)
    ).mode,
    'on-reservation'
  );

  // Default browse view hides all 3 delisted items, leaving only #3-1-3
  const defaultList = filterLostItems(
    baseItems,
    { mainCategory: 'all', subCategory: 'all', keyword: '' },
    { reservations, delistPolicy: policy, now }
  );
  assert.deepEqual(
    defaultList.map((i) => i.id),
    ['#3-1-3']
  );

  // Searching by code or category still finds delisted items!
  const searchDelistedByCode = filterLostItems(
    baseItems,
    { mainCategory: 'all', subCategory: 'all', keyword: '1-1-1' },
    { reservations, delistPolicy: policy, now }
  );
  assert.deepEqual(
    searchDelistedByCode.map((i) => i.id),
    ['#1-1-1']
  );

  const searchDelistedByCategory = filterLostItems(
    baseItems,
    { mainCategory: '日常用品', subCategory: 'all', keyword: '' },
    { reservations, delistPolicy: policy, now }
  );
  assert.deepEqual(
    searchDelistedByCategory.map((i) => i.id),
    ['#2-1-1']
  );

  // Sheet sync merge preserves manual delist metadata
  const merged = mergeLostItems(
    [baseItems[0]],
    [{ ...baseItems[0], delist: undefined }],
    'merge'
  );
  assert.equal(merged.items[0].delist?.manualDelisted, true);
  assert.equal(DEFAULT_DELIST_POLICY.reservationDelistEnabled, true);
});

test('excludes weekends, enforces 2-month ceiling, and parses 可預約時間 single dates & ranges', () => {
  // 2026-12-24 10:00 Asia/Taipei (Thursday) => tomorrow is Fri 2026-12-25
  const now = new Date('2026-12-24T02:00:00Z');
  assert.equal(getMinReservationDate(now), '2026-12-25');
  assert.equal(getMaxReservationDate(now), '2027-02-24');

  // Month-end clamping: Dec 31 + 2 months => Feb 28 (non-leap 2027)
  assert.equal(getMaxReservationDate(new Date('2026-12-31T02:00:00Z')), '2027-02-28');

  // Weekend check
  assert.equal(isWeekendDate('2026-12-26'), true); // Saturday
  assert.equal(isWeekendDate('2026-12-27'), true); // Sunday
  assert.equal(isWeekendDate('2026-12-28'), false); // Monday

  // Parse single date (YYYY/M/D), en-dash range (YYYY/M/D–YYYY/M/D), and short date (12/25)
  const singleRule = parseUnavailableDateExpression('2026/12/25', '聖誕節', now);
  assert.deepEqual(singleRule, {
    start: '2026-12-25',
    end: '2026-12-25',
    raw: '2026/12/25',
    note: '聖誕節',
  });

  const rangeRule = parseUnavailableDateExpression('2027/1/20–2027/2/10', '寒假', now);
  assert.deepEqual(rangeRule, {
    start: '2027-01-20',
    end: '2027-02-10',
    raw: '2027/1/20–2027/2/10',
    note: '寒假',
  });

  const sheetRules = parseUnavailableSheetRows(
    [
      ['不可預約時間', '說明'],
      ['12/25', '行憲紀念日'],
      ['2027/1/20–2027/2/10', '寒假'],
    ],
    now
  );
  assert.equal(sheetRules.length, 2);

  // Fri 12/25 is blocked, Sat 12/26 & Sun 12/27 are weekend => earliest valid date is Mon 12/28!
  assert.equal(getFirstAvailableReservationDate(sheetRules, now), '2026-12-28');

  // Reject weekend
  const satCheck = getDateUnavailabilityReason('2026-12-26', sheetRules, now);
  assert.equal(satCheck.available, false);
  if (!satCheck.available) assert.equal(satCheck.code, 'WEEKEND');

  // Reject blocked range date
  const winterCheck = validateReservationInput(
    {
      itemId: '#1-1-1',
      studentName: '測試同學',
      studentId: 'LJ12345',
      pickupDate: '2027-01-25',
      pickupSlot: '上午大下課',
    },
    now,
    sheetRules
  );
  assert.equal(winterCheck.ok, false);
  if (!winterCheck.ok) assert.match(winterCheck.error, /排除清單/);

  // Reject > 2 months ahead
  const tooLateCheck = validateReservationInput(
    {
      itemId: '#1-1-1',
      studentName: '測試同學',
      studentId: 'LS67890',
      pickupDate: '2027-02-25',
      pickupSlot: '下午大下課',
    },
    now,
    sheetRules
  );
  assert.equal(tooLateCheck.ok, false);
  if (!tooLateCheck.ok) assert.match(tooLateCheck.error, /二個月/);

  // Accept valid weekday within 2 months
  const okCheck = validateReservationInput(
    {
      itemId: '#1-1-1',
      studentName: '測試同學',
      studentId: 'LJ12345',
      pickupDate: '2026-12-28',
      pickupSlot: '上午大下課',
    },
    now,
    sheetRules
  );
  assert.equal(okCheck.ok, true);

  // Google Calendar link builder includes Asia/Taipei timezone and updated bell times (09:45-10:05 / 14:50-15:05)
  const calUrl = buildGoogleCalendarLink({
    itemId: '#1-1-1',
    itemName: '失物 1',
    studentName: '測試同學',
    studentId: 'LJ12345',
    pickupDate: '2026-12-28',
    pickupSlot: '上午大下課',
  });
  assert.ok(calUrl.startsWith('https://calendar.google.com/calendar/render?'));
  assert.ok(calUrl.includes('20261228T094500%2F20261228T100500'));
  assert.ok(calUrl.includes('ctz=Asia%2FTaipei'));

  const afternoonCalUrl = buildGoogleCalendarLink({
    itemId: '#2-1-1',
    itemName: '失物 4',
    studentName: '測試同學',
    studentId: 'LS67890',
    pickupDate: '2026-12-28',
    pickupSlot: '下午大下課',
  });
  assert.ok(afternoonCalUrl.includes('20261228T145000%2F20261228T150500'));
});

test('extractWorkbookRowsAndImages decodes Excel Date serials inside 可預約時間 tab', async () => {
  const wb = XLSX.utils.book_new();
  const itemsWs = XLSX.utils.aoa_to_sheet([
    ['編號', '總分類', '細項分類', '個體', '圖片'],
    ['#1-1-1', '貴重物品', '（一）學生證', '1', ''],
  ]);
  XLSX.utils.book_append_sheet(wb, itemsWs, '遺失物列表');

  // Create 「可預約時間」 with Excel date serial 46381 (2026-12-25) formatted as "12/25" + text range
  const schedWs: XLSX.WorkSheet = {
    A1: { t: 's', v: '不可預約時間', w: '不可預約時間' },
    A2: { t: 'n', v: 46381, w: '12/25' },
    A3: { t: 's', v: '2027/1/20–2027/2/10', w: '2027/1/20–2027/2/10' },
    B3: { t: 's', v: '寒假', w: '寒假' },
    '!ref': 'A1:B3',
  };
  XLSX.utils.book_append_sheet(wb, schedWs, '可預約時間');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const extracted = await extractWorkbookRowsAndImages(buf);
  assert.equal(extracted.unavailableSheetName, '可預約時間');
  const rules = parseUnavailableSheetRows(
    extracted.unavailableRawRows ?? [],
    new Date('2026-12-23T02:00:00Z')
  );
  assert.equal(rules.length, 2);
  assert.equal(rules[0].start, '2026-12-25');
  assert.equal(rules[0].end, '2026-12-25');
  assert.equal(rules[1].start, '2027-01-20');
  assert.equal(rules[1].end, '2027-02-10');
  assert.equal(rules[1].note, '寒假');
});

test('mergeLostItems sync mode removes items deleted from Google Sheets and honors excludedIds', () => {
  const existing: LostItem[] = [
    {
      id: '#1-1-1',
      name: '王小明的學生證',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      imageUrl: '/assets/aistudio/1-1-1_9991aee5.png',
      delist: { manualDelisted: true, delistReason: '管理員一鍵下架' },
    },
    {
      id: '#2-1-1',
      name: '失物 2',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
    },
  ];

  // Google Sheet now only has #1-1-1 and newly added #3-1-1 (#2-1-1 was deleted from Google Sheet!)
  const incoming: LostItem[] = [
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
    },
    {
      id: '#3-1-1',
      name: '失物 3',
      mainCategoryCode: 3,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '電子用品',
      subCategory: '（一）電子手錶',
    },
  ];

  const synced = mergeLostItems(existing, incoming, 'sync');
  assert.deepEqual(
    synced.items.map((it) => it.id),
    ['#1-1-1', '#3-1-1']
  );
  assert.equal(synced.removedCount, 1);
  assert.equal(synced.updatedCount, 1);
  assert.equal(synced.addedCount, 1);
  // Preserves custom name, existing image, and manual delist state for retained #1-1-1
  assert.equal(synced.items[0].name, '王小明的學生證');
  assert.equal(synced.items[0].imageUrl, '/assets/aistudio/1-1-1_9991aee5.png');
  assert.equal(synced.items[0].delist?.manualDelisted, true);

  // Header-only empty Google Sheet clears remaining items when allowEmptyItems=true
  const emptySheetParsed = parseTabularRows([['編號', '總分類', '細項分類', '個體', '圖片']], {}, 0, undefined, true);
  assert.equal(emptySheetParsed.mode, 'items');
  assert.equal(emptySheetParsed.items.length, 0);
  const clearedSync = mergeLostItems(synced.items, emptySheetParsed.items, 'sync');
  assert.equal(clearedSync.items.length, 0);
  assert.equal(clearedSync.removedCount, 2);

  // Permanently deleted IDs never reappear even if returned by a cached sheet sync
  const excludedSync = mergeLostItems(existing, incoming, 'sync', {
    excludedIds: ['1-1-1'],
  });
  assert.deepEqual(
    excludedSync.items.map((it) => it.id),
    ['#3-1-1']
  );
});

test('withdraw reservation relists item, complete reservation permanently deletes item, and delete record removes single log', () => {
  const now = new Date('2026-12-28T03:00:00Z');
  const items: LostItem[] = [
    {
      id: '#2-1-1',
      name: '深藍保溫瓶',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      listedAt: '2026-12-26T00:00:00Z',
    },
    {
      id: '#1-1-1',
      name: '學生證',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      listedAt: '2026-12-26T00:00:00Z',
    },
  ];
  const reservations: ReservationEntry[] = [
    {
      id: 'RES-A',
      itemId: '#2-1-1',
      itemName: '深藍保溫瓶',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      studentName: '王小明',
      studentId: 'LJ10001',
      pickupDate: '2026-12-29',
      pickupSlot: '上午大下課',
      pickupTimeLabel: '2026-12-29 上午大下課',
      teacherEmail: 'chuxunqiu@gmail.com',
      createdAt: '2026-12-28T01:00:00Z',
      syncStatus: 'synced',
    },
    {
      id: 'RES-B',
      itemId: '#1-1-1',
      itemName: '學生證',
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      studentName: '陳小美',
      studentId: 'LS20002',
      pickupDate: '2026-12-29',
      pickupSlot: '下午大下課',
      pickupTimeLabel: '2026-12-29 下午大下課',
      teacherEmail: 'chuxunqiu@gmail.com',
      createdAt: '2026-12-28T02:00:00Z',
      syncStatus: 'pending',
    },
  ];

  // Before withdrawal, #2-1-1 is auto-delisted because RES-A is active
  assert.equal(
    getItemEffectiveDelistStatus(items[0], reservations, DEFAULT_DELIST_POLICY, now).delisted,
    true
  );

  // 1. Withdraw RES-A -> marks reservation withdrawn and immediately relists #2-1-1
  const withdrawn = applyWithdrawReservation(items, reservations, 'RES-A', now.toISOString());
  assert.equal(withdrawn.relistedItem, true);
  assert.equal(withdrawn.reservations[0].status, 'withdrawn');
  assert.equal(
    getItemEffectiveDelistStatus(
      withdrawn.items[0],
      withdrawn.reservations,
      DEFAULT_DELIST_POLICY,
      now
    ).delisted,
    false
  );

  // 2. Complete RES-B -> permanently removes #1-1-1 from items and adds to deletedItemIds
  const completed = applyCompleteReservation(
    withdrawn.items,
    withdrawn.reservations,
    [],
    'RES-B',
    now.toISOString()
  );
  assert.equal(completed.removedItemCount, 1);
  assert.deepEqual(
    completed.items.map((it) => it.id),
    ['#2-1-1']
  );
  assert.deepEqual(completed.deletedItemIds, ['#1-1-1']);
  assert.equal(completed.reservations[1].status, 'completed');

  // 3. Delete single reservation record via × button
  const pruned = applyDeleteReservationRecord(completed.reservations, 'RES-A');
  assert.deepEqual(
    pruned.map((r) => r.id),
    ['RES-B']
  );
});

test('student ID validation enforces lsxxxxx/ljxxxxx and derives @stu.kcislk.ntpc.edu.tw campus email', () => {
  assert.equal(isValidStudentId('ls12345'), true);
  assert.equal(isValidStudentId('LJ00987'), true);
  assert.equal(normalizeStudentId('  ls12345  '), 'LS12345');
  assert.equal(deriveStudentCampusEmail('LJ00987'), 'lj00987@stu.kcislk.ntpc.edu.tw');

  // Reject wrong prefixes, wrong digit counts, and email injection attempts
  assert.equal(isValidStudentId('10B11'), false);
  assert.equal(isValidStudentId('ls1234'), false);
  assert.equal(isValidStudentId('ls123456'), false);
  assert.equal(isValidStudentId('ab12345'), false);
  assert.equal(deriveStudentCampusEmail('ls12345@evil.com'), null);
});

test('suggestNextItemCode and computeAdminStatistics produce accurate KPIs and zero-PII CSV export', () => {
  const now = new Date('2026-12-28T06:00:00Z');
  const items: LostItem[] = [
    {
      id: '#1-1-1',
      name: '學生證',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      listedAt: '2026-12-27T00:00:00Z',
    },
    {
      id: '#1-1-3',
      name: '學生證 3',
      mainCategoryCode: 1,
      subCategoryCode: 1,
      itemSeq: 3,
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      listedAt: '2026-12-27T00:00:00Z',
    },
    {
      id: '#2-1-1',
      name: '保溫瓶',
      mainCategoryCode: 2,
      subCategoryCode: 1,
      itemSeq: 1,
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      listedAt: '2026-12-27T00:00:00Z',
    },
  ];
  assert.deepEqual(suggestNextItemCode(items, 1, 1), { code: '#1-1-4', seq: 4 });
  assert.deepEqual(suggestNextItemCode(items, 3, 2), { code: '#3-2-1', seq: 1 });

  const reservations: ReservationEntry[] = [
    {
      id: 'RES-1',
      itemId: '#2-1-1',
      itemName: '保溫瓶',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      studentName: '秘密姓名同學',
      studentId: 'ls99999',
      studentEmail: 'ls99999@stu.kcislk.ntpc.edu.tw',
      emailVerified: true,
      pickupDate: '2026-12-29',
      pickupSlot: '上午大下課',
      pickupTimeLabel: '2026-12-29 上午大下課',
      teacherEmail: 'chuxunqiu@gmail.com',
      createdAt: '2026-12-28T01:00:00Z',
      syncStatus: 'synced',
      status: 'active',
    },
    {
      id: 'RES-2',
      itemId: '#3-6-1',
      itemName: '耳機',
      mainCategory: '電子用品',
      subCategory: '（六）耳機',
      studentName: '另一位同學',
      studentId: 'lj88888',
      studentEmail: 'lj88888@stu.kcislk.ntpc.edu.tw',
      emailVerified: true,
      pickupDate: '2026-12-27',
      pickupSlot: '下午大下課',
      pickupTimeLabel: '2026-12-27 下午大下課',
      teacherEmail: 'chuxunqiu@gmail.com',
      createdAt: '2026-12-26T01:00:00Z',
      syncStatus: 'synced',
      status: 'completed',
    },
  ];

  const logs: SearchLogEntry[] = [
    {
      id: 'L1',
      timestamp: '2026-12-28T02:00:00Z',
      source: 'filter',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      keyword: '水壺',
      resultCount: 1,
    },
    {
      id: 'L2',
      timestamp: '2026-12-28T03:00:00Z',
      source: 'ai',
      mainCategory: 'all',
      subCategory: 'all',
      keyword: 'ls99999', // Potential PII must be stripped from topKeywords!
      resultCount: 0,
    },
  ];

  const report = computeAdminStatistics(
    items,
    reservations,
    logs,
    42,
    DEFAULT_DELIST_POLICY,
    now
  );
  assert.equal(report.totalItems, 3);
  assert.equal(report.activeItems, 2); // #2-1-1 auto-delisted by active RES-1
  assert.equal(report.delistedItems, 1);
  assert.equal(report.completedRecoveries, 1);
  assert.equal(report.recoveryRatePercent, 25); // 1 / (3 + 1) = 25%
  assert.equal(report.totalViews, 42);
  assert.equal(report.totalSearches, 2);
  assert.deepEqual(report.topKeywords, [{ keyword: '水壺', count: 1 }]);
  assert.equal(report.dailyActivity.length, 7);

  const csv = exportAnonymizedStatsCsv(report);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('整體領回率 (%)'));
  assert.ok(!csv.includes('秘密姓名同學'));
  assert.ok(!csv.includes('ls99999'));
  assert.ok(!csv.includes('lj88888'));
  assert.ok(!csv.includes('@stu.kcislk.ntpc.edu.tw'));
});

test('Category 5 (衣物) includes all 31 proposal subcategories and decodes codes accurately', () => {
  const clothing = CATEGORY_DEFINITIONS.find((c) => c.code === 5);
  assert.ok(clothing);
  assert.equal(clothing.mainCategory, '衣物');
  assert.equal(clothing.subCategories.length, 31);

  const c1 = decodeItemCode('#5-1-1');
  assert.ok(c1);
  assert.equal(c1.subCategory, '（一）(男)短袖襯衫');

  const c14 = decodeItemCode('#5-14-2');
  assert.ok(c14);
  assert.equal(c14.subCategory, '（十四）eVent外套');
  assert.equal(c14.itemSeq, 2);

  const c30 = decodeItemCode('#5-30-1');
  assert.ok(c30);
  assert.equal(c30.subCategory, '（三十）畢業紀念衣');

  const c31 = decodeItemCode('#5-31-1');
  assert.ok(c31);
  assert.equal(c31.subCategory, '（三十一）其他');
});

test('buildReservationWritebackPayload enables immediate student and teacher email notifications', () => {
  const validated = validateReservationInput(
    {
      itemId: '#5-14-1',
      itemName: 'eVent外套',
      mainCategory: '衣物',
      subCategory: '（十四）eVent外套',
      studentName: '王小明',
      studentId: 'ls12345',
      pickupDate: '2026-12-29',
      pickupSlot: '上午大下課',
    },
    new Date('2026-12-28T02:00:00Z')
  );
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  const payload = buildReservationWritebackPayload(validated.data);
  assert.equal(payload.studentEmail, 'ls12345@stu.kcislk.ntpc.edu.tw');
  assert.equal(payload.sendImmediateTeacherEmail, true);
  assert.equal(payload.sendStudentNotificationEmail, true);
  assert.equal(payload.notifyMode, 'immediate-and-pickup-day-0800');
});

test('migrateLegacySheetsConfig reverts failed ls15086 localStorage back to chuxunqiu defaults while preserving custom URLs', () => {
  const migrated = migrateLegacySheetsConfig({
    csvUrl: `https://docs.google.com/spreadsheets/d/${LEGACY_GOOGLE_SHEET_ID}/edit?gid=0#gid=0`,
    appsScriptUrl: `https://script.google.com/macros/s/${LEGACY_APPS_SCRIPT_ID}/exec`,
    teacherEmail: LEGACY_TEACHER_EMAIL,
    autoSyncOnLoad: true,
    autoWriteBackBD: true,
  });

  assert.equal(migrated.csvUrl, DEFAULT_GOOGLE_SHEET_URL);
  assert.equal(migrated.appsScriptUrl, DEFAULT_APPS_SCRIPT_URL);
  assert.equal(migrated.teacherEmail, DEFAULT_TEACHER_EMAIL);
  assert.equal(migrated.sourceMode, 'google-sheet');
  assert.ok(migrated.csvUrl.includes('1Z9K_QF8iZlfDBsi38J9zxKdr1a_QSWDkuLhVIllbyaQ'));
  assert.ok(
    migrated.appsScriptUrl.includes(
      'AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw'
    )
  );
  assert.equal(migrated.teacherEmail, 'chuxunqiu@gmail.com');

  const custom = migrateLegacySheetsConfig({
    csvUrl: 'https://docs.google.com/spreadsheets/d/CUSTOM_SHEET_999/edit',
    appsScriptUrl: 'https://script.google.com/macros/s/AKfycbCUSTOM999999999999999999/exec',
    teacherEmail: 'custom.office@kcis.ntpc.edu.tw',
  });
  assert.equal(custom.csvUrl, 'https://docs.google.com/spreadsheets/d/CUSTOM_SHEET_999/edit');
  assert.equal(
    custom.appsScriptUrl,
    'https://script.google.com/macros/s/AKfycbCUSTOM999999999999999999/exec'
  );
  assert.equal(custom.teacherEmail, 'custom.office@kcis.ntpc.edu.tw');
});

test('parseAppsScriptItemsJson converts Apps Script GET JSON into tabular rows and LostItems', () => {
  const sampleJson = JSON.stringify({
    ok: true,
    version: '2.7',
    sheetName: '遺失物列表',
    items: [
      { 編號: '#1-1-1', 總分類: '貴重物品', 細項分類: '（一）學生證', 個體: 1, 圖片: '', 物品名稱: '藍色卡套學生證' },
      { 編號: '#3-1-4', 總分類: '電子用品', 細項分類: '（一）電子手錶', 個體: 4, 圖片: '', 物品名稱: '' },
    ],
  });
  const rows = parseAppsScriptItemsJson(sampleJson);
  assert.ok(rows);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], ['編號', '總分類', '細項分類', '個體', '圖片', '物品名稱']);

  const parsed = parseGoogleSheetCsv(sampleJson, undefined, true);
  assert.equal(parsed.mode, 'items');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].name, '藍色卡套學生證');
  assert.equal(parsed.items[1].id, '#3-1-4');
  assert.equal(parseAppsScriptItemsJson('編號,圖片\n#1-1-1,'), null);
});

test('item naming sanitization, rename write-back payload, and Column F parsing work end-to-end', () => {
  assert.equal(sanitizeLostItemName('  深藍保溫水壺\r\n換行  '), '深藍保溫水壺 換行');
  assert.equal(sanitizeLostItemName('   '), '');
  assert.equal(sanitizeLostItemName('名'.repeat(100)).length, 80);

  const renameBuilt = buildRenameItemPayload(
    {
      id: '#2-1-3',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      itemSeq: 3,
    },
    '  象印白色保溫瓶  '
  );
  assert.equal(renameBuilt.ok, true);
  if (renameBuilt.ok) {
    assert.equal(renameBuilt.payload.type, 'rename_item');
    assert.equal(renameBuilt.payload.itemId, '#2-1-3');
    assert.equal(renameBuilt.payload.name, '象印白色保溫瓶');
    assert.equal(renameBuilt.payload.itemSeq, 3);
  }
  const emptyRename = buildRenameItemPayload(
    { id: '#2-1-3', mainCategory: '日常用品', subCategory: '（一）水壺', itemSeq: 3 },
    '   '
  );
  assert.equal(emptyRename.ok, false);

  const bdPayload = buildColumnsBDWritebackPayload([
    {
      id: '#2-1-3',
      name: '象印白色保溫瓶',
      mainCategory: '日常用品',
      subCategory: '（一）水壺',
      itemSeq: 3,
    },
    {
      id: '#1-1-1',
      name: '失物 1',
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
      itemSeq: 1,
    },
  ]);
  assert.equal(bdPayload.items[0].name, '象印白色保溫瓶');
  assert.equal(bdPayload.items[1].name, undefined);

  const parsedWithColF = parseTabularRows(
    [
      ['編號', '總分類', '細項分類', '個體', '圖片', '物品名稱'],
      ['#2-1-3', '日常用品', '（一）水壺', '3', '', '象印白色保溫瓶'],
    ],
    {},
    0,
    undefined,
    true
  );
  assert.equal(parsedWithColF.mode, 'items');
  assert.equal(parsedWithColF.items[0].name, '象印白色保溫瓶');
});

test('default item names derive from subcategory labels (e.g. 學生證) and upgrade legacy placeholders', () => {
  assert.equal(isGenericPlaceholderItemName('失物 1'), true);
  assert.equal(isGenericPlaceholderItemName('物品一'), true);
  assert.equal(isGenericPlaceholderItemName('失物 1-1-1'), true);
  assert.equal(isGenericPlaceholderItemName('#1-1-1'), true);
  assert.equal(isGenericPlaceholderItemName('學生證'), false);
  assert.equal(isGenericPlaceholderItemName('象印白色保溫瓶'), false);

  assert.equal(deriveDefaultItemName('貴重物品', '（一）學生證', '#1-1-1'), '學生證');
  assert.equal(deriveDefaultItemName('日常用品', '（一）水壺', '#2-1-2'), '水壺');
  assert.equal(deriveDefaultItemName('貴重物品', '（五）其他', '#1-5-1'), '貴重物品（其他）');

  const parsedNoColF = parseTabularRows(
    [
      ['編號', '總分類', '細項分類', '個體', '圖片'],
      ['#1-1-1', '', '', '', ''],
      ['#2-1-2', '', '', '', ''],
      ['#1-5-1', '', '', '', ''],
    ],
    {},
    0,
    undefined,
    true
  );
  assert.equal(parsedNoColF.mode, 'items');
  assert.equal(parsedNoColF.items[0].name, '學生證');
  assert.equal(parsedNoColF.items[1].name, '水壺');
  assert.equal(parsedNoColF.items[2].name, '貴重物品（其他）');

  assert.equal(
    resolveItemDisplayName({
      id: '#1-1-1',
      name: '物品一',
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
    }),
    '學生證'
  );
  assert.equal(
    resolveItemDisplayName({
      id: '#1-1-1',
      name: '高一藍繩學生證',
      mainCategory: '貴重物品',
      subCategory: '（一）學生證',
    }),
    '高一藍繩學生證'
  );

  // Merging upgrades legacy placeholder `失物 1` to `學生證`, while preserving custom admin names
  const mergedUpgrade = mergeLostItems(
    [
      {
        id: '#1-1-1',
        name: '失物 1',
        mainCategoryCode: 1,
        subCategoryCode: 1,
        itemSeq: 1,
        mainCategory: '貴重物品',
        subCategory: '（一）學生證',
      },
      {
        id: '#2-1-2',
        name: '象印白色保溫瓶',
        mainCategoryCode: 2,
        subCategoryCode: 1,
        itemSeq: 2,
        mainCategory: '日常用品',
        subCategory: '（一）水壺',
      },
    ],
    parsedNoColF.items,
    'sync'
  );
  assert.equal(mergedUpgrade.items.find((x) => x.id === '#1-1-1')?.name, '學生證');
  assert.equal(mergedUpgrade.items.find((x) => x.id === '#2-1-2')?.name, '象印白色保溫瓶');
});
