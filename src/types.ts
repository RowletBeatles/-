export type DelistMode = 'manual' | 'scheduled' | 'on-reservation';

export interface ItemDelistState {
  /** Whether the item was explicitly delisted via 一鍵下架 */
  manualDelisted?: boolean;
  /** Optional custom scheduled delist date/time (YYYY-MM-DD or ISO) for this item */
  scheduledDelistAt?: string;
  /** Timestamp when item was manually delisted or last updated */
  delistedAt?: string;
  /** Optional admin note explaining why it was delisted */
  delistReason?: string;
}

export type ReservationDelistTiming = 'immediate' | 'after-pickup';

export interface DelistPolicyConfig {
  /** Enable automatic scheduled delisting by retention days */
  scheduledEnabled: boolean;
  /** Number of days before an item auto-delists from the default catalog */
  scheduledDays: number;
  /** Enable automatic delisting when an item is reserved */
  reservationDelistEnabled: boolean;
  /** Whether reservation delisting happens immediately on booking or after pickup time passes */
  reservationDelistTiming: ReservationDelistTiming;
}

export interface LostItem {
  id: string; // Format: #1-1-1 (or custom sheet ID)
  name: string;
  mainCategoryCode: number;
  subCategoryCode: number;
  itemSeq: number;
  mainCategory: string;
  subCategory: string;
  imageUrl?: string;
  notes?: string;
  /** Any extra custom columns preserved from an uploaded Excel/CSV file (e.g. 拾獲地點、拾獲日期) */
  extraColumns?: Record<string, string>;
  /** ISO date when the item was first listed in the system (used for 定期下架) */
  listedAt?: string;
  updatedAt?: string;
  isTestData?: boolean;
  /** Optional item-level delisting metadata */
  delist?: ItemDelistState;
}

export interface EffectiveDelistStatus {
  delisted: boolean;
  mode?: DelistMode;
  reason?: string;
  effectiveAt?: string;
}

export interface CategoryDefinition {
  code: number;
  mainCategory: string;
  subCategories: {
    code: number;
    label: string;
  }[];
  note?: string;
}

export interface SearchFilterCriteria {
  mainCategory: string;
  subCategory: string;
  keyword: string;
}

export interface SearchLogEntry {
  id: string;
  timestamp: string;
  source: 'filter' | 'ai' | 'view' | 'reservation';
  mainCategory: string;
  subCategory: string;
  keyword: string;
  resultCount: number;
}

export interface BradyHistoryEntry {
  id: string;
  timestamp: string;
  query: string;
  reply: string;
  matchedIds: string[];
  isSensitive: boolean;
  imagePreview?: string;
  isError?: boolean;
}

export interface ExcelLinkMeta {
  fileName?: string;
  sheetName?: string;
  originalHeaders: string[];
  lastUploadedAt?: string | null;
  lastExportedAt?: string | null;
}

export type PickupSlot = '上午大下課' | '下午大下課';

export interface UnavailableDateRule {
  /** Inclusive start date (YYYY-MM-DD, Asia/Taipei) */
  start: string;
  /** Inclusive end date (YYYY-MM-DD, Asia/Taipei) */
  end: string;
  /** Original cell text from Google Sheets 「可預約時間」 */
  raw: string;
  /** Optional note/reason from column B */
  note?: string;
}

export interface ReservationEntry {
  id: string;
  itemId: string;
  itemName: string;
  mainCategory: string;
  subCategory: string;
  studentName: string;
  studentId: string;
  /** Verified campus email derived from studentId: <ls|lj><5 digits>@stu.kcislk.ntpc.edu.tw */
  studentEmail?: string;
  emailVerified?: boolean;
  pickupDate: string; // YYYY-MM-DD
  pickupSlot: PickupSlot;
  pickupTimeLabel: string; // e.g. 2026-12-23 上午大下課
  teacherEmail: string;
  createdAt: string;
  syncStatus: 'synced' | 'sheet-only' | 'pending';
  syncMessage?: string;
  /** Whether a Google Calendar event was created by Apps Script */
  calendarSynced?: boolean;
  calendarEventId?: string;
  /** Whether the 08:00 AM pickup-day teacher reminder is scheduled */
  reminderScheduled?: boolean;
  reminderStatusText?: string;
  /** Lifecycle status managed by admin actions (defaults to 'active') */
  status?: 'active' | 'withdrawn' | 'completed';
  withdrawnAt?: string;
  completedAt?: string;
}

export interface SheetsConfig {
  csvUrl: string;
  appsScriptUrl: string;
  teacherEmail?: string;
  lastSyncedAt: string | null;
  lastWriteBackAt?: string | null;
  sourceMode: 'test-data' | 'google-sheet' | 'uploaded-excel' | 'uploaded-csv';
  autoSyncOnLoad?: boolean;
  autoWriteBackBD?: boolean;
  excelMeta?: ExcelLinkMeta;
  /** Synced blocked dates/ranges from Google Sheets 「可預約時間」/「可預約時間表」 */
  unavailableRules?: UnavailableDateRule[];
  unavailableSheetName?: string;
}
