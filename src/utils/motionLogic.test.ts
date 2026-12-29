import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_ACTION_LOCK_MS,
  ORCA_GREETINGS,
  canTriggerOrcaInteraction,
  computeHeroScrollParallax,
  computeParallaxOffset,
  computeScrollProgress,
  isClickLocked,
  pickNextOrcaGreetingIndex,
} from './motionLogic';

test('Orca greetings rotate sequentially without immediate repeats', () => {
  assert.equal(ORCA_GREETINGS.length, 5);
  assert.equal(pickNextOrcaGreetingIndex(-1), 0);
  assert.equal(pickNextOrcaGreetingIndex(0), 1);
  assert.equal(pickNextOrcaGreetingIndex(3), 4);
  assert.equal(pickNextOrcaGreetingIndex(4), 0);
});

test('Orca interaction cooldown blocks rapid overlapping triggers', () => {
  assert.equal(canTriggerOrcaInteraction(0, 500), true);
  assert.equal(canTriggerOrcaInteraction(1000, 1500, 1100), false);
  assert.equal(canTriggerOrcaInteraction(1000, 2099, 1100), false);
  assert.equal(canTriggerOrcaInteraction(1000, 2100, 1100), true);
});

test('Rapid-click lock blocks spam clicks within cooldown window and unlocks afterward', () => {
  assert.equal(CATALOG_ACTION_LOCK_MS, 650);
  assert.equal(isClickLocked(0, 100), false);
  assert.equal(isClickLocked(1000, 1200, 650), true);
  assert.equal(isClickLocked(1000, 1649, 650), true);
  assert.equal(isClickLocked(1000, 1650, 650), false);
  assert.equal(isClickLocked(1000, 2000, 650), false);
});

test('Scroll progress normalizes cleanly between 0 and 1', () => {
  assert.equal(computeScrollProgress(0, 2000, 900), 0);
  assert.equal(computeScrollProgress(550, 2000, 900), 0.5);
  assert.equal(computeScrollProgress(1500, 2000, 900), 1);
  // Short page without meaningful overflow stays at 0
  assert.equal(computeScrollProgress(10, 910, 900), 0);
});

test('Cursor parallax offset clamps within subtle px bounds', () => {
  assert.equal(computeParallaxOffset(0, 10), 0);
  assert.equal(computeParallaxOffset(0.5, 10), 5);
  assert.equal(computeParallaxOffset(2.5, 10), 10);
  assert.equal(computeParallaxOffset(-3, 8), -8);
});

test('Hero scroll parallax stays subtle and caps cleanly', () => {
  assert.equal(computeHeroScrollParallax(-10), 0);
  assert.equal(computeHeroScrollParallax(100, 0.14, 36), 14);
  assert.equal(computeHeroScrollParallax(1000, 0.14, 36), 36);
});
