import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  History,
  ImagePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { BradyHistoryEntry, LostItem } from '../types';
import { formatDateTime } from '../utils/lostFoundLogic';
import {
  BeeManagerSvg,
  BradySlothSvg,
  DropletSecretarySvg,
  type BradyHeldProp,
  type DropletHeldProp,
} from './Mascots';
import { useI18n } from './I18nContext';
import { KcisLogo3MinimalistSymbol } from './KcisLogos';
import { InteractiveOrcaWidget } from './KcisMotion';
import { OrcaMascotSvg } from './OrcaMascot';
import type { MascotOutfit } from '../utils/mascotOutfit';

interface AiOfficeSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenMobile: () => void;
  currentSpeech: string;
  currentMatchedIds: string[];
  currentIsSensitive: boolean;
  currentIsError: boolean;
  history: BradyHistoryEntry[];
  onClearHistory: () => void;
  loading: boolean;
  onSendMessage: (
    text: string,
    image?: { base64: string; mimeType: string; previewUrl: string }
  ) => void;
  itemsById: Map<string, LostItem>;
  onJumpToItem: (item: LostItem) => void;
  bradyProp: BradyHeldProp;
  dropletProp: DropletHeldProp;
  mascotOutfit: MascotOutfit;
  isAdmin?: boolean;
}

/**
 * Kang Chiao Purple, White & Blue AI Office Studio:
 * Preserves the full Brady / 小水滴 / 管理員蜜蜂 AI workflow while showcasing
 * the Kang Chiao Orca mascot seamlessly across the stage, header, and floating button.
 */
