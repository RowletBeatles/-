/**
 * Previously attempted transfer defaults (auto-migrated back to the active working config
 * for any browser that cached them in localStorage).
 */
export const LEGACY_GOOGLE_SHEET_ID =
  '1VCrzN2gKhrZ7L66ozYb-wC62AvuAyT2CfeGIttyGf-Y';
export const LEGACY_APPS_SCRIPT_ID =
  'AKfycbymMpEY1qfeDOicj47ymyplxKDTKguQu4LzFvO_AcOVdjhkVwM6dwjq-brtZuVaDnY';
export const LEGACY_TEACHER_EMAIL = 'ls15086@stu.kcislk.ntpc.edu.tw';

/**
 * Active bound Google Sheet (chuxunqiu):
 * https://docs.google.com/spreadsheets/d/1Z9K_QF8iZlfDBsi38J9zxKdr1a_QSWDkuLhVIllbyaQ/edit?gid=0#gid=0
 */
export const DEFAULT_GOOGLE_SHEET_ID =
  '1Z9K_QF8iZlfDBsi38J9zxKdr1a_QSWDkuLhVIllbyaQ';
export const DEFAULT_GOOGLE_SHEET_URL =
  `https://docs.google.com/spreadsheets/d/${DEFAULT_GOOGLE_SHEET_ID}/edit?gid=0#gid=0`;
export const DEFAULT_GOOGLE_SHEET_CSV_URL =
  `https://docs.google.com/spreadsheets/d/${DEFAULT_GOOGLE_SHEET_ID}/export?format=csv&gid=0`;

/**
 * Active Google Apps Script Web App Deployment ID (chuxunqiu):
 * AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw
 */
export const DEFAULT_APPS_SCRIPT_ID =
  'AKfycbxSD8Y7P6UpqxYHOHgmlZNf9tFdxjEC7nsewBcNYSw';
export const DEFAULT_APPS_SCRIPT_URL =
  `https://script.google.com/macros/s/${DEFAULT_APPS_SCRIPT_ID}/exec`;

/**
 * Active teacher notification & contact email (chuxunqiu).
 */
export const DEFAULT_TEACHER_EMAIL = 'chuxunqiu@gmail.com';

