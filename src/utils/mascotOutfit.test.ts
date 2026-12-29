import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MASCOT_OUTFIT,
  MASCOT_OUTFIT_OPTIONS,
  getMascotOutfitOption,
  isMascotOutfit,
  resolveMascotOutfit,
} from './mascotOutfit';

test('Default mascot outfit is always basic on startup', () => {
  assert.equal(DEFAULT_MASCOT_OUTFIT, 'basic');
  assert.equal(resolveMascotOutfit(undefined), 'basic');
  assert.equal(resolveMascotOutfit(null), 'basic');
  assert.equal(resolveMascotOutfit('unknown-costume'), 'basic');
});

test('Mascot wardrobe exposes exactly basic, tech, and orca-onesie outfits', () => {
  assert.deepEqual(
    MASCOT_OUTFIT_OPTIONS.map((o) => o.id),
    ['basic', 'tech', 'orca-onesie']
  );
  assert.equal(MASCOT_OUTFIT_OPTIONS[0].labelZh, '基本服');
  assert.equal(MASCOT_OUTFIT_OPTIONS[1].labelZh, '科技服');
  assert.equal(MASCOT_OUTFIT_OPTIONS[2].labelZh, '虎鯨布偶裝');
});

test('isMascotOutfit and resolveMascotOutfit validate all supported outfits', () => {
  assert.equal(isMascotOutfit('basic'), true);
  assert.equal(isMascotOutfit('tech'), true);
  assert.equal(isMascotOutfit('orca-onesie'), true);
  assert.equal(isMascotOutfit('ironman'), false);
  assert.equal(resolveMascotOutfit('tech'), 'tech');
  assert.equal(resolveMascotOutfit('orca-onesie'), 'orca-onesie');
  assert.equal(getMascotOutfitOption('orca-onesie').labelEn, 'Orca Onesie');
});
