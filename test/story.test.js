import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseInput, buildStory, parseDate, parseYear, StoryError } from '../story.js';

const text = readFileSync(new URL('../data/filings.json', import.meta.url), 'utf8');
const story = buildStory(parseInput(text));
const year = (l) => story.years.find((y) => y.label === l);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} is not ${b}`);

test('every year is converted to rupees', () => {
  const lakh = { '2016-17': [18.4, -3.1], '2017-18': [96.4, 4.1], '2018-19': [214.7, 18.2], '2019-20': [198.3, -22.6], '2021-22': [412.9, 29.8], '2022-23': [638, 54], '2023-24': [891, 77], '2024-25': [1124.6, 102.3] };
  for (const [l, [r, p]] of Object.entries(lakh)) { near(year(l).revenue, r * 1e5); near(year(l).profit, p * 1e5); }
});
test('finds each planted problem once', () => {
  assert.deepEqual(story.notes.map((n) => n.kind), ['wrong-unit', 'missing', 'revised', 'loan-date', 'short-year', 'returns', 'late', 'units', 'duplicate', 'dates', 'order']);
});
test('the missing year stays blank', () => { assert.equal(year('2020-21').missing, true); assert.equal(year('2020-21').revenue, undefined); });
test('growth across the gap is not shown as one-year growth', () => { assert.equal(year('2021-22').change, null); assert.match(year('2021-22').title, /since 2019-20/); });
test('the impossible repayment date is never placed on the timeline', () => {
  assert.ok(!story.years.flatMap((y) => y.events).some((e) => e.date === '2019-06-30'));
});
test('raw rows are wrong in exactly three years', () => {
  const wrong = story.years.filter((y) => y.raw?.differs);
  assert.deepEqual(wrong.map((y) => y.label), ['2018-19', '2021-22', '2023-24']);
  near(year('2023-24').raw.revenue, 891000); near(year('2018-19').raw.revenue, 2 * 214.7e5); near(year('2021-22').raw.revenue, 815.8e5);
});
test('a wrong unit in the last year is flagged, not changed', () => {
  const s = buildStory({ company: 'A Ltd', filings: [100, 120, 1.4].map((revenue, i) => ({ id: `S${i}`, form: 'Accounts', filed: `${2019 + i}-10-20`, financial_year: `${2018 + i}-${19 + i}`, unit: 'lakhs', revenue, profit: 0.1 })) });
  assert.deepEqual(s.notes.map((n) => n.kind), ['maybe-unit']); near(s.years.at(-1).revenue, 1.4e5);
});
const company = (rows) => buildStory({ company: 'A Ltd', filings: rows.map(([revenue, unit = 'lakhs'], i) => ({ id: `S${i}`, form: 'Accounts', filed: `${2011 + i}-10-20`, financial_year: `${2010 + i}-${11 + i}`, unit, revenue, profit: revenue / 10 })) });
const kinds = (s) => s.notes.map((n) => n.kind).filter((k) => k.includes('unit') && k !== 'units');
test('several wrong units in a row are all corrected', () => {
  const two = company([[300], [400], [5.2], [6.5], [800], [900]]);
  assert.deepEqual(kinds(two), ['wrong-unit', 'wrong-unit']); near(two.years[2].revenue, 5.2e7); near(two.years[3].revenue, 6.5e7);
  const three = company([[300], [400], [5], [6], [7], [800], [900]]);
  assert.equal(kinds(three).length, 3); near(three.years[4].revenue, 7e7);
});
test('wrong units in both directions, and next to each other', () => {
  const s = company([[300], [400], [5], [60000000, 'lakhs'], [700], [800]]);
  assert.deepEqual(kinds(s), ['wrong-unit', 'wrong-unit']); near(s.years[2].revenue, 5e7); near(s.years[3].revenue, 6e7);
});
test('two separate wrong units are both corrected', () => assert.equal(kinds(company([[300], [4], [500], [6], [700]])).length, 2));
test('wrong units at the end are flagged together, not changed', () => {
  const s = company([[300], [400], [500], [6], [7]]);
  assert.deepEqual(kinds(s), ['maybe-unit']); assert.equal(s.notes.find((n) => n.kind === 'maybe-unit').years.length, 2); near(s.years[4].revenue, 7e5);
});
test('real growth and real collapse are left alone', () => {
  assert.deepEqual(kinds(company([[10], [60], [300], [900]])), []);
  assert.deepEqual(kinds(company([[500], [480], [20], [30], [450]])), []);
});
test('says how recent the file is', () => {
  const input = parseInput(text);
  assert.match(buildStory(input, '2026-12-22').recency, /30 October 2025.*2025-26/);
  assert.doesNotMatch(buildStory(input, '2026-05-01').recency, /2025-26/);
});
test('a loan and a loss in one year are shown together, without blame', () => { assert.match(year('2019-20').remark, /do not say whether/); });
test('clean data gives no notes', () => {
  const s = buildStory({ company: 'A Ltd', filings: [1, 2, 3].map((n) => ({ id: `S${n}`, form: 'Accounts', filed: `${2018 + n}-10-20`, financial_year: `${2017 + n}-${18 + n}`, unit: 'lakhs', revenue: 100 * n, profit: 5 })) });
  assert.equal(s.notes.length, 0);
});
test('dates and years', () => {
  assert.equal(parseDate('29/10/2019').iso, '2019-10-29');
  assert.equal(parseDate('2019-02-30'), null);
  assert.equal(parseYear('2016-17'), 2016); assert.equal(parseYear('1999-00'), 1999); assert.equal(parseYear('2016-18'), null);
});
test('empty and wrong input explain themselves', () => {
  for (const [input, kind] of [['', 'empty'], ['{"filings":[]}', 'empty'], ['{oops', 'wrong'], ['null', 'wrong'], ['{"a":1}', 'wrong']])
    assert.throws(() => parseInput(input), (e) => e instanceof StoryError && e.kind === kind);
  assert.throws(() => buildStory({ company: 'X', filings: [null, 4, { form: 'Nope' }] }), StoryError);
});