export const APPS_SCRIPT_TEMPLATE = `/**
 * =====================================================================
 * 【重要】貼上前請先在 Apps Script 編輯器按 Ctrl+A 全選並「完全清空」
 *         原本預設的 function myFunction() {}，再整段貼上並按 Ctrl+S 儲存！
 *         （若不小心貼在 myFunction() 大括號裡面，Google 會回報「找不到 doPost」！）
 * =====================================================================
 *
 * 失物招領處 version 1.0 — Google Sheets + 失物命名自動回寫 + Google 日曆 + 預約即時雙向通知 + 08:00 提醒範本 (v2.7)
 * 新增與核心項目：
 *   • 【v2.7 新增】失物命名自動回寫（rename_item 與 sync_images）：自動偵測或於 F 欄建立「物品名稱」，將管理員輸入的名稱回寫試算表（絕不覆蓋 E 欄圖片）
 *   • 【v2.6】預約當下立即寄信通知老師（SEND_IMMEDIATE_BOOKING_EMAIL 預設為 true），並同步於預約日 08:00 再次提醒
 *   • 【v2.6】預約完成自動寄送通知信至學生校園信箱（僅限合法學號 lsxxxxx / ljxxxxx@stu.kcislk.ntpc.edu.tw）
 *   • 【v2.4】完成預約永久刪除（delete_item）與撤回預約同步（withdraw_reservation）
 *   • 下課領取時間：上午大下課 09:45–10:05 / 下午大下課 14:50–15:05
 *   • 強化 Google 日曆聯動、週末與不可預約時間排除、LockService 排隊鎖與 CacheService 快取
 *
 * 工作表對應（自動相容現有分頁名稱）：
 *   • 工作表 1（遺失物列表）：A 編號 | B 總分類 | C 細項分類 | D 個體 | E 圖片（保留原圖）| F 物品名稱（自動建立）
 *   • 預約工作表（預約紀錄 / 工作表2）：
 *     A 預約項目 | B 姓名 | C 學號 | D 預約時間 | E 建立時間 | F 領取日期 | G 通知信箱 | H 日曆同步 | I 當日08:00提醒／狀態
 *   • 排除時間表（可預約時間 / 可預約時間表）：單日 (yyyy/m/d) 或區間 (yyyy/m/d–yyyy/m/d)
 *
 * 3 步驟完成部署（升級 v2.7 務必依序執行）：
 *   1. Ctrl+A 清空編輯器 → 貼上整段程式碼 → 按 Ctrl+S 儲存
 *   2. 上方函式選單選擇「authorizeAllPermissions」→ 點「執行」→ 在彈出視窗允許所有權限
 *   3. 右上角「部署 → 管理部署作業 → 編輯（鉛筆）」→ 版本務必選「新版本」、
 *      執行身分選「我」、誰可以存取選「所有人（Anyone）」→ 按「部署」
 */

var FALLBACK_SHEET_ID = '${DEFAULT_GOOGLE_SHEET_ID}';
var FALLBACK_TEACHER_EMAIL = '${DEFAULT_TEACHER_EMAIL}';
var CACHE_KEY_ITEMS = 'BRADY_LF_ITEMS_V2';
var CACHE_TTL_SECONDS = 120;
var MAX_RESERVATION_MONTHS = 2;

// 學校大下課鐘聲時間（24 小時制 HH:mm）
var SLOT_TIMES = {
  '上午大下課': { start: '09:45', end: '10:05' },
  '下午大下課': { start: '14:50', end: '15:05' }
};

// v2.6 預設開啟：同學送出預約當下立即寄信通知老師與學生校園信箱，並同時排程預約日當天 08:00 提醒老師
var SEND_IMMEDIATE_BOOKING_EMAIL = true;

function getConfig_(key, fallback) {
  try {
    var val = PropertiesService.getScriptProperties().getProperty(key);
    if (val && String(val).trim()) return String(val).trim();
  } catch (e) {}
  return fallback;
}

function getTargetSpreadsheet_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  return SpreadsheetApp.openById(getConfig_('TARGET_SHEET_ID', FALLBACK_SHEET_ID));
}

function getReservationSheet_(ss) {
  var names = ['預約紀錄', '工作表2'];
  for (var i = 0; i < names.length; i++) {
    var found = ss.getSheetByName(names[i]);
    if (found) return found;
  }
  var allSheets = ss.getSheets();
  if (allSheets.length >= 2) return allSheets[1];
  var created = ss.insertSheet('預約紀錄');
  created.appendRow([
    '預約項目', '姓名', '學號', '預約時間', '建立時間',
    '領取日期', '通知信箱', '日曆同步', '當日08:00提醒'
  ]);
  return created;
}

function getSearchLogSheet_(ss) {
  return ss.getSheetByName('搜尋紀錄') || ss.getSheetByName('SearchLogs') || ss.insertSheet('搜尋紀錄');
}

function getUnavailableSheet_(ss) {
  var exact = ['可預約時間表', '可預約時間', '不可預約時間', '不可預約時間表'];
  for (var i = 0; i < exact.length; i++) {
    var s = ss.getSheetByName(exact[i]);
    if (s) return s;
  }
  var sheets = ss.getSheets();
  for (var j = 0; j < sheets.length; j++) {
    var n = sheets[j].getName();
    if (n.indexOf('可預約時間') !== -1 || n.indexOf('不可預約') !== -1) {
      return sheets[j];
    }
  }
  return null;
}

/**
 * 依序尋找可寫入的 Google 日曆（解決部分帳號 getDefaultCalendar() 回傳 null 問題）：
 * 1. 指令碼屬性 CALENDAR_ID（若有指定共用日曆）
 * 2. 預設主日曆 getDefaultCalendar()
 * 3. 目前執行帳號 Email 對應之主日曆
 * 4. 帳號擁有的第一個日曆 getAllOwnedCalendars()[0]
 */
function getTargetCalendar_() {
  var calId = getConfig_('CALENDAR_ID', '');
  if (calId) {
    var customCal = CalendarApp.getCalendarById(calId);
    if (customCal) return customCal;
  }
  var defaultCal = CalendarApp.getDefaultCalendar();
  if (defaultCal) return defaultCal;

  try {
    var ownerEmail = Session.getEffectiveUser().getEmail();
    if (ownerEmail) {
      var emailCal = CalendarApp.getCalendarById(ownerEmail);
      if (emailCal) return emailCal;
    }
  } catch (e) {}

  try {
    var owned = CalendarApp.getAllOwnedCalendars();
    if (owned && owned.length > 0) return owned[0];
  } catch (e2) {}

  throw new Error('找不到可寫入的 Google 日曆，請先用此 Google 帳號開啟一次 calendar.google.com，或在指令碼屬性設定 CALENDAR_ID。');
}

/**
 * 安全建立 Asia/Taipei (UTC+8) 的 Date 物件，同時相容 9:45 與 09:45 格式，避免 ISO 字串解析錯誤。
 */
function makeTaipeiDate_(ymd, hhmm) {
  var dp = /^(\\d{4})-(\\d{1,2})-(\\d{1,2})$/.exec(String(ymd || '').trim());
  var tp = /^(\\d{1,2}):(\\d{2})$/.exec(String(hhmm || '').trim());
  if (!dp || !tp) {
    throw new Error('無效的領取日期或時間格式：' + ymd + ' ' + hhmm);
  }
  var y = parseInt(dp[1], 10);
  var m = parseInt(dp[2], 10);
  var d = parseInt(dp[3], 10);
  var hh = parseInt(tp[1], 10);
  var mm = parseInt(tp[2], 10);
  return new Date(Date.UTC(y, m - 1, d, hh - 8, mm, 0));
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isPublicImageUrl_(url) {
  var s = String(url || '').trim();
  return /^https:\\/\\//i.test(s) && s.indexOf('/api/sheets/image/') === -1;
}

function cellHasContentOrImage_(range) {
  var val = range.getValue();
  if (val !== '' && val !== null && val !== undefined) return true;
  if (range.getFormula()) return true;
  return false;
}

function sanitizeSheetCell_(val) {
  var s = String(val === undefined || val === null ? '' : val).replace(/[\\r\\n]+/g, ' ').trim();
  if (/^[=+\\-@]/.test(s)) return "'" + s;
  return s;
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function formatTaipeiYmd_(d) {
  return Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd');
}

function getMinMaxReservationDates_() {
  var todayStr = formatTaipeiYmd_(new Date());
  var parts = todayStr.split('-');
  var y = parseInt(parts[0], 10);
  var m = parseInt(parts[1], 10);
  var d = parseInt(parts[2], 10);

  var tomorrow = new Date(Date.UTC(y, m - 1, d + 1));
  var minDate = tomorrow.getUTCFullYear() + '-' + pad2_(tomorrow.getUTCMonth() + 1) + '-' + pad2_(tomorrow.getUTCDate());

  var targetMonthIdx = (m - 1) + MAX_RESERVATION_MONTHS;
  var targetYear = y + Math.floor(targetMonthIdx / 12);
  var normMonth = ((targetMonthIdx % 12) + 12) % 12;
  var lastDay = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  var clampedDay = Math.min(d, lastDay);
  var maxDate = targetYear + '-' + pad2_(normMonth + 1) + '-' + pad2_(clampedDay);

  return { today: todayStr, minDate: minDate, maxDate: maxDate };
}

function isWeekendYmd_(ymd) {
  var p = String(ymd || '').split('-');
  if (p.length !== 3) return false;
  var dow = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10))).getUTCDay();
  return dow === 0 || dow === 6;
}

function parseFlexDate_(raw, fallbackYear) {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return formatTaipeiYmd_(raw);
  }
  var s = String(raw || '').replace(/／/g, '/').replace(/－/g, '-').trim();
  if (!s) return null;
  var mFull = /^(\\d{4})[\\/.\\-年](\\d{1,2})[\\/.\\-月](\\d{1,2})日?$/.exec(s);
  if (mFull) {
    return mFull[1] + '-' + pad2_(parseInt(mFull[2], 10)) + '-' + pad2_(parseInt(mFull[3], 10));
  }
  var mShort = /^(\\d{1,2})[\\/月](\\d{1,2})日?$/.exec(s);
  if (mShort) {
    var yr = fallbackYear || parseInt(formatTaipeiYmd_(new Date()).slice(0, 4), 10);
    return yr + '-' + pad2_(parseInt(mShort[1], 10)) + '-' + pad2_(parseInt(mShort[2], 10));
  }
  return null;
}

function checkDateBlockedInSheet_(ss, pickupDate) {
  var sheet = getUnavailableSheet_(ss);
  if (!sheet || sheet.getLastRow() === 0) return null;
  var vals = sheet.getDataRange().getValues();
  for (var i = 0; i < vals.length; i++) {
    var cellA = vals[i][0];
    if (cellA === '' || cellA === null || cellA === undefined) continue;
    if (cellA instanceof Date) {
      var singleYmd = formatTaipeiYmd_(cellA);
      if (pickupDate === singleYmd) return singleYmd;
      continue;
    }
    var txt = String(cellA).replace(/／/g, '/').trim();
    if (/^(不可預約|可預約|日期|時間)/i.test(txt)) continue;

    var rangeMatch = /^(\\d{4}[\\/.\\-年]\\d{1,2}[\\/.\\-月]\\d{1,2}日?|\\d{1,2}[\\/月]\\d{1,2}日?)\\s*(?:–|—|~|～|至|到|-(?=\\s*(?:\\d{4}[\\/.\\-年]|\\d{1,2}[\\/月])))\\s*(\\d{4}[\\/.\\-年]\\d{1,2}[\\/.\\-月]\\d{1,2}日?|\\d{1,2}[\\/月]\\d{1,2}日?)$/.exec(txt);
    if (rangeMatch) {
      var startYmd = parseFlexDate_(rangeMatch[1]);
      var endYmd = startYmd ? parseFlexDate_(rangeMatch[2], parseInt(startYmd.slice(0, 4), 10)) : null;
      if (startYmd && endYmd) {
        var lo = startYmd <= endYmd ? startYmd : endYmd;
        var hi = startYmd <= endYmd ? endYmd : startYmd;
        if (pickupDate >= lo && pickupDate <= hi) return txt;
      }
      continue;
    }
    var singleParsed = parseFlexDate_(txt);
    if (singleParsed && pickupDate === singleParsed) return txt;
  }
  return null;
}

function extractPayload_(e) {
  var raw = '{}';
  if (e && e.postData && e.postData.contents) {
    raw = e.postData.contents;
  } else if (e && e.parameter && e.parameter.payload) {
    raw = e.parameter.payload;
  }
  return JSON.parse(raw || '{}');
}

function clearItemsCache_() {
  try {
    CacheService.getScriptCache().remove(CACHE_KEY_ITEMS);
  } catch (e) {}
}

function hasMorningReminderTrigger_() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'sendMorningPickupReminders') {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

function normalizeIdForSheet_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.charAt(0) === '#' ? s : ('#' + s);
}

function tryDeleteCalendarEvent_(eventId) {
  var id = String(eventId || '').trim();
  if (!id) return false;
  try {
    var cal = getTargetCalendar_();
    var ev = cal.getEventById(id);
    if (ev) {
      ev.deleteEvent();
      return true;
    }
  } catch (e) {}
  return false;
}

function updateReservationRowStatus_(reservationSheet, itemId, studentId, pickupDate, statusText) {
  var lastRow = reservationSheet.getLastRow();
  if (lastRow <= 1) return false;
  var targetKey = normalizeIdForSheet_(itemId);
  var targetSid = String(studentId || '').trim().toUpperCase();
  var targetDate = String(pickupDate || '').trim();
  var colCount = Math.max(9, reservationSheet.getLastColumn());
  var data = reservationSheet.getRange(2, 1, lastRow - 1, colCount).getValues();
  for (var i = data.length - 1; i >= 0; i--) {
    var row = data[i];
    var colA = String(row[0] || '').trim().toUpperCase();
    var colC = String(row[2] || '').trim().toUpperCase();
    var colF = row[5] instanceof Date ? formatTaipeiYmd_(row[5]) : String(row[5] || '').trim().slice(0, 10);
    var itemMatches = targetKey && (colA.indexOf(targetKey) !== -1 || colA.indexOf(targetKey.slice(1)) !== -1);
    var studentMatches = !targetSid || colC === targetSid;
    var dateMatches = !targetDate || !colF || colF === targetDate;
    if (itemMatches && studentMatches && dateMatches) {
      reservationSheet.getRange(i + 2, 9).setValue(statusText);
      return true;
    }
  }
  return false;
}

function getOrCreateNameColumn_(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['編號', '總分類', '細項分類', '個體', '圖片', '物品名稱']);
    return 6;
  }
  var lastCol = Math.max(5, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  for (var i = 0; i < headers.length; i++) {
    var norm = String(headers[i] || '').replace(/\\s+/g, '').toLowerCase();
    if (norm === '物品名稱' || norm === '名稱' || norm === '品名' || norm === 'name' || norm === 'title') {
      return i + 1;
    }
  }
  var targetCol = Math.max(6, lastCol + 1);
  // If Column F (index 5) exists in range but header is blank, reuse Column F cleanly
  if (headers.length >= 6 && !String(headers[5] || '').trim()) {
    targetCol = 6;
  }
  sheet.getRange(1, targetCol).setValue('物品名稱');
  return targetCol;
}

function handleAction_(payload) {
  var actionType = String(payload.type || '');
  var ss = getTargetSpreadsheet_();
  var sheet = ss.getSheets()[0];
  var reservationSheet = getReservationSheet_(ss);

  if (actionType === 'ping') {
    var schedSheet = getUnavailableSheet_(ss);
    var calendarOk = false;
    var calendarName = '';
    var calendarError = '';
    try {
      var pingCal = getTargetCalendar_();
      calendarOk = true;
      calendarName = pingCal.getName();
    } catch (calPingErr) {
      calendarError = String(calPingErr);
    }

    var mailQuota = -1;
    try {
      mailQuota = MailApp.getRemainingDailyQuota();
    } catch (mailPingErr) {
      mailQuota = -1;
    }

    return {
      ok: true,
      handled: true,
      action: 'ping',
      pong: true,
      version: '2.7',
      sheetName: sheet.getName(),
      reservationSheetName: reservationSheet.getName(),
      unavailableSheetName: schedSheet ? schedSheet.getName() : '',
      rows: sheet.getLastRow(),
      calendarOk: calendarOk,
      calendarName: calendarName || undefined,
      calendarError: calendarError || undefined,
      mailQuota: mailQuota,
      triggerActive: hasMorningReminderTrigger_()
    };
  }

  // Acquire ScriptLock to prevent concurrent write race conditions
  var lock = LockService.getScriptLock();
  var gotLock = lock.tryLock(15000);
  if (!gotLock) {
    return {
      ok: false,
      handled: true,
      action: actionType,
      error: '目前同時寫入人數較多，請 3 秒後再試一次。'
    };
  }

  try {
    if (actionType === 'rename_item') {
      var renameKey = normalizeIdForSheet_(payload.itemId || payload.id || '');
      var safeName = sanitizeSheetCell_(payload.name || '').slice(0, 80);
      if (!renameKey) {
        return { ok: false, handled: true, action: 'rename_item', error: '缺少要命名的失物編號。' };
      }
      if (!safeName) {
        return { ok: false, handled: true, action: 'rename_item', error: '請輸入有效的失物名稱。' };
      }
      var nameCol = getOrCreateNameColumn_(sheet);
      var lastRenameRow = sheet.getLastRow();
      var matchedRowNum = 0;
      if (lastRenameRow > 1) {
        var colAVals = sheet.getRange(2, 1, lastRenameRow - 1, 1).getValues();
        for (var rIdx = 0; rIdx < colAVals.length; rIdx++) {
          if (normalizeIdForSheet_(colAVals[rIdx][0]) === renameKey) {
            matchedRowNum = rIdx + 2;
            break;
          }
        }
      }
      var createdRow = false;
      if (matchedRowNum > 0) {
        sheet.getRange(matchedRowNum, nameCol).setValue(safeName);
      } else {
        var newRow = new Array(Math.max(nameCol, 6)).join(',').split(',').map(function() { return ''; });
        newRow[0] = renameKey;
        newRow[1] = sanitizeSheetCell_(payload.mainCategory || '');
        newRow[2] = sanitizeSheetCell_(payload.subCategory || '');
        newRow[3] = payload.itemSeq || '';
        newRow[4] = '';
        newRow[nameCol - 1] = safeName;
        sheet.appendRow(newRow);
        matchedRowNum = sheet.getLastRow();
        createdRow = true;
      }
      SpreadsheetApp.flush();
      clearItemsCache_();
      return {
        ok: true,
        handled: true,
        action: 'rename_item',
        version: '2.7',
        sheetName: sheet.getName(),
        itemId: renameKey,
        name: safeName,
        columnIndex: nameCol,
        rowNumber: matchedRowNum,
        createdRow: createdRow,
        message: '已將 ' + renameKey + ' 命名為「' + safeName + '」並回寫試算表「' + sheet.getName() + '」。'
      };
    }

    if (actionType === 'delete_item') {
      var deleteTargetKey = normalizeIdForSheet_(payload.itemId || '');
      if (!deleteTargetKey) {
        return { ok: false, handled: true, action: 'delete_item', error: '缺少要刪除的失物編號。' };
      }
      var deletedRows = 0;
      var lastItemRow = sheet.getLastRow();
      if (lastItemRow > 1) {
        var colAValues = sheet.getRange(2, 1, lastItemRow - 1, 1).getValues();
        for (var dr = colAValues.length - 1; dr >= 0; dr--) {
          var rowKey = normalizeIdForSheet_(colAValues[dr][0]);
          if (rowKey && rowKey === deleteTargetKey) {
            sheet.deleteRow(dr + 2);
            deletedRows++;
          }
        }
      }
      var doneStamp = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm');
      var resDoneUpdated = updateReservationRowStatus_(
        reservationSheet,
        deleteTargetKey,
        payload.studentId,
        payload.pickupDate,
        '已完成領取・失物已刪除（' + doneStamp + '）'
      );
      var doneCalDeleted = tryDeleteCalendarEvent_(payload.calendarEventId);
      SpreadsheetApp.flush();
      clearItemsCache_();
      return {
        ok: true,
        handled: true,
        action: 'delete_item',
        version: '2.7',
        sheetName: sheet.getName(),
        deletedRows: deletedRows,
        reservationUpdated: resDoneUpdated,
        calendarDeleted: doneCalDeleted,
        message: deletedRows > 0
          ? ('已從試算表「' + sheet.getName() + '」永久刪除 ' + deleteTargetKey + '（共 ' + deletedRows + ' 列）。')
          : ('試算表「' + sheet.getName() + '」已查無 ' + deleteTargetKey + '，已同步完成狀態。')
      };
    }

    if (actionType === 'withdraw_reservation') {
      var withdrawKey = normalizeIdForSheet_(payload.itemId || '');
      var withdrawStamp = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm');
      var resWithdrawUpdated = updateReservationRowStatus_(
        reservationSheet,
        withdrawKey,
        payload.studentId,
        payload.pickupDate,
        '已撤回預約（' + withdrawStamp + '）'
      );
      var withdrawCalDeleted = tryDeleteCalendarEvent_(payload.calendarEventId);
      SpreadsheetApp.flush();
      return {
        ok: true,
        handled: true,
        action: 'withdraw_reservation',
        version: '2.7',
        reservationUpdated: resWithdrawUpdated,
        calendarDeleted: withdrawCalDeleted,
        message: '已於預約紀錄標記撤回預約' + (withdrawCalDeleted ? '並移除日曆行程。' : '。')
      };
    }

    if (actionType === 'trigger_morning_reminder') {
      var reqMode = String(payload.mode || 'test-upcoming') === 'today' ? 'today' : 'test-upcoming';
      var reqEmail = String(payload.teacherEmail || '').trim();
      return runMorningPickupReminders_({
        mode: reqMode,
        overrideEmail: reqEmail,
        manual: true
      });
    }

    if (actionType === 'reservation') {
      var pickupDate = String(payload.pickupDate || '').trim();
      var pickupSlot = String(payload.pickupSlot || '上午大下課').trim();
      var bounds = getMinMaxReservationDates_();

      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(pickupDate) || pickupDate < bounds.minDate) {
        return { ok: false, handled: true, action: 'reservation', error: '預約領取必須至少前一天申請（最早 ' + bounds.minDate + '）。' };
      }
      if (pickupDate > bounds.maxDate) {
        return { ok: false, handled: true, action: 'reservation', error: '預約時間上限為二個月內（最晚 ' + bounds.maxDate + '）。' };
      }
      if (isWeekendYmd_(pickupDate)) {
        return { ok: false, handled: true, action: 'reservation', error: '週末（六、日）不開放領取，請改選平日。' };
      }
      var blockedReason = checkDateBlockedInSheet_(ss, pickupDate);
      if (blockedReason) {
        return { ok: false, handled: true, action: 'reservation', error: '此日期為不可預約時間（' + blockedReason + '）。' };
      }

      if (reservationSheet.getLastRow() === 0) {
        reservationSheet.appendRow([
          '預約項目', '姓名', '學號', '預約時間', '建立時間',
          '領取日期', '通知信箱', '日曆同步', '當日08:00提醒'
        ]);
      }

      var itemLabel = sanitizeSheetCell_(
        payload.itemLabel || ((payload.itemId || '') + ' ' + (payload.itemName || ''))
      );
      var studentName = sanitizeSheetCell_(payload.studentName || '');
      var studentId = sanitizeSheetCell_(payload.studentId || '');
      var slotInfo = SLOT_TIMES[pickupSlot] || SLOT_TIMES['上午大下課'];
      var startStr = String(payload.pickupSlotStart || slotInfo.start).trim();
      var endStr = String(payload.pickupSlotEnd || slotInfo.end).trim();
      var pickupTime = sanitizeSheetCell_(
        payload.pickupTimeLabel || (pickupDate + ' ' + pickupSlot)
      );
      var createdText = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm');
      var teacherEmail = String(
        payload.teacherEmail || getConfig_('TEACHER_EMAIL', FALLBACK_TEACHER_EMAIL)
      ).trim();

      // 1. 寫入 Google Calendar（強化時間換算與主日曆尋找）
      var calendarCreated = false;
      var calendarEventId = '';
      var calendarError = '';
      try {
        var startTime = makeTaipeiDate_(pickupDate, startStr);
        var endTime = makeTaipeiDate_(pickupDate, endStr);
        var cal = getTargetCalendar_();
        var evTitle = '【失物招領領取】' + (payload.itemId || '') + ' ' + studentName + '（' + studentId + '）· ' + pickupSlot;
        var evDesc = [
          '預約項目：' + itemLabel,
          '預約人姓名：' + studentName,
          '學號：' + studentId,
          '領取時段：' + pickupTime + '（' + startStr + '–' + endStr + '）',
          '老師通知信箱：' + teacherEmail,
          '預約建立時間：' + createdText
        ].join('\\n');
        var ev = cal.createEvent(evTitle, startTime, endTime, {
          description: evDesc,
          location: '學務處生輔組（失物招領處）'
        });
        calendarCreated = true;
        calendarEventId = ev.getId();
      } catch (calErr) {
        calendarError = String(calErr);
      }

      var calendarCellText = calendarCreated
        ? ('已寫入日曆 (' + calendarEventId.slice(0, 12) + ')')
        : ('未寫入日曆' + (calendarError ? '：' + calendarError.slice(0, 80) : ''));
      var reminderStatusText = '待預約日 ' + pickupDate + ' 08:00 通知';

      reservationSheet.appendRow([
        itemLabel,
        studentName,
        studentId,
        pickupTime,
        createdText,
        pickupDate,
        teacherEmail,
        calendarCellText,
        reminderStatusText
      ]);
      SpreadsheetApp.flush();

      // 2. 確保每日 08:00 通知觸發器已建立
      var triggerReady = ensureMorningReminderTrigger_();

      // 3. 預約當下立即寄信通知老師（並同時保留預約日當天 08:00 提醒）
      var emailSent = false;
      var emailError = '';
      var shouldNotifyTeacherNow = payload.sendImmediateTeacherEmail !== false && SEND_IMMEDIATE_BOOKING_EMAIL;
      if (shouldNotifyTeacherNow && teacherEmail && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(teacherEmail)) {
        try {
          MailApp.sendEmail({
            to: teacherEmail,
            subject: '【康橋失物招領處】新預約即時通知：' + itemLabel,
            body: [
              '老師您好，同學已完成失物領取預約（已寫入日曆，並將於預約日當天早上 08:00 再次提醒）：',
              '',
              '• 預約項目：' + itemLabel,
              '• 預約人：' + studentName + '（' + studentId + '）',
              '• 領取時間：' + pickupTime + '（' + startStr + '–' + endStr + '）',
              '• 預約建立時間：' + createdText
            ].join('\\n')
          });
          emailSent = true;
        } catch (mailErr) {
          emailError = String(mailErr);
        }
      }

      // 4. v2.6 自動寄送預約確認通知信至學生校園信箱（嚴格限定合法學號 lsxxxxx / ljxxxxx@stu.kcislk.ntpc.edu.tw）
      var studentEmailSent = false;
      var studentEmailError = '';
      var normalizedSidForMail = String(payload.studentId || '').trim().toLowerCase();
      if (payload.sendStudentNotificationEmail !== false && /^(ls|lj)\\d{5}$/.test(normalizedSidForMail)) {
        var studentCampusEmail = normalizedSidForMail + '@stu.kcislk.ntpc.edu.tw';
        try {
          MailApp.sendEmail({
            to: studentCampusEmail,
            subject: '【康橋失物招領處】預約領取通知：' + itemLabel,
            body: [
              (studentName ? studentName + ' 同學' : '同學') + '您好：',
              '',
              '您已成功預約領取康橋失物招領處物品，詳細資訊如下：',
              '• 失物項目：' + itemLabel,
              '• 預約學號：' + studentId,
              '• 預約領取時間：' + pickupTime + '（' + startStr + '–' + endStr + '）',
              '• 領取地點：學務處生輔組（失物招領處）',
              '',
              '請於預約時段前往學務處生輔組核對領取。',
              '※ 若非本人申請此預約，請儘速前往學務處生輔組告知老師，或來信 ' + teacherEmail + ' 協助撤回預約。'
            ].join('\\n')
          });
          studentEmailSent = true;
        } catch (stuMailErr) {
          studentEmailError = String(stuMailErr);
        }
      }

      return {
        ok: true,
        handled: true,
        action: 'reservation',
        version: '2.7',
        sheetWritten: true,
        sheetName: reservationSheet.getName(),
        rowNumber: reservationSheet.getLastRow(),
        calendarCreated: calendarCreated,
        calendarEventId: calendarEventId || undefined,
        calendarError: calendarError || undefined,
        reminderScheduled: triggerReady,
        reminderStatusText: reminderStatusText,
        emailSent: emailSent,
        emailError: emailError || undefined,
        studentEmailSent: studentEmailSent,
        studentEmailError: studentEmailError || undefined
      };
    }

    var updated = 0;
    var appended = 0;

    if (actionType === 'search_log') {
      var s = getSearchLogSheet_(ss);
      if (s.getLastRow() === 0) {
        s.appendRow(['時間', '來源', '總分類', '細分類', '關鍵字', '結果數量']);
      }
      s.appendRow([
        payload.timestamp || new Date().toISOString(),
        payload.source || 'filter',
        payload.mainCategory || '',
        payload.subCategory || '',
        sanitizeSheetCell_(payload.keyword || ''),
        payload.resultCount || 0
      ]);
      appended = 1;
    } else if (
      (actionType === 'sync_images' || actionType === 'sync_classifications') &&
      Array.isArray(payload.items)
    ) {
      if (sheet.getLastRow() === 0) {
        sheet.appendRow(['編號', '總分類', '細項分類', '個體', '圖片', '物品名稱']);
      }
      var hasAnyItemName = payload.items.some(function(it) {
        return it && String(it.name || '').trim().length > 0;
      });
      var syncNameCol = hasAnyItemName ? getOrCreateNameColumn_(sheet) : 0;

      var data = sheet.getDataRange().getValues();
      var rowById = {};
      for (var i = 1; i < data.length; i++) {
        var key = normalizeIdForSheet_(data[i][0] || '');
        if (key) rowById[key] = i + 1;
      }

      var preserveImages = payload.preserveImageColumn !== false;
      payload.items.forEach(function(item) {
        var idStr = normalizeIdForSheet_(item.id || '');
        if (!idStr) return;
        var rowNum = rowById[idStr];
        var bVal = item.mainCategory || '';
        var cVal = item.subCategory || '';
        var dVal = item.itemSeq || '';
        var itemNameVal = sanitizeSheetCell_(item.name || '').slice(0, 80);
        if (rowNum) {
          sheet.getRange(rowNum, 2, 1, 3).setValues([[bVal, cVal, dVal]]);
          if (syncNameCol > 0 && itemNameVal) {
            sheet.getRange(rowNum, syncNameCol).setValue(itemNameVal);
          }
          if (!preserveImages && isPublicImageUrl_(item.imageUrl)) {
            var imgCell = sheet.getRange(rowNum, 5);
            if (!cellHasContentOrImage_(imgCell)) {
              imgCell.setValue(item.imageUrl);
            }
          }
          updated++;
        } else {
          var rowLen = Math.max(syncNameCol || 5, 5);
          var appendArr = new Array(rowLen).join(',').split(',').map(function() { return ''; });
          appendArr[0] = idStr;
          appendArr[1] = bVal;
          appendArr[2] = cVal;
          appendArr[3] = dVal;
          appendArr[4] = (!preserveImages && isPublicImageUrl_(item.imageUrl)) ? item.imageUrl : '';
          if (syncNameCol > 0 && itemNameVal) {
            appendArr[syncNameCol - 1] = itemNameVal;
          }
          sheet.appendRow(appendArr);
          appended++;
        }
      });
      SpreadsheetApp.flush();
      clearItemsCache_();
    }

    return {
      ok: true,
      handled: true,
      action: actionType,
      version: '2.7',
      updated: updated,
      appended: appended
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 預約日 08:00 老師通知核心函式：
 * - mode === 'today'：正式通知模式，僅寄出「領取日期 = 今天」且尚未通知的預約，並將 I 欄標記為「已通知」。
 * - mode === 'test-upcoming'：手動測試模式，立即寄出一封測試信至老師信箱，列出所有「今日起未通知」預約
 *   （若目前無預約亦會寄出測試確認信），且「不會」覆寫未來預約原本的 08:00 自動通知狀態。
 */
function runMorningPickupReminders_(options) {
  var opts = options || {};
  var mode = opts.mode === 'test-upcoming' ? 'test-upcoming' : 'today';
  var ss = getTargetSpreadsheet_();
  var reservationSheet = getReservationSheet_(ss);
  var lastRow = reservationSheet.getLastRow();
  var todayYmd = formatTaipeiYmd_(new Date());
  var defaultEmail = String(opts.overrideEmail || getConfig_('TEACHER_EMAIL', FALLBACK_TEACHER_EMAIL)).trim();
  var nowStamp = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy/MM/dd HH:mm');

  var matchedEntries = [];
  if (lastRow > 1) {
    var colCount = Math.max(9, reservationSheet.getLastColumn());
    var data = reservationSheet.getRange(2, 1, lastRow - 1, colCount).getValues();

    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var itemLabel = String(row[0] || '').trim();
      var studentName = String(row[1] || '').trim();
      var studentId = String(row[2] || '').trim();
      var pickupTime = String(row[3] || '').trim();
      if (!itemLabel && !studentName) continue;

      var dateCell = row[5];
      var rowDate = '';
      if (dateCell instanceof Date && !isNaN(dateCell.getTime())) {
        rowDate = formatTaipeiYmd_(dateCell);
      } else if (String(dateCell || '').trim()) {
        rowDate = parseFlexDate_(String(dateCell).trim()) || String(dateCell).trim().slice(0, 10);
      } else {
        var m = /(\\d{4}[-\\/]\\d{1,2}[-\\/]\\d{1,2})/.exec(pickupTime);
        if (m) rowDate = parseFlexDate_(m[1]) || '';
      }

      if (!rowDate) continue;
      if (mode === 'today' && rowDate !== todayYmd) continue;
      if (mode === 'test-upcoming' && rowDate < todayYmd) continue;

      var reminderCol = String(row[8] || '').trim();
      if (
        reminderCol.indexOf('已通知') === 0 ||
        reminderCol.indexOf('已撤回') === 0 ||
        reminderCol.indexOf('已完成') === 0
      ) continue;

      var rowEmail = String(row[6] || '').trim() || defaultEmail;
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(rowEmail)) continue;

      matchedEntries.push({
        rowNumber: i + 2,
        rowDate: rowDate,
        itemLabel: itemLabel,
        studentName: studentName,
        studentId: studentId,
        pickupTime: pickupTime,
        email: mode === 'test-upcoming' ? defaultEmail : rowEmail
      });
    }
  }

  // 手動模擬 08:00 測試模式：永遠寄出一封測試信供老師確認（不修改工作表未來排程狀態）
  if (mode === 'test-upcoming') {
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(defaultEmail)) {
      return {
        ok: false,
        handled: true,
        action: 'trigger_morning_reminder',
        error: '老師通知信箱格式無效：' + defaultEmail
      };
    }

    var testLines = [
      '老師您好！這是一封【手動測試】的早上 08:00 失物領取提醒信（測試時間：' + nowStamp + '）。',
      '大下課領取時段：上午大下課 09:45–10:05 ｜ 下午大下課 14:50–15:05',
      ''
    ];
    if (matchedEntries.length > 0) {
      testLines.push('目前「' + reservationSheet.getName() + '」中待領取的預約清單（共 ' + matchedEntries.length + ' 件）：');
      matchedEntries.forEach(function(entry, idx) {
        testLines.push((idx + 1) + '. ' + entry.pickupTime + '｜' + entry.studentName + '（' + entry.studentId + '）｜' + entry.itemLabel);
      });
    } else {
      testLines.push('目前「' + reservationSheet.getName() + '」尚無今日起待領取的預約項目，Email 寄信功能運作正常！');
    }
    testLines.push('');
    testLines.push('※ 此為測試寄送，不會取消或覆寫原本預約日當天 08:00 的正式自動提醒。');

    MailApp.sendEmail({
      to: defaultEmail,
      subject: '【測試｜失物招領處 08:00 通知】預計領取清單（共 ' + matchedEntries.length + ' 件）',
      body: testLines.join('\\n')
    });

    return {
      ok: true,
      handled: true,
      action: 'trigger_morning_reminder',
      version: '2.6',
      mode: 'test-upcoming',
      emailSent: true,
      notifiedCount: matchedEntries.length,
      targetEmail: defaultEmail,
      message: '已立即寄出 08:00 測試通知信至 ' + defaultEmail + '（彙整 ' + matchedEntries.length + ' 筆待領取預約，未影響正式排程）。'
    };
  }

  // 正式今日 08:00 通知模式
  var groupedByEmail = {};
  matchedEntries.forEach(function(entry) {
    if (!groupedByEmail[entry.email]) groupedByEmail[entry.email] = [];
    groupedByEmail[entry.email].push(entry);
  });

  var emails = Object.keys(groupedByEmail);
  var totalNotified = 0;

  emails.forEach(function(email) {
    var list = groupedByEmail[email];
    if (!list.length) return;

    var lines = [
      '老師早安！以下是今日（' + todayYmd + '）失物招領處已預約領取的同學清單（共 ' + list.length + ' 件）：',
      '領取時段：上午大下課 09:45–10:05 ｜ 下午大下課 14:50–15:05',
      ''
    ];
    list.forEach(function(entry, idx) {
      lines.push((idx + 1) + '. ' + entry.pickupTime + '｜' + entry.studentName + '（' + entry.studentId + '）｜' + entry.itemLabel);
    });
    lines.push('');
    lines.push('請於對應大下課時段核對同學學生證後辦理領取，詳細紀錄請見 Google 試算表「' + reservationSheet.getName() + '」與 Google 日曆。');

    MailApp.sendEmail({
      to: email,
      subject: '【失物招領處】今日（' + todayYmd + '）預約領取提醒（共 ' + list.length + ' 件）',
      body: lines.join('\\n')
    });

    list.forEach(function(entry) {
      reservationSheet.getRange(entry.rowNumber, 9).setValue('已通知（' + nowStamp + '）');
      totalNotified++;
    });
  });

  return {
    ok: true,
    handled: true,
    action: 'trigger_morning_reminder',
    version: '2.6',
    mode: 'today',
    emailSent: totalNotified > 0,
    notifiedCount: totalNotified,
    targetEmail: emails.length > 0 ? emails.join(', ') : defaultEmail,
    message: totalNotified > 0
      ? ('已寄出今日（' + todayYmd + '）08:00 正式通知信，共 ' + totalNotified + ' 筆並已標記為已通知。')
      : ('今日（' + todayYmd + '）目前沒有尚未通知的預約項目（如需立即測試寄信，請點選「手動模擬 08:00 通知」）。')
  };
}

/**
 * 每日早上 08:00（台灣時間）自動排程函式
 */
function sendMorningPickupReminders() {
  var res = runMorningPickupReminders_({ mode: 'today' });
  Logger.log(JSON.stringify(res));
}

/**
 * 測試專用：可直接在 Apps Script 編輯器點「執行」，立即寄出一封 08:00 測試通知信給老師！
 */
function testMorningReminderNow() {
  var res = runMorningPickupReminders_({ mode: 'test-upcoming', manual: true });
  Logger.log(JSON.stringify(res));
  return res;
}

function ensureMorningReminderTrigger_() {
  try {
    if (hasMorningReminderTrigger_()) return true;
    ScriptApp.newTrigger('sendMorningPickupReminders')
      .timeBased()
      .everyDays(1)
      .atHour(8)
      .nearMinute(0)
      .inTimezone('Asia/Taipei')
      .create();
    return true;
  } catch (e) {
    Logger.log('建立每日 08:00 觸發器失敗：' + e);
    return false;
  }
}

function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.payload) {
      return jsonOut_(handleAction_(extractPayload_(e)));
    }
    var cache = CacheService.getScriptCache();
    var cached = cache.get(CACHE_KEY_ITEMS);
    if (cached) {
      return ContentService
        .createTextOutput(cached)
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = getTargetSpreadsheet_();
    var sheet = ss.getSheets()[0];
    var reservationSheet = getReservationSheet_(ss);
    var rows = sheet.getDataRange().getValues();
    var headers = rows.shift() || [];
    var items = rows
      .filter(function(r) { return r[0]; })
      .map(function(r) {
        var obj = {};
        headers.forEach(function(h, idx) {
          var v = r[idx];
          obj[String(h).trim()] = (v && typeof v === 'object') ? '' : v;
        });
        return obj;
      });
    var responseJson = JSON.stringify({
      ok: true,
      version: '2.7',
      sheetName: sheet.getName(),
      reservationSheetName: reservationSheet.getName(),
      items: items
    });
    if (responseJson.length < 95000) {
      cache.put(CACHE_KEY_ITEMS, responseJson, CACHE_TTL_SECONDS);
    }
    return ContentService
      .createTextOutput(responseJson)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    return jsonOut_(handleAction_(extractPayload_(e)));
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * 首次部署或升級 v2.7 前請點上方「執行」跑一次此函式：
 * 一次完成「試算表讀寫（含失物命名回寫）+ Google 日曆建立行程 + 老師與學生校園信箱即時通知 + 每日 08:00 提醒排程」授權！
 */
function authorizeAllPermissions() {
  var ss = getTargetSpreadsheet_();
  var sheet1 = ss.getSheets()[0];
  var sheet2 = getReservationSheet_(ss);
  var cal = getTargetCalendar_();
  var quota = MailApp.getRemainingDailyQuota();
  var triggerOk = ensureMorningReminderTrigger_();
  Logger.log(
    'v2.7 授權成功！物品表：' + sheet1.getName() +
    '（' + sheet1.getLastRow() + ' 列）、預約表：' + sheet2.getName() +
    '（' + sheet2.getLastRow() + ' 列）、日曆：' + cal.getName() +
    '、大下課時段：09:45–10:05 / 14:50–15:05' +
    '、今日剩餘寄信額度：' + quota +
    '、每日 08:00 老師提醒觸發器：' + (triggerOk ? '已啟用' : '請手動新增')
  );
}`;
