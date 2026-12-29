/**
 * Pure helper functions for the Kang Chiao Motion Design System & Interactive Orca.
 * Kept framework-agnostic so they can be verified deterministically with node:test.
 */

export const ORCA_GREETINGS = [
  '歡迎來到康橋！',
  '準備好探索校園了嗎？',
  'Let’s explore Kang Chiao!',
  'Have a great day!',
  '今天也一起加油！',
] as const;

export const ORCA_INTERACTION_COOLDOWN_MS = 1100;
export const CATALOG_ACTION_LOCK_MS = 650;

/**
 * Picks the next campus greeting index without repeating the current message.
 */
export function pickNextOrcaGreetingIndex(
  currentIndex: number,
  total: number = ORCA_GREETINGS.length
): number {
  if (total <= 1) return 0;
  if (currentIndex < 0 || currentIndex >= total) return 0;
  return (currentIndex + 1) % total;
}

/**
 * Guards rapid clicks on the Orca mascot so animations do not overlap or lag.
 */
export function canTriggerOrcaInteraction(
  lastTriggerMs: number,
  nowMs: number,
  cooldownMs: number = ORCA_INTERACTION_COOLDOWN_MS
): boolean {
  if (lastTriggerMs <= 0) return true;
  return nowMs - lastTriggerMs >= cooldownMs;
}

/**
 * Anti-spam / anti-crash rapid-click lock guard for search, filter, and pagination controls.
 * Returns true while the control should stay locked within `cooldownMs` of the previous click.
 */
export function isClickLocked(
  lastClickMs: number,
  nowMs: number,
  cooldownMs: number = CATALOG_ACTION_LOCK_MS
): boolean {
  if (lastClickMs <= 0 || cooldownMs <= 0) return false;
  return nowMs - lastClickMs < cooldownMs;
}

/**
 * Computes normalized vertical scroll progress in [0, 1].
 * Returns 0 when the page does not have enough scrollable overflow.
 */
export function computeScrollProgress(
  scrollY: number,
  documentHeight: number,
  viewportHeight: number
): number {
  const scrollable = documentHeight - viewportHeight;
  if (scrollable <= 24) return 0;
  const raw = scrollY / scrollable;
  if (Number.isNaN(raw) || raw <= 0) return 0;
  if (raw >= 1) return 1;
  return Number(raw.toFixed(4));
}

/**
 * Computes a clamped parallax offset (in px) from a normalized cursor ratio [-1, 1].
 * Enforces the 5–12px subtle motion budget for desktop hero backgrounds.
 */
export function computeParallaxOffset(
  normalizedRatio: number,
  maxPx: number = 9
): number {
  if (!Number.isFinite(normalizedRatio) || !Number.isFinite(maxPx) || maxPx <= 0) {
    return 0;
  }
  const clamped = Math.max(-1, Math.min(1, normalizedRatio));
  return Number((clamped * maxPx).toFixed(2));
}

/**
 * Computes subtle vertical scroll parallax offset for hero background layers,
 * capped so background shapes never drift into unrelated sections.
 */
export function computeHeroScrollParallax(
  scrollY: number,
  factor: number = 0.14,
  maxOffsetPx: number = 36
): number {
  if (!Number.isFinite(scrollY) || scrollY <= 0) return 0;
  return Number(Math.min(maxOffsetPx, scrollY * factor).toFixed(2));
}
