import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  Mail,
  ShieldAlert,
  Tag,
  X,
} from 'lucide-react';
import { DEFAULT_TEACHER_EMAIL } from '../data/seedItems';
import type {
  EffectiveDelistStatus,
  LostItem,
  PickupSlot,
  ReservationEntry,
  UnavailableDateRule,
} from '../types';
import {
  formatLocalizedItemName,
  translateMainCategory,
  translatePickupSlot,
  translateSubCategory,
} from '../utils/i18n';
import {
  PICKUP_SLOTS,
  PICKUP_SLOT_TIMES,
  buildGoogleCalendarLink,
  deriveDefaultItemName,
  deriveStudentCampusEmail,
  getFirstAvailableReservationDate,
  getMaxReservationDate,
  getMinReservationDate,
  isActiveReservation,
  resolveItemDisplayName,
  sanitizeLostItemName,
  validateReservationInput,
} from '../utils/lostFoundLogic';
import { useI18n } from './I18nContext';
import { ItemIllustration } from './ItemIllustration';
import { KcisLogo3MinimalistSymbol } from './KcisLogos';
import { OrcaMascotSvg } from './OrcaMascot';
import { PickupDateCalendar } from './PickupDateCalendar';

interface ItemDetailModalProps {
  item: LostItem | null;
  onClose: () => void;
  appsScriptUrl: string;
  sheetUrl?: string;
  teacherEmail?: string;
  unavailableRules?: UnavailableDateRule[];
  delistStatus?: EffectiveDelistStatus;
  existingReservations?: ReservationEntry[];
  onReservationCreated: (entry: ReservationEntry) => void;
  onOpenSheetsSettings?: () => void;
  canRename?: boolean;
  onRenameItem?: (
    item: LostItem,
    newName: string
  ) => Promise<{ sheetUpdated: boolean; message: string }>;
}

