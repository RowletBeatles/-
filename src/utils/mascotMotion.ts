/**
 * Deterministic, pure-math motion calculators for the three AI Office mascots
 * (處長 Brady, 秘書小水滴, 管理員蜜蜂).
 *
 * Driven imperatively via requestAnimationFrame on DOM refs so animations run
 * smoothly at 60 FPS across Chrome, Safari, Edge, Firefox, and embedded iframes
 * without depending on fragile SVG CSS @keyframes / GPU compositor layers.
 */

export interface ZzzParticleFrame {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export interface BradyMotionFrame {
  bodyY: number;
  bodyScaleX: number;
  bodyScaleY: number;
  zzz: [ZzzParticleFrame, ZzzParticleFrame, ZzzParticleFrame];
}

export interface DropletMotionFrame {
  bodyY: number;
  bodyRotateDeg: number;
  leftArmDeg: number;
  rightArmDeg: number;
  star1Scale: number;
  star1Opacity: number;
  star2Scale: number;
  star2Opacity: number;
}

export interface BeeMotionFrame {
  bodyY: number;
  bodyRotateDeg: number;
  wingDeg: number;
  jetScaleX: number;
  jetOpacity: number;
}

const TWO_PI = Math.PI * 2;

/**
 * Smooth ease-in-out oscillator in [0, 1] for a given elapsed time and cycle period.
 */
function smoothWave01(elapsedMs: number, periodMs: number, phaseShift = 0): number {
  const safePeriod = periodMs > 0 ? periodMs : 1000;
  const angle = ((elapsedMs / safePeriod) + phaseShift) * TWO_PI;
  return 0.5 - 0.5 * Math.cos(angle);
}

function computeZzzParticle(elapsedMs: number, delayMs: number, periodMs = 3000): ZzzParticleFrame {
  const raw = ((elapsedMs + delayMs) % periodMs + periodMs) % periodMs;
  const t = raw / periodMs; // [0, 1)
  // Ease-out upward-right drift
  const eased = 1 - Math.pow(1 - t, 1.7);
  const x = eased * 11;
  const y = 6 - eased * 24;
  const scale = 0.85 + eased * 0.28;
  // Fade in quickly over first 25%, stay visible, fade out smoothly
  let opacity: number;
  if (t < 0.25) {
    opacity = (t / 0.25) * 0.92;
  } else {
    opacity = Math.max(0, (1 - (t - 0.25) / 0.75) * 0.92);
  }
  return { x, y, scale, opacity };
}

/**
 * 處長 Brady: cozy sloth breathing + 3 staggered floating Zzz / thinking particles.
 */
export function computeBradyMotionFrame(elapsedMs: number): BradyMotionFrame {
  const w = smoothWave01(elapsedMs, 3400);
  return {
    bodyY: -3.2 * w,
    bodyScaleX: 1 - 0.015 * w,
    bodyScaleY: 1 + 0.045 * w,
    zzz: [
      computeZzzParticle(elapsedMs, 0, 3000),
      computeZzzParticle(elapsedMs, 1000, 3000),
      computeZzzParticle(elapsedMs, 2000, 3000),
    ],
  };
}

/**
 * 秘書小水滴: buoyant float & gentle rock + cheerfully waving arms + twinkling stars.
 */
export function computeDropletMotionFrame(
  elapsedMs: number,
  active = false
): DropletMotionFrame {
  const floatPeriod = active ? 1050 : 2200;
  const wavePeriod = active ? 900 : 1700;

  const floatW = smoothWave01(elapsedMs, floatPeriod);
  const leftArmW = smoothWave01(elapsedMs, wavePeriod, 0);
  const rightArmW = smoothWave01(elapsedMs, wavePeriod, 0.12);
  const star1W = smoothWave01(elapsedMs, 1800, 0);
  const star2W = smoothWave01(elapsedMs, 1800, 0.42);

  return {
    bodyY: -8 * floatW,
    bodyRotateDeg: -2.6 + 5.2 * floatW,
    leftArmDeg: -20 * leftArmW,
    rightArmDeg: 16 * rightArmW,
    star1Scale: 0.76 + 0.48 * star1W,
    star1Opacity: 0.35 + 0.65 * star1W,
    star2Scale: 0.76 + 0.48 * star2W,
    star2Opacity: 0.35 + 0.65 * star2W,
  };
}

/**
 * 管理員蜜蜂: agile hovering flight + rapid buzzing wings + pulsing jetpack flame.
 */
export function computeBeeMotionFrame(elapsedMs: number): BeeMotionFrame {
  const hoverW = smoothWave01(elapsedMs, 2400);
  const wingW = smoothWave01(elapsedMs, 160);
  const jetW = smoothWave01(elapsedMs, 240);

  return {
    bodyY: -7 * hoverW,
    bodyRotateDeg: -2.2 + 4.4 * hoverW,
    wingDeg: -14 + 30 * wingW,
    jetScaleX: 0.88 + 0.44 * jetW,
    jetOpacity: 0.78 + 0.22 * jetW,
  };
}

/**
 * Mascots animate whenever the user has not explicitly enabled the in-app Reduce Motion toggle.
 */
export function shouldAnimateMascots(userReducedMotion: boolean): boolean {
  return !userReducedMotion;
}
