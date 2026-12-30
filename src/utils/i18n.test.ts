import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_DEFINITIONS } from '../data/categories';
import {
  formatLocalizedItemName,
  getOrcaGreetings,
  normalizeStoredLanguage,
  parseInitialViewMode,
  translateMainCategory,
  translatePickupSlot,
  translateSubCategory,
} from './i18n';

test('Every KCIS main category and subcategory has an English translation', () => {
  for (const cat of CATEGORY_DEFINITIONS) {
    const mainEn = translateMainCategory(cat.mainCategory, 'en');
    assert.notEqual(mainEn, cat.mainCategory, `Missing EN for main: ${cat.mainCategory}`);
    assert.equal(translateMainCategory(cat.mainCategory, 'zh'), cat.mainCategory);

    for (const sub of cat.subCategories) {
      const subEn = translateSubCategory(sub.label, 'en');
      assert.notEqual(subEn, sub.label, `Missing EN for sub: ${sub.label}`);
      assert.equal(translateSubCategory(sub.label, 'zh'), sub.label);
    }
  }
});

test('Pickup slots and auto-generated item names translate cleanly', () => {
  assert.equal(translatePickupSlot('上午大下課', 'en'), 'Morning Recess');
  assert.equal(translatePickupSlot('下午大下課', 'en'), 'Afternoon Recess');
  assert.equal(translatePickupSlot('上午大下課', 'zh'), '上午大下課');

  assert.equal(formatLocalizedItemName('失物 1', 'en'), 'Lost Item 1');
  assert.equal(formatLocalizedItemName('失物 12', 'en'), 'Lost Item 12');
  assert.equal(formatLocalizedItemName('學生證', 'en'), 'Student ID Card');
  assert.equal(formatLocalizedItemName('水壺', 'en'), 'Water Bottle');
  assert.equal(formatLocalizedItemName('貴重物品（其他）', 'en'), 'Valuables (Other)');
  assert.equal(formatLocalizedItemName('Blue Water Bottle', 'en'), 'Blue Water Bottle');
  assert.equal(formatLocalizedItemName('失物 1', 'zh'), '失物 1');
  assert.equal(formatLocalizedItemName('學生證', 'zh'), '學生證');
});

test('Orca greetings, language storage normalization, and initial view mode parsing work', () => {
  assert.equal(getOrcaGreetings('zh').length, 5);
  assert.equal(getOrcaGreetings('en').length, 5);
  assert.equal(normalizeStoredLanguage('en'), 'en');
  assert.equal(normalizeStoredLanguage('zh'), 'zh');
  assert.equal(normalizeStoredLanguage(null), 'zh');

  assert.equal(parseInitialViewMode('?mode=admin'), 'admin');
  assert.equal(parseInitialViewMode('?mode=about'), 'about');
  assert.equal(parseInitialViewMode('?mode=user'), 'user');
  assert.equal(parseInitialViewMode('?mode=unknown'), 'user');
  assert.equal(parseInitialViewMode(''), 'user');
});
