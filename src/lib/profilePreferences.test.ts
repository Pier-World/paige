import assert from 'node:assert/strict';
import test from 'node:test';
import {
  averageCheckDisplay,
  averageCheckFromLegacy,
  formatCompactUsd,
  formatCurrencyInput,
  investorTypeLabel,
  investorTypeValue,
  joinPreferenceList,
  optionMatcher,
  parseCurrencyInput,
  parseMoney,
  resolvePreferenceList,
  splitPreferenceList,
  EVENT_INTERESTS,
} from './profilePreferences.ts';
import { chapterFor, CHAPTERS, FEATURED_CHAPTER_NAMES } from './chapters.ts';

test('there are 15 chapters with unique names, and featured ones are a subset', () => {
  assert.equal(CHAPTERS.length, 15);
  assert.equal(new Set(CHAPTERS.map((c) => c.name)).size, 15);
  assert.ok(FEATURED_CHAPTER_NAMES.length > 0 && FEATURED_CHAPTER_NAMES.length < 15);
});

test('legacy city spellings resolve to chapters', () => {
  assert.equal(chapterFor('NYC'), 'New York City');
  assert.equal(chapterFor('New York'), 'New York City');
  assert.equal(chapterFor(' sf '), 'San Francisco');
  assert.equal(chapterFor('Washington DC'), 'Washington, D.C.');
  assert.equal(chapterFor('NJ'), 'New Jersey');
  assert.equal(chapterFor('Korea'), 'South Korea');
  assert.equal(chapterFor('Lisbon'), null);
});

test('saved city lists keep custom cities and drop duplicates', () => {
  assert.deepEqual(resolvePreferenceList('NYC, Miami, New York, Lisbon', chapterFor), [
    'New York City',
    'Miami',
    'Lisbon',
  ]);
  assert.deepEqual(resolvePreferenceList('', chapterFor), []);
  assert.equal(joinPreferenceList(['New York', 'Lisbon']), 'New York, Lisbon');
});

test('event interests match plurals from the old form', () => {
  assert.deepEqual(resolvePreferenceList('Dinners, roundtable', optionMatcher(EVENT_INTERESTS)), [
    'Dinner',
    'Roundtable',
  ]);
  assert.deepEqual(splitPreferenceList(' a, ,A, b '), ['a', 'b']);
});

test('free-text investor types map onto select options', () => {
  assert.equal(investorTypeValue('family office'), 'single_family_office');
  assert.equal(investorTypeValue('Fund of Funds'), 'fund_of_funds');
  assert.equal(investorTypeValue('endowment'), 'endowment');
  assert.equal(investorTypeValue('fund_of_funds'), 'fund_of_funds');
  assert.equal(investorTypeValue('Venture studio'), null);
  assert.equal(investorTypeValue(''), null);
  assert.equal(investorTypeLabel('pension'), 'Pension fund');
  assert.equal(investorTypeLabel('Venture studio'), 'Venture studio');
});

test('money parsing handles suffixes and separators', () => {
  assert.equal(parseMoney('$250K'), 250_000);
  assert.equal(parseMoney('1.5m'), 1_500_000);
  assert.equal(parseMoney('$2,000,000'), 2_000_000);
  assert.equal(parseMoney('USD 1 million'), 1_000_000);
  assert.equal(parseMoney('undisclosed'), null);
});

test('average check comes from min/max first, then the typed display', () => {
  assert.equal(averageCheckFromLegacy({ min: 250_000, max: 1_000_000 }), 625_000);
  assert.equal(averageCheckFromLegacy({ min: 500_000, max: null }), 500_000);
  assert.equal(averageCheckFromLegacy({ display: '$250K - $1M' }), 625_000);
  assert.equal(averageCheckFromLegacy({ display: '1-2M' }), 1_500_000);
  assert.equal(averageCheckFromLegacy({ display: '$500K to $1.5M' }), 1_000_000);
  assert.equal(averageCheckFromLegacy({ display: '$750K' }), 750_000);
  assert.equal(averageCheckFromLegacy({ display: 'Varies' }), null);
  assert.equal(averageCheckFromLegacy({}), null);
});

test('currency input formats and reads back', () => {
  assert.equal(formatCurrencyInput(1_250_000), '1,250,000');
  assert.equal(formatCurrencyInput(null), '');
  assert.equal(parseCurrencyInput('$1,250,000'), 1_250_000);
  assert.equal(parseCurrencyInput(''), null);
  assert.equal(formatCompactUsd(625_000), '$625K');
  assert.equal(formatCompactUsd(1_500_000), '$1.5M');
  assert.equal(formatCompactUsd(2_000_000_000), '$2B');
  assert.equal(formatCompactUsd(900), '$900');
  assert.equal(averageCheckDisplay(1_000_000), '$1M average check');
});