export function ItemDetailModal({
  item,
  onClose,
  appsScriptUrl,
  sheetUrl,
  teacherEmail = DEFAULT_TEACHER_EMAIL,
  unavailableRules = [],
  delistStatus,
  existingReservations = [],
  onReservationCreated,
  onOpenSheetsSettings,
  canRename = false,
  onRenameItem,
}: ItemDetailModalProps) {
  const { lang, tx } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const minDate = useMemo(() => getMinReservationDate(), []);
  const maxDate = useMemo(() => getMaxReservationDate(), []);
  const defaultAvailableDate = useMemo(
    () => getFirstAvailableReservationDate(unavailableRules) ?? '',
    [unavailableRules]
  );

  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');

  const [pickupDate, setPickupDate] = useState(defaultAvailableDate);
  const [pickupSlot, setPickupSlot] = useState<PickupSlot>('上午大下課');
  const [submitting, setSubmitting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameStatus, setRenameStatus] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
    showScriptLink?: boolean;
    calendarLink?: string;
  } | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setFeedback(null);
    setRenaming(false);
    setRenameDraft('');
    setRenameStatus(null);
    setStudentName('');
    setStudentId('');
    setPickupDate(getFirstAvailableReservationDate(unavailableRules) ?? '');
    setPickupSlot('上午大下課');
  }, [item?.id, item?.imageUrl, unavailableRules]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const isValuable = item.mainCategoryCode === 1 || item.mainCategory === '貴重物品';
  const resolvedTeacherEmail = teacherEmail?.trim() || DEFAULT_TEACHER_EMAIL;
  const resolvedZhName = resolveItemDisplayName(item);
  const defaultCategoryName = deriveDefaultItemName(item.mainCategory, item.subCategory, item.id);
  const displayName = formatLocalizedItemName(resolvedZhName, lang);
  const displayMain = translateMainCategory(item.mainCategory, lang);
  const displaySub = translateSubCategory(item.subCategory, lang);
  const derivedStudentEmail = deriveStudentCampusEmail(studentId);
  const hasTypedStudentId = studentId.trim().length > 0;
  const activeReservations = existingReservations.filter(isActiveReservation);

  const handleSaveInlineRename = async () => {
    if (!onRenameItem || renameBusy) return;
    const clean = sanitizeLostItemName(renameDraft);
    if (!clean) {
      setRenameStatus({
        kind: 'error',
        text: tx('請輸入有效的失物名稱（1～80 字）。', 'Please enter a valid item name (1–80 chars).'),
      });
      return;
    }
    setRenameBusy(true);
    setRenameStatus(null);
    try {
      const res = await onRenameItem(item, clean);
      setRenameStatus({
        kind: res.sheetUpdated ? 'success' : 'info',
        text: res.message,
      });
      setRenaming(false);
    } catch (err) {
      setRenameStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : tx('更新失物名稱失敗，請稍後再試。', 'Failed to rename item.'),
      });
    } finally {
      setRenameBusy(false);
    }
  };

  const handleSubmitReservation = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateReservationInput(
      {
        itemId: item.id,
        itemName: item.name,
        mainCategory: item.mainCategory,
        subCategory: item.subCategory,
        studentName,
        studentId,
        pickupDate,
        pickupSlot,
        teacherEmail: resolvedTeacherEmail,
      },
      new Date(),
      unavailableRules
    );

    if (!validation.ok) {
      setFeedback({ kind: 'error', message: validation.error });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    const personalCalLink = buildGoogleCalendarLink({
      itemId: item.id,
      itemName: item.name,
      studentName: validation.data.studentName,
      studentId: validation.data.studentId,
      pickupDate: validation.data.pickupDate,
      pickupSlot: validation.data.pickupSlot,
    });

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          itemName: item.name,
          mainCategory: item.mainCategory,
          subCategory: item.subCategory,
          studentName: validation.data.studentName,
          studentId: validation.data.studentId,
          pickupDate: validation.data.pickupDate,
          pickupSlot: validation.data.pickupSlot,
          teacherEmail: validation.data.teacherEmail,
          appsScriptUrl,
          sheetUrl,
          unavailableRules,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        emailVerified?: boolean;
        studentEmail?: string;
        studentEmailSent?: boolean;
        studentEmailError?: string;
        sheetWritten?: boolean;
        sheetName?: string;
        rowNumber?: number;
        emailSent?: boolean;
        emailError?: string;
        calendarCreated?: boolean;
        calendarEventId?: string;
        calendarError?: string;
        reminderScheduled?: boolean;
        reminderStatusText?: string;
        error?: string;
      };

      const nowIso = new Date().toISOString();

      if (res.ok && data.ok) {
        const calendarSynced = Boolean(data.calendarCreated);
        const reminderScheduled = data.reminderScheduled !== false;
        const fullySynced = data.sheetWritten !== false && calendarSynced && reminderScheduled;
        const syncStatus: ReservationEntry['syncStatus'] = fullySynced
          ? 'synced'
          : 'sheet-only';
        const targetSheetLabel = data.sheetName || '預約紀錄';
        const studentMailTarget = data.studentEmail || validation.data.studentEmail;
        const immediateMailNote = [
          data.studentEmailSent ? `已寄通知信至學生信箱（${studentMailTarget}）` : '',
          data.emailSent ? `已即時通知老師（${validation.data.teacherEmail}）` : '',
        ]
          .filter(Boolean)
          .join('，');
        const reminderNote =
          data.reminderStatusText ||
          `將於 ${validation.data.pickupDate} 早上 08:00 再次提醒老師（${validation.data.teacherEmail}）`;
        const calendarFailDetail = data.calendarError
          ? `Google 日曆寫入失敗（${data.calendarError}）`
          : '目前部署的 Apps Script 仍為舊版或尚未授權日曆權限，請升級 v2.6、執行 authorizeAllPermissions 並以「新版本」重新部署';
        const syncMessage = fullySynced
          ? `已寫入「${targetSheetLabel}」與 Google 日曆${immediateMailNote ? `，${immediateMailNote}` : ''}；${reminderNote}`
          : `已寫入「${targetSheetLabel}」${calendarSynced ? '與 Google 日曆' : `（${calendarFailDetail}）`}；${reminderNote}`;

        onReservationCreated({
          id: `RES-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          itemId: item.id,
          itemName: item.name,
          mainCategory: item.mainCategory,
          subCategory: item.subCategory,
          studentName: validation.data.studentName,
          studentId: validation.data.studentId,
          studentEmail: studentMailTarget,
          emailVerified: true,
          pickupDate: validation.data.pickupDate,
          pickupSlot: validation.data.pickupSlot,
          pickupTimeLabel: validation.data.pickupTimeLabel,
          teacherEmail: validation.data.teacherEmail,
          createdAt: nowIso,
          syncStatus,
          syncMessage,
          calendarSynced,
          calendarEventId: data.calendarEventId,
          reminderScheduled,
          reminderStatusText: reminderNote,
          status: 'active',
        });

        setFeedback({
          kind: fullySynced ? 'success' : 'warning',
          message: fullySynced
            ? `預約成功！已登記「${validation.data.studentName}（${validation.data.studentId}）· ${validation.data.pickupTimeLabel}」至 Google Sheets「${targetSheetLabel}」與 Google 日曆${immediateMailNote ? `，並${immediateMailNote}` : ''}；系統亦將於預約日（${validation.data.pickupDate}）早上 08:00 再次提醒老師。`
            : `已寫入 Google Sheets「${targetSheetLabel}」${immediateMailNote ? `（${immediateMailNote}）` : ''}，${calendarSynced ? '並已建立 Google 日曆行程，但 08:00 每日觸發器尚未啟用' : `但 ${calendarFailDetail}`}。`,
          showScriptLink: !fullySynced || (!data.studentEmailSent && !data.emailSent),
          calendarLink: personalCalLink,
        });
        setStudentName('');
        setStudentId('');
        return;
      }

      if (res.status === 400) {
        setFeedback({
          kind: 'error',
          message:
            data.error ||
            tx('欄位驗證失敗，請重新確認學號與領取日期。', 'Validation failed. Please check your student ID and pickup date.'),
        });
        return;
      }

      const errorDetail =
        data.error ||
        (res.status === 429 || res.status === 503
          ? '目前預約人數較多，請 5 秒後重試。'
          : '無法回寫至 Google Sheets 預約表，請確認 Apps Script 設定。');

      onReservationCreated({
        id: `RES-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        itemId: item.id,
        itemName: item.name,
        mainCategory: item.mainCategory,
        subCategory: item.subCategory,
        studentName: validation.data.studentName,
        studentId: validation.data.studentId,
        studentEmail: validation.data.studentEmail,
        emailVerified: true,
        pickupDate: validation.data.pickupDate,
        pickupSlot: validation.data.pickupSlot,
        pickupTimeLabel: validation.data.pickupTimeLabel,
        teacherEmail: validation.data.teacherEmail,
        createdAt: nowIso,
        syncStatus: 'pending',
        syncMessage: errorDetail,
        calendarSynced: false,
        reminderScheduled: false,
        reminderStatusText: `待補傳後寄送通知與排程 ${validation.data.pickupDate} 08:00 提醒`,
        status: 'active',
      });

      setFeedback({
        kind: 'warning',
        message: `已保存預約紀錄，但回傳 Google Sheets 與寄送通知失敗：${errorDetail}`,
        showScriptLink: true,
        calendarLink: personalCalLink,
      });
    } catch {
      setFeedback({
        kind: 'error',
        message: '網路連線異常或逾時，請稍後幾秒再試一次。',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="kcis-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#151C50]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="kcis-modal-panel relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D6D1E4] bg-white shadow-xl">
        <div className="kcis-navy-bar flex items-center justify-between px-5 py-3.5 text-white sm:px-6">
          <div className="flex items-center gap-2.5 text-sm">
            <KcisLogo3MinimalistSymbol interactive className="h-8 w-8 shrink-0" />
            <OrcaMascotSvg variant="emblem" className="h-6 w-6 shrink-0" animated={false} />
            <span className="font-mono font-bold tabular-nums text-white">
              {item.id}
            </span>
            {delistStatus?.delisted && (
              <>
                <span aria-hidden="true" className="text-[#EAD17C]">
                  ·
                </span>
                <span className="text-xs font-semibold text-[#EAD17C]">
                  {tx('已下架（僅供搜尋查閱）', 'Delisted (Searchable Only)')}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('關閉視窗', 'Close modal')}
            className="rounded-lg p-1.5 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full" />

        <div className="p-5 sm:p-6">
          <div className="flex h-60 w-full items-center justify-center overflow-hidden rounded-xl border border-[#E2DFEB] bg-gradient-to-br from-[#F6EDF7] via-[#F8F7FA] to-[#E6F4F4] p-4 sm:h-68">
            {item.imageUrl && !imgFailed ? (
              <img
                src={item.imageUrl}
                alt={`${displayName} (${item.id})`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <ItemIllustration kind="generic" label={displayName} />
            )}
          </div>

          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="item-detail-title"
                className="text-2xl font-bold tracking-tight text-[#151C50]"
              >
                {displayName}
              </h2>
              {canRename && onRenameItem && !renaming && (
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(resolvedZhName);
                    setRenameStatus(null);
                    setRenaming(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#B8DCDD] bg-[#E6F4F4] px-2.5 py-1 text-xs font-semibold text-[#00666A] transition-colors hover:border-[#00868B] hover:bg-[#D5ECEC]"
                >
                  <Tag className="h-3.5 w-3.5" />
                  <span>{tx('修改名稱', 'Rename')}</span>
                </button>
              )}
            </div>

            {canRename && onRenameItem && renaming && (
              <div className="mt-3 space-y-2 rounded-xl border border-[#D6D1E4] bg-[#F8F7FA] p-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    autoFocus
                    value={renameDraft}
                    disabled={renameBusy}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveInlineRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setRenaming(false);
                      }
                    }}
                    placeholder={tx(
                      `輸入新名稱（例如：${defaultCategoryName}）`,
                      `Enter item name (e.g. ${defaultCategoryName})`
                    )}
                    className="h-9 flex-1 rounded-lg border border-[#C9B7D4] bg-white px-3 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                  />
                  <button
                    type="button"
                    disabled={renameBusy}
                    onClick={() => void handleSaveInlineRename()}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#69056E] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{renameBusy ? tx('儲存中…', 'Saving…') : tx('儲存名稱', 'Save')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={renameBusy}
                    onClick={() => setRenaming(false)}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[#D6D1E4] bg-white px-2.5 text-xs font-semibold text-[#575C74] hover:bg-[#EFEEF4]"
                  >
                    {tx('取消', 'Cancel')}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#575C74]">
                  <span>{tx('快速套用分類名：', 'Quick fill:')}</span>
                  <button
                    type="button"
                    disabled={renameBusy}
                    onClick={() => setRenameDraft(defaultCategoryName)}
                    className="rounded-md border border-[#D6D1E4] bg-white px-2 py-0.5 font-semibold text-[#151C50] transition-colors hover:border-[#00868B] hover:text-[#00868B]"
                  >
                    {defaultCategoryName}
                  </button>
                  <span className="text-[#6F748C]">
                    {tx('（儲存後將自動同步雲端並回寫 Google Sheets）', '(Auto-syncs to cloud & Google Sheets)')}
                  </span>
                </div>
              </div>
            )}

            {renameStatus && (
              <div
                role="status"
                className={`mt-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  renameStatus.kind === 'success'
                    ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                    : renameStatus.kind === 'error'
                      ? 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                      : 'border-[#E2DFEB] bg-[#F8F7FA] text-[#575C74]'
                }`}
              >
                {renameStatus.text}
              </div>
            )}

            <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[#ECE9F2] pt-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-[#6F748C]">{tx('總分類', 'Category')}</dt>
                <dd className="mt-0.5 font-medium text-[#151C50]">
                  {displayMain}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6F748C]">{tx('細分類', 'Subcategory')}</dt>
                <dd className="mt-0.5 font-medium text-[#202331]">
                  {displaySub}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6F748C]">{tx('編號', 'Item Code')}</dt>
                <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#00868B]">
                  {item.id}
                </dd>
              </div>
            </dl>

            {delistStatus?.delisted && (
              <p className="mt-3 text-xs font-medium text-[#69056E]">
                {tx(
                  `下架狀態：${delistStatus.reason || '已從公開列表下架'}（可透過搜尋找到此筆紀錄）`,
                  'Status: Delisted from public catalog (still accessible via search).'
                )}
              </p>
            )}

            {item.notes && (
              <p className="mt-3 text-sm leading-relaxed text-[#575C74]">
                {item.notes}
              </p>
            )}

            {item.extraColumns && Object.keys(item.extraColumns).length > 0 && (
              <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[#ECE9F2] pt-4 text-sm sm:grid-cols-2">
                {Object.entries(item.extraColumns).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-[#6F748C]">{label}</dt>
                    <dd className="mt-0.5 font-medium text-[#202331]">{value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {isValuable && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#D4AF37]/65 bg-[#F9ECF2] px-4 py-3 text-xs leading-relaxed text-[#800D40]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#800D40]" />
                <span>
                  {tx(
                    `此為貴重物品分類，預約後請記下物品編號「${item.id}」並攜帶相關證明前往學務處生輔組現場核對。`,
                    `This is a Valuable item. Please note item code "${item.id}" and bring proof of ownership to the Student Affairs Office for in-person verification.`
                  )}
                </span>
              </div>
            )}

            {/* Reservation Form Section */}
            <section
              aria-labelledby="reservation-form-heading"
              className="mt-6 border-t border-[#E2DFEB] pt-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3
                  id="reservation-form-heading"
                  className="flex items-center gap-1.5 text-base font-bold text-[#151C50]"
                >
                  <Calendar className="h-4 w-4 text-[#69056E]" />
                  <span>{tx('預約領取', 'Reserve Pickup')}</span>
                </h3>
                <span className="flex items-center gap-1 text-xs text-[#575C74]">
                  <Mail className="h-3.5 w-3.5 text-[#00868B]" />
                  <span>
                    {tx('預約後自動寄送校園信箱通知', 'Auto Campus Email Notification')}
                  </span>
                </span>
              </div>

              <p className="mt-1 text-xs leading-relaxed text-[#575C74]">
                {lang === 'en' ? (
                  <>
                    Reserve at least 1 day in advance (weekdays only, up to 2 months ahead:{' '}
                    <span className="font-mono font-semibold tabular-nums text-[#00868B]">
                      {minDate} – {maxDate}
                    </span>
                    ). Enter a valid KCIS student ID (<span className="font-mono font-semibold">lsxxxxx</span> /{' '}
                    <span className="font-mono font-semibold">ljxxxxx</span>); upon submission, an automatic confirmation notice will be sent to{' '}
                    <span className="font-mono font-semibold text-[#151C50]">@stu.kcislk.ntpc.edu.tw</span> and to the Lost &amp; Found teacher.
                  </>
                ) : (
                  <>
                    請至少提前一天預約（僅開放平日，排除週末與不可預約日；最遠可選{' '}
                    <span className="font-mono font-semibold tabular-nums text-[#00868B]">
                      {minDate} ～ {maxDate}
                    </span>
                    ）。請輸入有效康橋學號（<span className="font-mono font-semibold">lsxxxxx</span>／
                    <span className="font-mono font-semibold">ljxxxxx</span>），預約送出後系統會立即寄送預約通知信至{' '}
                    <span className="font-mono font-semibold text-[#151C50]">學號@stu.kcislk.ntpc.edu.tw</span> 並同步通知老師。
                  </>
                )}
              </p>

              {activeReservations.length > 0 && (
                <div className="mt-3 rounded-lg border border-[#E2DFEB] bg-[#F8F7FA] px-3.5 py-2.5 text-xs text-[#575C74]">
                  <p className="font-semibold text-[#151C50]">
                    {tx(
                      `此物品目前已有 ${activeReservations.length} 筆待領取預約：`,
                      `${activeReservations.length} active reservation(s) for this item:`
                    )}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {activeReservations.slice(0, 3).map((r) => (
                      <li key={r.id} className="font-mono text-[11px] tabular-nums">
                        {r.pickupTimeLabel} · {tx('已預約待領取', 'Reserved for pickup')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <form onSubmit={handleSubmitReservation} className="mt-4 space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="res-student-name"
                      className="mb-1 block text-xs font-semibold text-[#151C50]"
                    >
                      {tx('姓名', 'Full Name')} <span className="text-[#800D40]">*</span>
                    </label>
                    <input
                      id="res-student-name"
                      type="text"
                      required
                      maxLength={40}
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder={tx('請輸入真實姓名', 'Enter your full name')}
                      className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-sm text-[#202331] placeholder-[#82879E] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="res-student-id"
                      className="mb-1 block text-xs font-semibold text-[#151C50]"
                    >
                      {tx('康橋學號', 'KCIS Student ID')} <span className="text-[#800D40]">*</span>
                    </label>
                    <input
                      id="res-student-id"
                      type="text"
                      required
                      maxLength={10}
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder={tx('例如：ls12345 或 lj67890', 'e.g. ls12345 or lj67890')}
                      className={`h-10 w-full rounded-lg border bg-white px-3 font-mono text-sm text-[#202331] placeholder-[#82879E] focus:outline-none focus:ring-2 ${
                        hasTypedStudentId && !derivedStudentEmail
                          ? 'border-[#C82852] focus:border-[#C82852] focus:ring-[#C82852]/20'
                          : 'border-[#D6D1E4] focus:border-[#69056E] focus:ring-[#69056E]/20'
                      }`}
                    />
                  </div>
                </div>

                {/* Campus Email Notification Preview Box */}
                <div className="rounded-xl border border-[#DCE8E8] bg-[#F5FAFA] px-3.5 py-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#151C50]">
                    <Mail className="h-3.5 w-3.5 text-[#00868B]" />
                    <span>{tx('學生信箱預約通知', 'Student Campus Email Notification')}</span>
                  </p>
                  {derivedStudentEmail ? (
                    <p className="mt-1 truncate font-mono text-[11px] font-medium text-[#00868B]">
                      {tx('預約成功後將自動寄送通知信至：', 'Confirmation notice will be sent to: ')}
                      {derivedStudentEmail}
                    </p>
                  ) : hasTypedStudentId ? (
                    <p className="mt-1 text-[11px] font-medium text-[#800D40]">
                      {tx(
                        '學號格式須為 ls 或 lj 加上 5 位數字（例如 ls12345、lj67890）才能寄送通知信',
                        'Must be ls or lj followed by exactly 5 digits (e.g. ls12345)'
                      )}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#575C74]">
                      {tx(
                        '輸入 lsxxxxx / ljxxxxx 學號，送出預約後系統會直接寄送領取通知信至你的學校信箱（免輸入驗證碼）。',
                        'Enter your lsxxxxx/ljxxxxx ID—a confirmation email will be sent directly to your campus inbox upon booking.'
                      )}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-[#151C50]">
                      {tx('預約領取日期', 'Pickup Date')}{' '}
                      <span className="text-[#800D40]">*</span>
                      <span className="ml-1.5 font-normal text-[#6F748C]">
                        {tx(
                          '（僅平日開放 · 自動排除週末與不可預約日）',
                          '(Weekdays only · excludes weekends & blocked dates)'
                        )}
                      </span>
                    </span>
                    <PickupDateCalendar
                      value={pickupDate}
                      onChange={setPickupDate}
                      unavailableRules={unavailableRules}
                    />
                  </div>

                  <div>
                    <span className="mb-1 block text-xs font-semibold text-[#151C50]">
                      {tx('領取時段', 'Pickup Time Slot')}{' '}
                      <span className="text-[#800D40]">*</span>
                    </span>
                    <div
                      role="radiogroup"
                      aria-label={tx('預約領取時段', 'Pickup time slot')}
                      className="grid h-11 grid-cols-2 gap-1 rounded-lg bg-[#EFEDF5] p-1"
                    >
                      {PICKUP_SLOTS.map((slot) => {
                        const active = pickupSlot === slot;
                        const times = PICKUP_SLOT_TIMES[slot];
                        return (
                          <button
                            key={slot}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setPickupSlot(slot)}
                            className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-white text-[#69056E] shadow-xs ring-1 ring-[#69056E]/35'
                                : 'text-[#575C74] hover:text-[#151C50]'
                            }`}
                          >
                            <span>{translatePickupSlot(slot, lang)}</span>
                            <span className="font-mono text-[10px] font-normal text-[#6F748C]">
                              {times.start}–{times.end}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {feedback && (
                  <div
                    role="status"
                    className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                      feedback.kind === 'success'
                        ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                        : feedback.kind === 'warning'
                          ? 'border-[#D4AF37]/65 bg-[#F6EDF7] text-[#4E0352]'
                          : 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {feedback.kind === 'success' && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#00868B]" />
                      )}
                      <div className="flex-1">
                        <p className="font-medium">{feedback.message}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {feedback.calendarLink && (
                            <a
                              href={feedback.calendarLink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#00868B] underline hover:text-[#69056E]"
                            >
                              <span>
                                {tx('加入我的 Google 日曆提醒', 'Add to My Google Calendar')}
                              </span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {feedback.showScriptLink && onOpenSheetsSettings && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSheetsSettings();
                              }}
                              className="font-semibold text-[#69056E] underline hover:text-[#4E0352]"
                            >
                              {tx(
                                '前往「Sheets 連動」升級並授權 Apps Script v2.6 →',
                                'Go to Admin Sheets Sync to authorize Apps Script v2.6 →'
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[#D6D1E4] bg-white px-4 py-2 text-xs font-semibold text-[#575C74] transition-colors hover:bg-[#F8F7FA]"
                  >
                    {tx('關閉', 'Close')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#69056E] px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4E0352] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>
                      {submitting
                        ? tx('送出並寄信通知中…', 'Submitting & Notifying…')
                        : tx('確認預約並寄送通知', 'Confirm & Notify')}
                    </span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
