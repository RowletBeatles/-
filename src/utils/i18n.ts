import type { PickupSlot } from '../types.ts';

export type Language = 'zh' | 'en';

export const MAIN_CATEGORY_EN: Record<string, string> = {
  貴重物品: 'Valuables',
  日常用品: 'Daily Essentials',
  電子用品: 'Electronics',
  學業用品: 'Academic Supplies',
  衣物: 'Clothing & Accessories',
  泳池物品: 'Pool & Swim Gear',
};

export const SUB_CATEGORY_EN: Record<string, string> = {
  // 1. Valuables
  '（一）學生證': '(1) Student ID Card',
  '（二）其他重要證件': '(2) Other Important IDs',
  '（三）眼鏡': '(3) Glasses',
  '（四）機械手錶': '(4) Mechanical Watch',
  '（五）其他': '(5) Other',
  // 2. Daily Essentials
  '（一）水壺': '(1) Water Bottle',
  '（二）包': '(2) Bag / Backpack',
  '（三）手提袋': '(3) Tote Bag',
  '（四）化妝品': '(4) Cosmetics',
  // 3. Electronics
  '（一）電子手錶': '(1) Smartwatch',
  '（二）手機': '(2) Mobile Phone',
  '（三）平板': '(3) Tablet',
  '（四）電腦': '(4) Laptop / Computer',
  '（五）電子筆': '(5) Stylus Pen',
  '（六）耳機': '(6) Headphones / Earbuds',
  '（七）計算機': '(7) Calculator',
  '（八）其他': '(8) Other',
  // 4. Academic Supplies
  '（一）文具用品': '(1) Stationery',
  '（二）課本、習作': '(2) Textbooks & Workbooks',
  '（三）課外讀物': '(3) Library / Reading Books',
  '（四）講義': '(4) Handouts & Notes',
  '（五）樂器': '(5) Musical Instrument',
  '（六）美勞用品': '(6) Art Supplies',
  '（七）其他': '(7) Other',
  // 5. Clothing & Accessories (31 official KCIS uniform & PE subcategories)
  '（一）(男)短袖襯衫': '(1) Boys Short-Sleeve Uniform Shirt',
  '（二）(男)夏制服長褲': '(2) Boys Summer Uniform Trousers',
  '（三）(男)長袖襯衫': '(3) Boys Long-Sleeve Uniform Shirt',
  '（四）(男)冬制服長褲': '(4) Boys Winter Uniform Trousers',
  '（五）(男)西裝外套': '(5) Boys Uniform Blazer',
  '（六）(女)短袖襯衫': '(6) Girls Short-Sleeve Uniform Shirt',
  '（七）(女)長袖襯衫': '(7) Girls Long-Sleeve Uniform Shirt',
  '（八）(女)制服短裙': '(8) Girls Uniform Skirt',
  '（九）(女)西裝外套': '(9) Girls Uniform Blazer',
  '（十）毛衣外套': '(10) Knit Cardigan Sweater',
  '（十一）毛背心': '(11) Knit Sweater Vest',
  '（十二）領帶': '(12) Uniform Tie',
  '（十三）(男)皮帶': '(13) Boys Uniform Belt',
  '（十四）eVent外套': '(14) eVent Jacket',
  '（十五）eVent紅色外衣': '(15) eVent Red Outer Shell',
  '（十六）eVent黑色內裡': '(16) eVent Black Inner Fleece',
  '（十七）(男)運動短衫': '(17) Boys Short-Sleeve PE Shirt',
  '（十八）(男)運動長衫': '(18) Boys Long-Sleeve PE Shirt',
  '（十九）(女)運動短衫': '(19) Girls Short-Sleeve PE Shirt',
  '（二十）(女)運動長衫': '(20) Girls Long-Sleeve PE Shirt',
  '（二十一）運動短褲': '(21) PE Shorts',
  '（二十二）夏運動長褲無刷毛': '(22) Summer PE Pants (Unlined)',
  '（二十三）冬運動長褲': '(23) Winter PE Pants',
  '（二十四）運動外套': '(24) PE Jacket',
  '（二十五）運動帽T': '(25) PE Hoodie',
  '（二十六）厚款短襪': '(26) Thick Ankle Socks',
  '（二十七）厚款短襪(26cm)': '(27) Thick Ankle Socks (26cm)',
  '（二十八）膝上長襪': '(28) Knee-High Socks',
  '（二十九）手環、項鍊等飾品': '(29) Bracelets, Necklaces & Accessories',
  '（三十）畢業紀念衣': '(30) Graduation Commemorative Apparel',
  '（三十一）其他': '(31) Other',
  // Legacy clothing labels (for backward compatibility with older stored records)
  '（一）運動紅黑外套': '(1) Red & Black PE Jacket',
  '（二）運動全黑外套': '(2) All-Black PE Jacket',
  '（三）藍色KCIS帽T': '(3) Blue KCIS Hoodie',
  '（四）畢業KCIS帽T': '(4) Graduation KCIS Hoodie',
  '（五）手環、項鍊等飾品': '(5) Bracelets & Necklaces',
  '（六）其他': '(6) Other',
  // 6. Pool & Swim Gear
  '（一）蛙鏡': '(1) Swim Goggles',
  '（二）泳衣、泳褲': '(2) Swimsuit / Trunks',
  '（三）泳帽': '(3) Swim Cap',
  '（四）泳袋': '(4) Swim Bag',
};

