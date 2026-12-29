import type { CategoryDefinition } from '../types.ts';

export const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    code: 1,
    mainCategory: '貴重物品',
    subCategories: [
      { code: 1, label: '（一）學生證' },
      { code: 2, label: '（二）其他重要證件' },
      { code: 3, label: '（三）眼鏡' },
      { code: 4, label: '（四）機械手錶' },
      { code: 5, label: '（五）其他' },
    ],
    note: '＊活動開始前還未登記真正的失物，留下此列供之後使用。',
  },
  {
    code: 2,
    mainCategory: '日常用品',
    subCategories: [
      { code: 1, label: '（一）水壺' },
      { code: 2, label: '（二）包' },
      { code: 3, label: '（三）手提袋' },
      { code: 4, label: '（四）化妝品' },
      { code: 5, label: '（五）其他' },
    ],
  },
  {
    code: 3,
    mainCategory: '電子用品',
    subCategories: [
      { code: 1, label: '（一）電子手錶' },
      { code: 2, label: '（二）手機' },
      { code: 3, label: '（三）平板' },
      { code: 4, label: '（四）電腦' },
      { code: 5, label: '（五）電子筆' },
      { code: 6, label: '（六）耳機' },
      { code: 7, label: '（七）計算機' },
      { code: 8, label: '（八）其他' },
    ],
  },
  {
    code: 4,
    mainCategory: '學業用品',
    subCategories: [
      { code: 1, label: '（一）文具用品' },
      { code: 2, label: '（二）課本、習作' },
      { code: 3, label: '（三）課外讀物' },
      { code: 4, label: '（四）講義' },
      { code: 5, label: '（五）樂器' },
      { code: 6, label: '（六）美勞用品' },
      { code: 7, label: '（七）其他' },
    ],
  },
  {
    code: 5,
    mainCategory: '衣物',
    subCategories: [
      { code: 1, label: '（一）(男)短袖襯衫' },
      { code: 2, label: '（二）(男)夏制服長褲' },
      { code: 3, label: '（三）(男)長袖襯衫' },
      { code: 4, label: '（四）(男)冬制服長褲' },
      { code: 5, label: '（五）(男)西裝外套' },
      { code: 6, label: '（六）(女)短袖襯衫' },
      { code: 7, label: '（七）(女)長袖襯衫' },
      { code: 8, label: '（八）(女)制服短裙' },
      { code: 9, label: '（九）(女)西裝外套' },
      { code: 10, label: '（十）毛衣外套' },
      { code: 11, label: '（十一）毛背心' },
      { code: 12, label: '（十二）領帶' },
      { code: 13, label: '（十三）(男)皮帶' },
      { code: 14, label: '（十四）eVent外套' },
      { code: 15, label: '（十五）eVent紅色外衣' },
      { code: 16, label: '（十六）eVent黑色內裡' },
      { code: 17, label: '（十七）(男)運動短衫' },
      { code: 18, label: '（十八）(男)運動長衫' },
      { code: 19, label: '（十九）(女)運動短衫' },
      { code: 20, label: '（二十）(女)運動長衫' },
      { code: 21, label: '（二十一）運動短褲' },
      { code: 22, label: '（二十二）夏運動長褲無刷毛' },
      { code: 23, label: '（二十三）冬運動長褲' },
      { code: 24, label: '（二十四）運動外套' },
      { code: 25, label: '（二十五）運動帽T' },
      { code: 26, label: '（二十六）厚款短襪' },
      { code: 27, label: '（二十七）厚款短襪(26cm)' },
      { code: 28, label: '（二十八）膝上長襪' },
      { code: 29, label: '（二十九）手環、項鍊等飾品' },
      { code: 30, label: '（三十）畢業紀念衣' },
      { code: 31, label: '（三十一）其他' },
    ],
  },
  {
    code: 6,
    mainCategory: '泳池物品',
    subCategories: [
      { code: 1, label: '（一）蛙鏡' },
      { code: 2, label: '（二）泳衣、泳褲' },
      { code: 3, label: '（三）泳帽' },
      { code: 4, label: '（四）泳袋' },
      { code: 5, label: '（五）其他' },
    ],
  },
];

export const MAIN_CATEGORIES = CATEGORY_DEFINITIONS.map((c) => c.mainCategory);

export function getSubCategories(mainCategory: string): string[] {
  if (!mainCategory || mainCategory === 'all') return [];
  const found = CATEGORY_DEFINITIONS.find((c) => c.mainCategory === mainCategory);
  return found ? found.subCategories.map((s) => s.label) : [];
}

/**
 * Decodes the user's revised numbering convention: `#<mainCode>-<subCode>-<seq>`
 * For example: `#1-1-2` -> 總分類「貴重物品」（1）, 細分類「（一）學生證」（1）, 序號 2
 */
function normalizeCodeChars(input: string): string {
  return input
    .replace(/[＃]/g, '#')
    .replace(/[－–—﹣]/g, '-')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim();
}

export function decodeItemCode(rawId: string): {
  normalizedId: string;
  mainCategoryCode: number;
  subCategoryCode: number;
  itemSeq: number;
  mainCategory: string;
  subCategory: string;
} | null {
  const cleaned = normalizeCodeChars(rawId);
  const match = /^#?\s*(\d+)\s*-\s*(\d+)\s*-\s*(\d+)\s*$/.exec(cleaned);
  if (!match) return null;

  const mainCode = Number.parseInt(match[1], 10);
  const subCode = Number.parseInt(match[2], 10);
  const seq = Number.parseInt(match[3], 10);

  const mainDef = CATEGORY_DEFINITIONS.find((c) => c.code === mainCode);
  const subDef = mainDef?.subCategories.find((s) => s.code === subCode);

  return {
    normalizedId: `#${mainCode}-${subCode}-${seq}`,
    mainCategoryCode: mainCode,
    subCategoryCode: subCode,
    itemSeq: seq,
    mainCategory: mainDef?.mainCategory ?? `未分類（${mainCode}）`,
    subCategory: subDef?.label ?? `未細分（${subCode}）`,
  };
}