export function AiOfficeSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenMobile,
  currentSpeech,
  currentMatchedIds,
  currentIsSensitive,
  currentIsError,
  history,
  onClearHistory,
  loading,
  onSendMessage,
  itemsById,
  onJumpToItem,
  bradyProp,
  dropletProp,
  mascotOutfit,
  isAdmin = false,
}: AiOfficeSidebarProps) {
  const { tx } = useI18n();
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const historyVisible = isAdmin && showHistory;
  const [pendingImage, setPendingImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
    name: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !pendingImage) || loading) return;

    onSendMessage(
      trimmed,
      pendingImage
        ? {
            base64: pendingImage.base64,
            mimeType: pendingImage.mimeType,
            previewUrl: pendingImage.previewUrl,
          }
        : undefined
    );
    setInput('');
    setPendingImage(null);
    setShowHistory(false);
  };

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) return;

      // Client-side Canvas compression (max width 800px, JPEG ~0.78) to avoid 3–8MB upload timeouts
      const img = new Image();
      img.onload = () => {
        try {
          const MAX_DIM = 800;
          const scale = Math.min(1, MAX_DIM / Math.max(img.width || 1, img.height || 1));
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const compressed = canvas.toDataURL('image/jpeg', 0.78);
            setPendingImage({
              base64: compressed,
              mimeType: 'image/jpeg',
              previewUrl: compressed,
              name: file.name,
            });
            return;
          }
        } catch {
          // Fallback to original data URL if canvas is unavailable
        }
        setPendingImage({
          base64: rawDataUrl,
          mimeType: file.type,
          previewUrl: rawDataUrl,
          name: file.name,
        });
      };
      img.onerror = () => {
        setPendingImage({
          base64: rawDataUrl,
          mimeType: file.type,
          previewUrl: rawDataUrl,
          name: file.name,
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const officeInner = (
    <div className="relative flex h-full flex-col bg-gradient-to-b from-[#F8F7FA] via-[#F4EEF6] to-[#E8F4F4] text-[#202331]">
      {/* Academic Deep Navy (#151C50) Header with Logo 3 Minimalist Symbol */}
      <div className="kcis-navy-bar relative flex items-center justify-between gap-2 px-4 py-3 text-white">
        <button
          type="button"
          onClick={() => {
            if (mobileOpen) {
              onCloseMobile();
            } else {
              onToggleCollapse();
            }
          }}
          className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAD17C]"
        >
          <span>{tx('縮小', 'Hide')}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <div className="flex items-center gap-2">
          <KcisLogo3MinimalistSymbol interactive className="h-8 w-8 shrink-0" />
          <h2 className="whitespace-nowrap font-display text-lg font-bold tracking-tight text-white sm:text-xl">
            {tx('AI 辦公室', 'AI Office')}
          </h2>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => setShowHistory((h) => !h)}
            aria-pressed={historyVisible}
            className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EAD17C] ${
              historyVisible
                ? 'bg-[#00868B] text-white shadow-xs'
                : 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>{tx('歷史', 'History')}</span>
            {history.length > 0 && !historyVisible && (
              <span className="font-mono text-[10px] text-[#EAD17C]">
                {history.length}
              </span>
            )}
          </button>
        ) : (
          <div className="w-[56px] shrink-0" aria-hidden="true" />
        )}
      </div>
      {/* Ornamental Gold hairline */}
      <div aria-hidden="true" className="kcis-gold-rule h-[2px] w-full shrink-0" />

      {/* Inner Padded Studio & Command Area */}
      <div className="relative flex min-h-0 flex-1 flex-col px-5 pt-3 pb-5">
        {/* Subtle 4% Logo 3 minimalist watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-8 opacity-[0.04]"
        >
          <KcisLogo3MinimalistSymbol className="h-44 w-44" decorative />
        </div>

        {/* Main Content: KCIS Mascot Stage OR Admin-Only Dialogue History Drawer */}
        {historyVisible ? (
          <div
            key="office-history"
            className="kcis-tab-panel office-scroll relative z-10 mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 pb-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#151C50]">
                {tx(`歷史對話紀錄（${history.length}）`, `Chat History (${history.length})`)}
              </h3>
              <div className="flex items-center gap-2">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#800D40] hover:bg-[#F9ECF2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{tx('清除', 'Clear')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="rounded px-2 py-1 text-xs font-medium text-[#575C74] hover:bg-white/80"
                >
                  {tx('返回', 'Back')}
                </button>
              </div>
            </div>

            {history.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-xs text-[#575C74]">
                <OrcaMascotSvg variant="swimming" className="mb-3 h-16 w-28" />
                <p className="font-medium text-[#151C50]">
                  {tx('尚無與處長 Brady 的對話紀錄。', 'No conversation history with Director Brady yet.')}
                </p>
                <p className="mt-1">
                  {tx(
                    '在下方指令格提問後，回答會自動記錄於此。',
                    'Ask a question in the box below and replies will be saved here.'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-[#E2DFEB] bg-white/95 p-3 text-xs leading-relaxed shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#6F748C]">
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
                        className="mt-1.5 max-h-24 rounded border border-[#E2DFEB] bg-[#F8F7FA] object-cover"
                      />
                    )}
                    <p className="mt-1 text-[#202331]">{entry.query}</p>

                    <div className="mt-2 border-t border-[#ECE9F2] pt-2">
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
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {entry.matchedIds.map((id) => {
                            const found = itemsById.get(id);
                            if (!found) return null;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => {
                                  onJumpToItem(found);
                                  onCloseMobile();
                                }}
                                className="rounded-md bg-[#F6EDF7] px-2 py-1 font-mono text-[11px] font-semibold text-[#69056E] hover:bg-[#EBDCF0]"
                              >
                                {found.id}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            key="office-stage"
            className="kcis-tab-panel office-scroll relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto py-3"
          >
            <div className="flex w-full max-w-[340px] flex-col items-center">
              {/* Cloud Thought Bubble */}
              <div
                role="status"
                aria-live="polite"
                className={`relative w-full max-w-[312px] rounded-[24px] border-[1.5px] bg-white px-5 py-3.5 text-center shadow-xs transition-colors ${
                  currentIsError
                    ? 'border-[#DFB7C8] bg-[#F9ECF2] text-[#800D40]'
                    : currentIsSensitive
                      ? 'border-[#D4AF37]/70 bg-[#F6EDF7] text-[#4E0352]'
                      : 'border-[#D6D1E4] text-[#202331]'
                }`}
              >
                <p className="whitespace-pre-wrap text-[14px] font-semibold leading-relaxed sm:text-[15px]">
                  {loading
                    ? tx(
                        '小水滴與康橋虎鯨正在讀取處長的心思…',
                        'Droplet & KCIS Orca are checking with Director Brady…'
                      )
                    : currentSpeech === '今天有要找什麼嗎？'
                      ? tx('今天有要找什麼嗎？', 'Looking for a lost item today?')
                      : currentSpeech}
                </p>

                {!loading && currentMatchedIds.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 border-t border-[#ECE9F2] pt-2.5">
                    {currentMatchedIds.map((id) => {
                      const found = itemsById.get(id);
                      if (!found) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onJumpToItem(found);
                            onCloseMobile();
                          }}
                          className="rounded-lg bg-[#F6EDF7] px-2.5 py-1 text-xs font-semibold text-[#69056E] transition-colors hover:bg-[#EBDCF0]"
                        >
                          {tx(`查看 ${found.id}`, `View ${found.id}`)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cohesive KCIS Mascot Stage */}
              <div className="relative mt-1 h-[326px] w-full max-w-[336px] shrink-0">
                {/* Soft Ambient Stage Halo & Ground Shadow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2 top-6 bottom-[72px] bg-[radial-gradient(ellipse_at_58%_58%,rgba(105,5,110,0.05)_0%,rgba(0,134,139,0.04)_48%,transparent_70%)]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-[86px] left-1/2 h-5 w-[262px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(21,28,80,0.09)_0%,rgba(21,28,80,0.04)_48%,transparent_74%)]"
                />

                {/* Curved 3-dot thought-bubble trail flowing from Brady into the speech bubble */}
                <span
                  aria-hidden="true"
                  className="absolute right-[116px] top-1.5 h-3.5 w-3.5 rounded-full border-[1.5px] border-[#D6D1E4] bg-white shadow-2xs"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-[102px] top-[24px] h-2.5 w-2.5 rounded-full border-[1.5px] border-[#D6D1E4] bg-white"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-[93px] top-[42px] h-2 w-2 rounded-full border-[1.25px] border-[#D6D1E4] bg-white"
                />

                {/* Upper-Left-Center: 管理員蜜蜂 swooping inward toward Brady & bubble */}
                <div className="absolute left-7 top-2.5 flex flex-col items-center">
                  <BeeManagerSvg
                    key={`office-bee-${mascotOutfit}`}
                    className="h-[62px] w-[76px]"
                    facing="right"
                    tiltDeg={7}
                    outfit={mascotOutfit}
                  />
                  <span className="-mt-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                    {tx('管理員蜜蜂', 'Manager Bee')}
                  </span>
                </div>

                {/* Mid-Left Foreground: 秘書小水滴 leaning warmly toward Brady */}
                <div className="absolute bottom-[78px] left-3 flex flex-col items-center">
                  <DropletSecretarySvg
                    key={`office-droplet-${mascotOutfit}`}
                    className="h-[108px] w-[108px]"
                    active={loading}
                    heldProp={dropletProp}
                    tiltDeg={6}
                    outfit={mascotOutfit}
                  />
                  <span className="-mt-1 text-[11px] font-semibold text-[#B91C1C]">
                    {tx('秘書小水滴', 'Secretary Droplet')}
                  </span>
                </div>

                {/* Center-Right Focal Anchor: 處長 Brady lounging cozily */}
                <div className="absolute bottom-[74px] right-3 flex flex-col items-center">
                  <BradySlothSvg
                    key={`office-brady-${mascotOutfit}`}
                    className="h-[180px] w-[176px]"
                    isThinking={loading}
                    heldProp={bradyProp}
                    tiltDeg={-4.5}
                    outfit={mascotOutfit}
                  />
                  <span className="-mt-2 text-xs font-bold text-[#0F7640]">
                    {tx('處長 Brady', 'Director Brady')}
                  </span>
                </div>

                {/* Bottom Official KCIS Ocean Wave Strip featuring Interactive Kang Chiao Orca Mascot */}
                <div className="kcis-orca-wave-band absolute inset-x-0 bottom-0 flex items-center justify-center gap-2.5 rounded-2xl px-3.5 py-1.5 text-white shadow-sm ring-1 ring-[#D4AF37]/50">
                  <InteractiveOrcaWidget
                    variant="swimming"
                    onDark
                    compact
                    className="h-11 w-[78px] shrink-0"
                  />
                  <div className="min-w-0 text-left">
                    <p className="font-display text-xs font-bold tracking-tight text-white">
                      {tx('KCIS Orca 康橋虎鯨', 'KCIS Orca Mascot')}
                    </p>
                    <p className="text-[11px] text-[#E6F4F4]">
                      {tx('點擊打招呼 · 康橋失物協尋夥伴', 'Click to say hi · Campus Search Partner')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Command Box (指令格) */}
        <form onSubmit={handleSubmit} className="relative z-10 shrink-0 pt-2">
          {pendingImage && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#D6D1E4] bg-white p-2 shadow-2xs">
              <img
                src={pendingImage.previewUrl}
                alt={tx('待比對照片預覽', 'Photo preview')}
                className="h-10 w-10 rounded bg-[#F8F7FA] object-contain"
              />
              <span className="min-w-0 flex-1 truncate text-xs text-[#202331]">
                {pendingImage.name}
              </span>
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                aria-label={tx('移除照片', 'Remove photo')}
                className="rounded p-1 text-[#575C74] hover:bg-[#F8F7FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <label htmlFor="brady-command-input" className="sr-only">
            {tx('指令格：向處長 Brady 詢問遺失物', 'Command box: Ask Director Brady about a lost item')}
          </label>
          <div className="flex min-h-[104px] flex-col justify-between overflow-hidden rounded-2xl border border-[#D6D1E4] bg-white shadow-xs focus-within:border-[#69056E] focus-within:ring-2 focus-within:ring-[#69056E]/20">
            <textarea
              id="brady-command-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={tx(
                '指令格（描述遺失物特徵或上傳照片）',
                'Describe your lost item or upload a photo…'
              )}
              className="w-full resize-none bg-transparent px-4 pt-3.5 text-sm font-medium text-[#202331] placeholder-[#7B8098] focus:outline-none sm:text-[15px]"
            />
            <div className="flex items-center justify-between px-3 pb-3">
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    handleFileChange(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-[#00868B] transition-colors hover:bg-[#E6F4F4] hover:text-[#00666A]"
                  aria-label={tx('上傳照片比對特徵', 'Upload photo to match lost items')}
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>{tx('照片比對', 'Photo Match')}</span>
                </button>
              </div>
              <button
                type="submit"
                disabled={loading || (!input.trim() && !pendingImage)}
                className="kcis-btn-primary flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#69056E] px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#4E0352] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span>{loading ? tx('查詢中', 'Searching') : tx('送出', 'Send')}</span>
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar (>= 1024px) */}
      {collapsed ? (
        <div className="fixed bottom-5 right-5 z-30 hidden lg:block">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="kcis-orca-wave-band flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white shadow-lg ring-2 ring-[#D4AF37]/80 transition-all hover:brightness-110"
          >
            <OrcaMascotSvg variant="emblem" className="h-7 w-7" animated={false} />
            <span className="whitespace-nowrap">{tx('開啟 AI 辦公室', 'Open AI Office')}</span>
          </button>
        </div>
      ) : (
        <aside
          aria-label={tx('AI 辦公室', 'AI Office')}
          className="hidden shrink-0 border-l border-[#E2DFEB] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[368px] xl:w-[412px]"
        >
          {officeInner}
        </aside>
      )}

      {/* Mobile & Tablet Floating Trigger Button (< 1024px) */}
      {!mobileOpen && (
        <div className="fixed bottom-4 right-4 z-30 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobile}
            className="kcis-orca-wave-band flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white shadow-lg ring-2 ring-[#D4AF37]/80 active:scale-95"
          >
            <OrcaMascotSvg variant="emblem" className="h-7 w-7" animated={false} />
            <span className="whitespace-nowrap">{tx('AI 辦公室', 'AI Office')}</span>
          </button>
        </div>
      )}

      {/* Mobile & Tablet Responsive Drawer (< 1024px) */}
      {mobileOpen && (
        <div
          className="kcis-modal-backdrop fixed inset-0 z-50 flex justify-end bg-[#151C50]/50 backdrop-blur-[2px] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={tx('AI 辦公室', 'AI Office')}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <div className="kcis-drawer-panel h-full w-full max-w-sm shadow-2xl">
            {officeInner}
          </div>
        </div>
      )}
    </>
  );
}