export const PICKUP_SLOT_EN: Record<PickupSlot, string> = {
  上午大下課: 'Morning Recess',
  下午大下課: 'Afternoon Recess',
};

export const ORCA_GREETINGS_BY_LANG: Record<Language, readonly string[]> = {
  zh: [
    '歡迎來到康橋！',
    '準備好探索校園了嗎？',
    'Let’s explore Kang Chiao!',
    'Have a great day!',
    '今天也一起加油！',
  ],
  en: [
    'Welcome to Kang Chiao!',
    'Ready to find your lost item?',
    'Let’s explore Kang Chiao!',
    'Have a great day!',
    'KCIS Orca is here to help!',
  ],
};

export function translateMainCategory(category: string, lang: Language): string {
  if (lang === 'zh') return category;
  const mapped = MAIN_CATEGORY_EN[category];
  if (mapped) return mapped;
  const uncatMatch = /^未分類（(\d+)）$/.exec(category);
  if (uncatMatch) return `Uncategorized (${uncatMatch[1]})`;
  return category;
}

export function translateSubCategory(subCategory: string, lang: Language): string {
  if (lang === 'zh') return subCategory;
  const mapped = SUB_CATEGORY_EN[subCategory];
  if (mapped) return mapped;
  const unsubMatch = /^未細分（(\d+)）$/.exec(subCategory);
  if (unsubMatch) return `Unspecified (${unsubMatch[1]})`;
  return subCategory;
}

export function translatePickupSlot(slot: PickupSlot, lang: Language): string {
  if (lang === 'zh') return slot;
  return PICKUP_SLOT_EN[slot] ?? slot;
}

const SUB_CATEGORY_CLEAN_EN: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [zhFull, enFull] of Object.entries(SUB_CATEGORY_EN)) {
    const cleanZh = zhFull
      .replace(/^[（(]\s*[一二三四五六七八九十百零\d]+\s*[）)]\s*/u, '')
      .trim();
    const cleanEn = enFull.replace(/^\(\d+\)\s*/, '').trim();
    if (cleanZh && cleanEn && cleanZh !== '其他' && !(cleanZh in map)) {
      map[cleanZh] = cleanEn;
    }
  }
  return map;
})();

export function formatLocalizedItemName(name: string, lang: Language): string {
  if (lang === 'zh') return name;
  const trimmed = name.trim();
  const autoMatch = /^(?:失物|物品)\s*(\d+)$/.exec(trimmed);
  if (autoMatch) return `Lost Item ${autoMatch[1]}`;
  if (SUB_CATEGORY_CLEAN_EN[trimmed]) {
    return SUB_CATEGORY_CLEAN_EN[trimmed];
  }
  const otherMatch = /^(.+?)（其他）$/.exec(trimmed);
  if (otherMatch && MAIN_CATEGORY_EN[otherMatch[1]]) {
    return `${MAIN_CATEGORY_EN[otherMatch[1]]} (Other)`;
  }
  return name;
}

export function getOrcaGreetings(lang: Language): readonly string[] {
  return ORCA_GREETINGS_BY_LANG[lang];
}

export type AppViewMode = 'user' | 'about' | 'admin';

export function parseInitialViewMode(search: string): AppViewMode {
  try {
    const params = new URLSearchParams(search);
    const mode = params.get('mode');
    if (mode === 'admin') return 'admin';
    if (mode === 'about') return 'about';
    return 'user';
  } catch {
    return 'user';
  }
}

export function normalizeStoredLanguage(raw: string | null | undefined): Language {
  return raw === 'en' ? 'en' : 'zh';
}
