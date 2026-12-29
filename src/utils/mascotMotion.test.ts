import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBeeMotionFrame,
  computeBradyMotionFrame,
  computeDropletMotionFrame,
  shouldAnimateMascots,
} from './mascotMotion';

test('computeBradyMotionFrame produces smooth breathing and staggered Zzz particles', () => {
  const f0 = computeBradyMotionFrame(0);
  const fHalf = computeBradyMotionFrame(1700);

  assert.ok(fHalf.bodyY < f0.bodyY, 'Brady should rise gently mid-breath');
  assert.ok(fHalf.bodyScaleY > f0.bodyScaleY, 'Brady torso should expand vertically mid-breath');
  assert.equal(f0.zzz.length, 3);
  // Particles should be at distinct phases
  assert.notEqual(f0.zzz[0].y, f0.zzz[1].y);
  assert.notEqual(f0.zzz[1].y, f0.zzz[2].y);
  for (const p of fHalf.zzz) {
    assert.ok(p.opacity >= 0 && p.opacity <= 1);
  }
});

test('computeDropletMotionFrame floats, rocks, waves both arms, and speeds up when active', () => {
  const idle0 = computeDropletMotionFrame(0, false);
  const idleMid = computeDropletMotionFrame(1100, false);
  const activeMid = computeDropletMotionFrame(525, true);

  assert.ok(idleMid.bodyY < idle0.bodyY, 'Droplet should float upward mid-cycle');
  assert.notEqual(idleMid.bodyRotateDeg, idle0.bodyRotateDeg);
  assert.ok(idleMid.leftArmDeg <= 0 && idleMid.rightArmDeg >= 0);
  assert.ok(activeMid.bodyY < -7, 'Active Droplet should reach peak height faster');
  assert.ok(idleMid.star1Opacity >= 0.35 && idleMid.star1Opacity <= 1);
});

test('computeBeeMotionFrame hovers, flutters wings rapidly, and pulses jetpack', () => {
  const b0 = computeBeeMotionFrame(0);
  const bWingPeak = computeBeeMotionFrame(80);
  const bHoverPeak = computeBeeMotionFrame(1200);

  assert.ok(bHoverPeak.bodyY < b0.bodyY, 'Bee should hover upward mid-cycle');
  assert.ok(bWingPeak.wingDeg > b0.wingDeg + 20, 'Wings should flutter rapidly every 80ms');
  assert.ok(bWingPeak.jetScaleX >= 0.88 && bWingPeak.jetScaleX <= 1.35);
  assert.ok(bWingPeak.jetOpacity >= 0.75 && bWingPeak.jetOpacity <= 1);
});

test('shouldAnimateMascots only pauses when explicit userReducedMotion is true', () => {
  assert.equal(shouldAnimateMascots(false), true);
  assert.equal(shouldAnimateMascots(true), false);
});
