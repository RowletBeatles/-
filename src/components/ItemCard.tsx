import { useEffect, useState } from 'react';
import type { EffectiveDelistStatus, LostItem } from '../types';
import {
  formatLocalizedItemName,
  translateMainCategory,
  translateSubCategory,
} from '../utils/i18n';
import { resolveItemDisplayName } from '../utils/lostFoundLogic';
import { useI18n } from './I18nContext';
import { ItemIllustration } from './ItemIllustration';

interface ItemCardProps {
  item: LostItem;
  isHighlighted?: boolean;
  delistStatus?: EffectiveDelistStatus;
  reservationCount?: number;
  onSelect: (item: LostItem) => void;
}

/**
 * Maps KCIS main category codes onto the official Kang Chiao palette
 * (Primary Purple #69056E, Secondary Teal #00868B, Academic Navy #151C50, Burgundy #800D40).
 */
function getCategoryAccentBar(code: number): string {
  switch (code) {
    case 1:
      return 'from-[#800D40] via-[#69056E] to-[#D4AF37]'; // 貴重物品: Burgundy -> Purple -> Gold
    case 2:
      return 'from-[#00868B] to-[#151C50]'; // 日常用品: Teal -> Academic Navy
    case 3:
      return 'from-[#151C50] to-[#00868B]'; // 電子用品: Academic Navy -> Teal
    case 4:
      return 'from-[#69056E] to-[#151C50]'; // 學業用品: Purple -> Academic Navy
    case 5:
      return 'from-[#69056E] to-[#800D40]'; // 衣物: Purple -> Burgundy
    case 6:
      return 'from-[#00868B] to-[#69056E]'; // 泳池物品: Teal -> Purple
    default:
      return 'from-[#69056E] to-[#00868B]';
  }
}

/**
 * Kang Chiao International School styled lost-item card:
 * Pure white surface, consistent rounded corners, soft shadow, KCIS Purple/Teal/Navy accents,
 * and delicate Ornamental Gold (#D4AF37) border accent on valuable or AI-highlighted cards.
 */
export function ItemCard({
  item,
  isHighlighted = false,
  delistStatus,
  reservationCount = 0,
  onSelect,
}: ItemCardProps) {
  const { lang, tx } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item.imageUrl]);

  const isDelisted = Boolean(delistStatus?.delisted);
  const isValuable = item.mainCategoryCode === 1 || item.mainCategory === '貴重物品';
  const accentGradient = getCategoryAccentBar(item.mainCategoryCode);
  const displayName = formatLocalizedItemName(resolveItemDisplayName(item), lang);
  const displayMain = translateMainCategory(item.mainCategory, lang);
  const displaySub = translateSubCategory(item.subCategory, lang);

  return (
    <button
      type="button"
      id={`item-card-${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}`}
      onClick={() => onSelect(item)}
      className={`kcis-card-interactive group relative flex w-full flex-col overflow-hidden rounded-xl border bg-white text-left shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#69056E] ${
        isHighlighted
          ? 'border-[#D4AF37] ring-2 ring-[#69056E]/35 shadow-md'
          : isDelisted
            ? 'border-[#E2DFEB] bg-[#F8F7FA] opacity-90 hover:border-[#69056E]/50'
            : isValuable
              ? 'border-[#D4AF37]/80 hover:border-[#69056E]'
              : 'border-[#E2DFEB] hover:border-[#00868B]/70'
      }`}
    >
      {/* Official KCIS top category stripe */}
      <div
        aria-hidden="true"
        className={`h-1.5 w-full bg-gradient-to-r transition-opacity duration-200 ${accentGradient}`}
      />

      {/* Very faint brand wash on hover */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#69056E]/[0.03] via-transparent to-[#00868B]/[0.04] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />

      <div className="relative z-10 flex w-full flex-1 items-stretch justify-between gap-3 p-4 sm:gap-4 sm:p-5">
        {/* Left text column */}
        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div>
            <h3 className="text-lg font-bold leading-snug text-[#151C50] transition-colors duration-200 group-hover:text-[#69056E] sm:text-xl">
              {displayName}
            </h3>

            <dl className="mt-3 space-y-1.5 text-[13px] text-[#575C74] sm:text-sm">
              <div className="flex items-baseline gap-1">
                <dt className="shrink-0 text-[#6F748C]">{tx('總分類：', 'Category:')}</dt>
                <dd
                  className={`truncate font-semibold ${
                    isValuable ? 'text-[#800D40]' : 'text-[#151C50]'
                  }`}
                >
                  {displayMain}
                </dd>
              </div>
              <div className="flex items-baseline gap-1">
                <dt className="shrink-0 text-[#6F748C]">{tx('細分類：', 'Subcategory:')}</dt>
                <dd className="truncate text-[#202331]">{displaySub}</dd>
              </div>
              <div className="flex items-baseline gap-1">
                <dt className="shrink-0 text-[#6F748C]">{tx('編號：', 'Code:')}</dt>
                <dd className="font-mono font-bold tabular-nums text-[#00868B]">
                  {item.id}
                </dd>
              </div>
            </dl>

            {(isDelisted || reservationCount > 0) && (
              <p className="mt-2 truncate text-xs font-semibold text-[#69056E]">
                {isDelisted
                  ? tx(
                      `已下架（搜尋查閱）· ${delistStatus?.reason || '已從列表移除'}`,
                      'Delisted (Visible via Search)'
                    )
                  : tx(
                      `已預約領取（${reservationCount} 筆）`,
                      `Reserved (${reservationCount})`
                    )}
              </p>
            )}
          </div>

          <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#00868B] transition-colors duration-200 group-hover:text-[#69056E]">
            <span className="group-hover:underline">
              {tx('放大檢視與預約', 'View & Reserve')}
            </span>
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-200 ease-out group-hover:translate-x-1"
            >
              →
            </span>
          </span>
        </div>

        {/* Right soft KCIS neutral-purple-teal image frame */}
        <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E2DFEB] bg-gradient-to-br from-[#F6EDF7] via-[#F8F7FA] to-[#E6F4F4] p-2 transition-colors duration-200 group-hover:border-[#00868B]/35 sm:h-36 sm:w-36 md:h-32 md:w-32 xl:h-40 xl:w-40">
          {item.imageUrl && !imgFailed ? (
            <img
              src={item.imageUrl}
              alt={`${displayName} (${item.id})`}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-contain transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105"
            />
          ) : (
            <ItemIllustration kind="generic" label={displayName} />
          )}
        </div>
      </div>
    </button>
  );
}
