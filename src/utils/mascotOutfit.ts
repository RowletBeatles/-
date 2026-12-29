/**
 * Pure domain helpers for the KCIS Lost & Found Mascot Wardrobe feature.
 *
 * By design, every fresh visit to the site starts in the default `'basic'` outfit
 * (kept strictly in React session memory — never persisted to localStorage) and
 * can only be switched from the User Guide (操作說明) page.
 */

export type MascotOutfit = 'basic' | 'tech' | 'orca-onesie';

export const DEFAULT_MASCOT_OUTFIT: MascotOutfit = 'basic';

export interface MascotOutfitOption {
  id: MascotOutfit;
  labelZh: string;
  labelEn: string;
  taglineZh: string;
  taglineEn: string;
  accentHex: string;
}

export const MASCOT_OUTFIT_OPTIONS: readonly MascotOutfitOption[] = [
  {
    id: 'basic',
    labelZh: '基本服',
    labelEn: 'Basic',
    taglineZh: '樹懶綠帽T × 水滴紅巫師帽 × 黃身藍配件蜜蜂',
    taglineEn: 'Emerald hoodie × Red wizard hat × Blue-geared yellow bee',
    accentHex: '#00868B',
  },
  {
    id: 'tech',
    labelZh: '科技服',
    labelEn: 'Tech Suit',
    taglineZh: '未來感專屬配色裝甲（綠／紅／藍）× 自然原色康橋虎鯨',
    taglineEn: 'Futuristic emerald, crimson & cobalt armor × Natural KCIS Orca',
    accentHex: '#69056E',
  },
  {
    id: 'orca-onesie',
    labelZh: '虎鯨布偶裝',
    labelEn: 'Orca Onesie',
    taglineZh: '全員換上軟萌康橋虎鯨連身布偶裝，向校獸虎鯨致敬！',
    taglineEn: 'Cozy Kang Chiao Orca plushie onesies inspired by KCIS Orca!',
    accentHex: '#151C50',
  },
] as const;

export function isMascotOutfit(value: unknown): value is MascotOutfit {
  return value === 'basic' || value === 'tech' || value === 'orca-onesie';
}

/**
 * Normalizes any candidate outfit value to a valid MascotOutfit, always falling
 * back to `DEFAULT_MASCOT_OUTFIT` ('basic').
 */
export function resolveMascotOutfit(value: unknown): MascotOutfit {
  return isMascotOutfit(value) ? value : DEFAULT_MASCOT_OUTFIT;
}

export function getMascotOutfitOption(outfit: MascotOutfit): MascotOutfitOption {
  return (
    MASCOT_OUTFIT_OPTIONS.find((opt) => opt.id === outfit) ??
    MASCOT_OUTFIT_OPTIONS[0]
  );
}
