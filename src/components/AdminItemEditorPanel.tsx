import { useMemo, useState, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_DEFINITIONS, decodeItemCode } from '../data/categories';
import type { LostItem } from '../types';
import { suggestNextItemCode } from '../utils/analyticsLogic';
import {
  deriveDefaultItemName,
  resolveItemDisplayName,
  sanitizeLostItemName,
} from '../utils/lostFoundLogic';
import { translateMainCategory, translateSubCategory } from '../utils/i18n';
import { useI18n } from './I18nContext';

interface AdminItemEditorPanelProps {
  items: LostItem[];
  appsScriptConnected: boolean;
  onUpsertItem: (item: LostItem, syncToSheet: boolean) => Promise<void>;
  onRenameItem?: (
    item: LostItem,
    newName: string
  ) => Promise<{ sheetUpdated: boolean; message: string }>;
  onDeleteItem?: (itemId: string) => Promise<void>;
}

const MAX_UPLOAD_DIMENSION = 640;
const MAX_DATA_URL_LENGTH = 220_000;

async function compressPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('無法讀取圖片檔案'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('圖片內容為空'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('不支援此圖片格式，請改用 JPG / PNG / WebP'));
      img.onload = () => {
        const scale = Math.min(
          1,
          MAX_UPLOAD_DIMENSION / Math.max(img.width || 1, img.height || 1)
        );
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('瀏覽器不支援圖片壓縮'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > MAX_DATA_URL_LENGTH) {
          reject(new Error('圖片檔案過大，請改用解析度較小的照片。'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function AdminItemEditorPanel({
  items,
  appsScriptConnected,
  onUpsertItem,
  onRenameItem,
  onDeleteItem,
}: AdminItemEditorPanelProps) {
  const { lang, tx } = useI18n();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mainCode, setMainCode] = useState<number>(1);
  const [subCode, setSubCode] = useState<number>(1);
  const [customCode, setCustomCode] = useState<string>('');
  const [itemName, setItemName] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [syncToSheet, setSyncToSheet] = useState<boolean>(appsScriptConnected);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [renamingBusy, setRenamingBusy] = useState(false);
  const [renameFeedback, setRenameFeedback] = useState<{
    kind: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const selectedMainDef = useMemo(
    () => CATEGORY_DEFINITIONS.find((c) => c.code === mainCode) ?? CATEGORY_DEFINITIONS[0],
    [mainCode]
  );

  const suggested = useMemo(
    () => suggestNextItemCode(items, mainCode, subCode),
    [items, mainCode, subCode]
  );

  const selectedSubDef = useMemo(
    () =>
      selectedMainDef.subCategories.find((s) => s.code === subCode) ??
      selectedMainDef.subCategories[0],
    [selectedMainDef, subCode]
  );

  const defaultSuggestedName = useMemo(
    () =>
      deriveDefaultItemName(
        selectedMainDef.mainCategory,
        selectedSubDef?.label || '',
        suggested.code
      ),
    [selectedMainDef.mainCategory, selectedSubDef?.label, suggested.code]
  );

  const effectiveCode = editingId || (customCode.trim() || suggested.code);

  const resetForm = () => {
    setEditingId(null);
    setMainCode(1);
    setSubCode(1);
    setCustomCode('');
    setItemName('');
    setNotes('');
    setImageUrl('');
    setFeedback(null);
  };

  const handleLoadItemForEdit = (item: LostItem) => {
    setEditingId(item.id);
    setMainCode(item.mainCategoryCode || 1);
    setSubCode(item.subCategoryCode || 1);
    setCustomCode(item.id);
    setItemName(item.name || '');
    setNotes(item.notes || '');
    setImageUrl(item.imageUrl || '');
    setFeedback(null);
  };

  const handlePhotoSelected = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({
        kind: 'error',
        text: tx('請選擇圖片檔案（JPG、PNG、WebP）', 'Please choose an image file (JPG, PNG, WebP).'),
      });
      return;
    }
    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setImageUrl(compressed);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : tx('圖片處理失敗', 'Failed to process photo.'),
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const decoded = decodeItemCode(effectiveCode);
    if (!decoded) {
      setFeedback({
        kind: 'error',
        text: tx(
          '編號格式必須為 #總分類-細分類-序號（例如 #2-1-3）。',
          'Code must follow #Main-Sub-Seq format (e.g. #2-1-3).'
        ),
      });
      return;
    }

    const existing = items.find((it) => it.id === decoded.normalizedId);
    const nowIso = new Date().toISOString();
    const nextItem: LostItem = {
      ...(existing ?? {}),
      id: decoded.normalizedId,
      name:
        sanitizeLostItemName(itemName) ||
        (existing ? resolveItemDisplayName(existing) : '') ||
        deriveDefaultItemName(decoded.mainCategory, decoded.subCategory, decoded.normalizedId),
      mainCategoryCode: decoded.mainCategoryCode,
      subCategoryCode: decoded.subCategoryCode,
      itemSeq: decoded.itemSeq,
      mainCategory: decoded.mainCategory,
      subCategory: decoded.subCategory,
      notes: notes.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      listedAt: existing?.listedAt || nowIso,
      updatedAt: nowIso,
    };

    setSaving(true);
    try {
      await onUpsertItem(nextItem, syncToSheet && appsScriptConnected);
      setFeedback({
        kind: 'success',
        text: editingId
          ? tx(
              `已更新 ${nextItem.id} 並同步至雲端資料庫。`,
              `Updated ${nextItem.id} and synced to cloud.`
            )
          : tx(
              `已新增 ${nextItem.id} 並上架至失物列表與雲端資料庫。`,
              `Added ${nextItem.id} and published to catalog & cloud.`
            ),
      });
      if (!editingId) {
        setCustomCode('');
        setItemName('');
        setNotes('');
        setImageUrl('');
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : tx('儲存失敗，請稍後再試。', 'Save failed.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const startInlineRename = (item: LostItem) => {
    setRenamingId(item.id);
    setRenameDraft(resolveItemDisplayName(item));
    setRenameFeedback(null);
  };

  const cancelInlineRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };

  const submitInlineRename = async (item: LostItem) => {
    const clean = sanitizeLostItemName(renameDraft);
    if (!clean) {
      setRenameFeedback({
        kind: 'error',
        text: tx('請輸入有效的失物名稱（1～80 字）。', 'Please enter a valid item name (1–80 chars).'),
      });
      return;
    }
    setRenamingBusy(true);
    setRenameFeedback(null);
    try {
      if (onRenameItem) {
        const res = await onRenameItem(item, clean);
        setRenameFeedback({
          kind: res.sheetUpdated ? 'success' : 'info',
          text: res.message,
        });
      } else {
        await onUpsertItem({ ...item, name: clean, updatedAt: new Date().toISOString() }, appsScriptConnected);
        setRenameFeedback({
          kind: 'success',
          text: tx(`已將 ${item.id} 命名為「${clean}」。`, `Renamed ${item.id} to "${clean}".`),
        });
      }
      if (editingId === item.id) {
        setItemName(clean);
      }
      setRenamingId(null);
      setRenameDraft('');
    } catch (err) {
      setRenameFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : tx('命名回寫失敗，請稍後再試。', 'Failed to rename item.'),
      });
    } finally {
      setRenamingBusy(false);
    }
  };

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.id.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.mainCategory.toLowerCase().includes(q) ||
        it.subCategory.toLowerCase().includes(q) ||
        (it.notes || '').toLowerCase().includes(q)
    );
  }, [items, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Add / Edit Item Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-[#D6D1E4] bg-[#F8F7FA] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFEB] pb-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#151C50]">
              {editingId ? (
                <Edit3 className="h-4 w-4 text-[#69056E]" />
              ) : (
                <Plus className="h-4 w-4 text-[#00868B]" />
              )}
              <span>
                {editingId
                  ? tx(`編輯遺失物：${editingId}`, `Edit Lost Item: ${editingId}`)
                  : tx('後台直接新增遺失物與拍照上傳', 'Add Lost Item & Upload Photo Directly')}
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-[#575C74]">
              {tx(
                '無需先打開 Google Sheets，直接在網頁完成編號、分類、備註與照片上傳，並自動同步至雲端資料庫。',
                'Create or update items and upload compressed photos directly from the Admin Portal with instant Firestore sync.'
              )}
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D1E4] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:text-[#69056E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{tx('切換回新增模式', 'Switch to Add Mode')}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="admin-item-main-cat"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('總分類', 'Main Category')}
            </label>
            <select
              id="admin-item-main-cat"
              value={mainCode}
              disabled={Boolean(editingId)}
              onChange={(e) => {
                const nextMain = Number(e.target.value);
                setMainCode(nextMain);
                setSubCode(1);
                setCustomCode('');
              }}
              className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20 disabled:bg-[#EFEEF4]"
            >
              {CATEGORY_DEFINITIONS.map((cat) => (
                <option key={cat.code} value={cat.code}>
                  {cat.code}. {translateMainCategory(cat.mainCategory, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="admin-item-sub-cat"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('細分類', 'Subcategory')}
            </label>
            <select
              id="admin-item-sub-cat"
              value={subCode}
              disabled={Boolean(editingId)}
              onChange={(e) => {
                setSubCode(Number(e.target.value));
                setCustomCode('');
              }}
              className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20 disabled:bg-[#EFEEF4]"
            >
              {selectedMainDef.subCategories.map((sub) => (
                <option key={sub.code} value={sub.code}>
                  {sub.code}. {translateSubCategory(sub.label, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="admin-item-code"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('物品編號（自動建議下一號）', 'Item Code (Auto-Suggested)')}
            </label>
            <input
              id="admin-item-code"
              type="text"
              value={editingId ? editingId : customCode || suggested.code}
              disabled={Boolean(editingId)}
              onChange={(e) => setCustomCode(e.target.value)}
              placeholder={suggested.code}
              className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 font-mono text-sm font-semibold text-[#00868B] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20 disabled:bg-[#EFEEF4]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="admin-item-name"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx(
                '失物名稱（選填，將自動回寫至 Google Sheets「物品名稱」欄）',
                'Item Name (Optional · Auto-writes to Google Sheets "物品名稱" column)'
              )}
            </label>
            <input
              id="admin-item-name"
              type="text"
              maxLength={80}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={tx(
                `預設：${defaultSuggestedName}（可自由修改，例如：高一藍繩${defaultSuggestedName}）`,
                `Default: ${defaultSuggestedName} (or enter a custom name)`
              )}
              className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>

          <div>
            <label
              htmlFor="admin-item-notes"
              className="mb-1 block text-xs font-semibold text-[#151C50]"
            >
              {tx('特徵備註／拾獲地點（選填）', 'Features / Found Location (Optional)')}
            </label>
            <input
              id="admin-item-notes"
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tx('例如：圖書館 2F 拾獲，瓶身有貼紙', 'e.g. Found in Library 2F, sticker on cap')}
              className="h-10 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-sm text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
            />
          </div>
        </div>

        {/* Direct Photo Upload / Camera Capture */}
        <div className="rounded-xl border border-[#E2DFEB] bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E2DFEB] bg-[#F8F7FA]">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={effectiveCode}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-[#9FA4B8]" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold text-[#151C50]">
                  {tx('失物照片（自動壓縮優化並同步雲端）', 'Item Photo (Auto-Compressed for Cloud Sync)')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#575C74]">
                  {tx(
                    '支援手機直接拍照或從電腦選擇圖片（自動縮放至 640px 以內以保持載入迅速）。',
                    'Take a photo directly on mobile or upload from desktop (auto-resized under 640px).'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#00868B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#00666A]">
                <Camera className="h-3.5 w-3.5" />
                <span>{uploadingPhoto ? tx('處理中…', 'Processing…') : tx('拍照／上傳照片', 'Take / Upload Photo')}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    void handlePhotoSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D6D1E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:text-[#69056E]">
                <Upload className="h-3.5 w-3.5" />
                <span>{tx('選擇檔案', 'Browse File')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    void handlePhotoSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{tx('移除照片', 'Remove')}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-[#202331]">
            <input
              type="checkbox"
              checked={syncToSheet && appsScriptConnected}
              disabled={!appsScriptConnected}
              onChange={(e) => setSyncToSheet(e.target.checked)}
              className="accent-[#69056E]"
            />
            <span>
              {appsScriptConnected
                ? tx(
                    '同時將編號、分類（A～D 欄）與失物名稱（F 欄）自動回寫至 Google Sheets',
                    'Also write code, categories (Cols A–D) & item name (Col F) to Google Sheets'
                  )
                : tx('尚未設定 Apps Script（僅儲存至網站與 Firestore 雲端）', 'Apps Script not connected (saves to Website & Firestore Cloud)')}
            </span>
          </label>

          <button
            type="submit"
            disabled={saving || uploadingPhoto}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#69056E] px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#4E0352] disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>
              {saving
                ? tx('儲存中…', 'Saving…')
                : editingId
                  ? tx('儲存變更', 'Save Changes')
                  : tx('新增並上架失物', 'Publish Lost Item')}
            </span>
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                : 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </form>

      {/* Existing Items Quick-Edit & Naming List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#151C50]">
              {tx(
                `現有失物目錄快速命名與編輯（${filteredList.length} 件）`,
                `Quick-Rename & Edit Catalog (${filteredList.length})`
              )}
            </h4>
            <p className="mt-0.5 text-[11px] text-[#575C74]">
              {tx(
                '點擊任一失物的「命名」即可直接幫失物取名，並自動同步至雲端與回寫 Google Sheets「物品名稱」欄（保留原圖）。',
                'Click "Rename" on any item to name it with automatic cloud save and Google Sheets write-back.'
              )}
            </p>
          </div>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={tx('搜尋編號、名稱或分類…', 'Filter by code, name, or category…')}
            className="h-9 w-full rounded-lg border border-[#D6D1E4] bg-white px-3 text-xs text-[#202331] focus:border-[#69056E] focus:outline-none sm:w-64"
          />
        </div>

        {renameFeedback && (
          <div
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              renameFeedback.kind === 'success'
                ? 'border-[#B9DCC8] bg-[#EFF8F3] text-[#1F5C3A]'
                : renameFeedback.kind === 'error'
                  ? 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                  : 'border-[#E2DFEB] bg-[#F8F7FA] text-[#575C74]'
            }`}
          >
            {renameFeedback.text}
          </div>
        )}

        {filteredList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#D6D1E4] py-8 text-center text-xs text-[#6F748C]">
            {tx('沒有符合條件的遺失物。', 'No matching items found.')}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filteredList.slice(0, 60).map((it) => {
              const isRenamingThis = renamingId === it.id;
              return (
                <div
                  key={it.id}
                  className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-colors ${
                    editingId === it.id || isRenamingThis
                      ? 'border-[#69056E] bg-[#F6EDF7]'
                      : 'border-[#E2DFEB] bg-white hover:border-[#C7C2DA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#ECE9F2] bg-[#F8F7FA]">
                        {it.imageUrl ? (
                          <img
                            src={it.imageUrl}
                            alt={it.id}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-[#A4A8BC]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-bold text-[#00868B]">
                          {it.id}{' '}
                          <span className="font-sans font-semibold text-[#151C50]">
                            {resolveItemDisplayName(it)}
                          </span>
                        </p>
                        <p className="truncate text-[11px] text-[#575C74]">
                          {translateMainCategory(it.mainCategory, lang)} ·{' '}
                          {translateSubCategory(it.subCategory, lang)}
                        </p>
                        {it.notes && (
                          <p className="truncate text-[11px] text-[#6F748C]">{it.notes}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          isRenamingThis ? cancelInlineRename() : startInlineRename(it)
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors ${
                          isRenamingThis
                            ? 'border-[#00868B] bg-[#00868B] text-white'
                            : 'border-[#B8DCDD] bg-[#E6F4F4] text-[#00666A] hover:border-[#00868B] hover:bg-[#D5ECEC]'
                        }`}
                      >
                        <Tag className="h-3 w-3" />
                        <span>{tx('命名', 'Rename')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadItemForEdit(it)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D6D1E4] bg-white px-2 py-1 text-xs font-semibold text-[#151C50] transition-colors hover:border-[#69056E] hover:text-[#69056E]"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>{tx('編輯', 'Edit')}</span>
                      </button>
                      {onDeleteItem && (
                        <button
                          type="button"
                          onClick={() => void onDeleteItem(it.id)}
                          aria-label={tx(`刪除 ${it.id}`, `Delete ${it.id}`)}
                          className="rounded-lg p-1.5 text-[#800D40] transition-colors hover:bg-[#F9ECF2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isRenamingThis && (
                    <div className="space-y-1.5 border-t border-[#E2D2E8] pt-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={80}
                          autoFocus
                          value={renameDraft}
                          disabled={renamingBusy}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void submitInlineRename(it);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelInlineRename();
                            }
                          }}
                          placeholder={tx(
                            `輸入失物名稱，例如：${deriveDefaultItemName(it.mainCategory, it.subCategory, it.id)}`,
                            'Enter item name (auto-writes to Google Sheets)'
                          )}
                          className="h-8 flex-1 rounded-lg border border-[#C9B7D4] bg-white px-2.5 text-xs text-[#202331] focus:border-[#69056E] focus:outline-none focus:ring-2 focus:ring-[#69056E]/20"
                        />
                        <button
                          type="button"
                          disabled={renamingBusy}
                          onClick={() => void submitInlineRename(it)}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#69056E] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4E0352] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>{renamingBusy ? tx('回寫中…', 'Saving…') : tx('儲存', 'Save')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={renamingBusy}
                          onClick={cancelInlineRename}
                          aria-label={tx('取消命名', 'Cancel rename')}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D6D1E4] bg-white text-[#575C74] transition-colors hover:bg-[#F8F7FA]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#575C74]">
                        <span>{tx('快速套用：', 'Quick fill:')}</span>
                        <button
                          type="button"
                          disabled={renamingBusy}
                          onClick={() =>
                            setRenameDraft(
                              deriveDefaultItemName(it.mainCategory, it.subCategory, it.id)
                            )
                          }
                          className="rounded-md border border-[#D6D1E4] bg-white px-2 py-0.5 font-medium text-[#151C50] transition-colors hover:border-[#00868B] hover:text-[#00868B]"
                        >
                          {deriveDefaultItemName(it.mainCategory, it.subCategory, it.id)}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
