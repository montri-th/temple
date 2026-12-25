/**
 * Country → province → district → subdistrict. An area total adds a listing once: a listing the register flags as possibly the
 * same place as another is listed in its area and left out of the total; a listing with no province is in the
 * national list and in no province's total.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, buildReport} from './helpers.js';
import {filterRows, tally} from '../js/model.js';
import {NO_SELECTION, normalizeSelection, levelOf, parentSelection, currentArea, areaRows, childrenOf, areaKey, levelNouns,
  summarizeChildren, unplacedRows, rankChildren, buildAha, ahaSize, CHILD_LEVEL, districtCodeOf} from '../js/hierarchy.js';

const m = realModel(), s = buildReport().summary;
const bkk = m.provinceByAbbr.get('BKK'), phraNakhon = m.districtByCode.get('1001');

test('a selection is consistent: a district brings its province, an unknown index is dropped', () => {
  assert.deepEqual(normalizeSelection(m, {district: phraNakhon.index}), {province: bkk.index, district: phraNakhon.index, sub: ''});
  assert.deepEqual(normalizeSelection(m, {province: 9999}), NO_SELECTION);
  assert.deepEqual(normalizeSelection(m, {province: 3, district: 99999}), {province: 3, district: -1, sub: ''});
  assert.equal(levelOf(NO_SELECTION), 'country');
  assert.equal(levelOf({province: 0, district: -1, sub: ''}), 'province');
  assert.equal(levelOf({province: 0, district: 0, sub: ''}), 'district');
  assert.deepEqual(parentSelection({province: 0, district: 4, sub: ''}), {province: 0, district: -1, sub: ''});
  assert.deepEqual(parentSelection({province: 0, district: -1, sub: ''}), NO_SELECTION);
  assert.equal(currentArea(m, NO_SELECTION).code, 'TH');
  assert.deepEqual(CHILD_LEVEL, {country: 'province', province: 'district', district: null, subdistrict: null});
  assert.equal(areaKey(bkk), 'BKK');
  assert.equal(areaKey(phraNakhon), '1001');
});

test('a subdistrict brings its district and its province by its code; a code of another shape or of another district is dropped', () => {
  const sub = {province: bkk.index, district: phraNakhon.index, sub: '100101'};
  assert.deepEqual(normalizeSelection(m, {sub: '100101'}), sub, 'the code names its district');
  assert.deepEqual(normalizeSelection(m, {district: phraNakhon.index, sub: '100101'}), sub);
  assert.equal(districtCodeOf('100101'), '1001');
  assert.equal(levelOf(sub), 'subdistrict');
  assert.deepEqual(parentSelection(sub), {province: bkk.index, district: phraNakhon.index, sub: ''}, 'one level up is its district');
  assert.equal(currentArea(m, sub).code, '1001', 'the model’s own area of a subdistrict is its district: the outlines name the subdistrict');
  assert.deepEqual(childrenOf(m, sub), []);
  for (const wrong of ['1001', '10010', 'abcdef', '999999', 100101.5, null]) {
    assert.equal(normalizeSelection(m, {sub: wrong}).sub, '', `${wrong}: no subdistrict`);
  }
  assert.deepEqual(normalizeSelection(m, {district: phraNakhon.index, sub: '100201'}), {province: bkk.index, district: phraNakhon.index, sub: ''}, 'a subdistrict of another district than the one chosen');
  assert.deepEqual(normalizeSelection(m, {sub: '999901'}), NO_SELECTION, 'no district of that code');
});

test('the listings of a subdistrict are the ones the data places in it, never a guess of the page', () => {
  const inDistrict = m.rows.filter(r => r.d === phraNakhon.index);
  const where = new Map(inDistrict.map((r, i) => [r, i % 3 === 0 ? '100101' : i % 3 === 1 ? '100102' : '']));
  const sub = {province: bkk.index, district: phraNakhon.index, sub: '100101'};
  const got = areaRows(m.rows, sub, r => where.get(r) || '');
  assert.equal(got.length, inDistrict.filter((_, i) => i % 3 === 0).length);
  assert.ok(got.every(r => r.d === phraNakhon.index));
  assert.deepEqual(areaRows(m.rows, sub), [], 'without the data’s word no listing is said to stand in a subdistrict');
  assert.equal(areaRows(m.rows, {...sub, sub: ''}).length, inDistrict.length, 'the district still holds every one of them');
});

test('children and nouns follow the level', () => {
  assert.equal(childrenOf(m, NO_SELECTION).length, 77);
  assert.equal(childrenOf(m, {province: bkk.index, district: -1}).length, 50);
  assert.deepEqual(childrenOf(m, {province: bkk.index, district: phraNakhon.index}), []);
  assert.deepEqual(levelNouns(m, NO_SELECTION), {child: 'จังหวัด', area: 'ประเทศ', areaName: 'ประเทศไทย'});
  assert.equal(levelNouns(m, {province: bkk.index, district: -1}).child, 'เขต');
  assert.equal(levelNouns(m, {province: m.provinceByAbbr.get('CMI').index, district: -1}).child, 'อำเภอ');
  assert.equal(levelNouns(m, {province: bkk.index, district: phraNakhon.index}).areaName, 'เขตพระนคร');
  assert.equal(ahaSize(77), 3);
  assert.equal(ahaSize(5), 2);
  assert.equal(ahaSize(2), 1);
});

test('every listing with a province is in its province: the provinces and the listings with no province add up to the register', () => {
  const summary = summarizeChildren(m, m.rows, NO_SELECTION);
  assert.equal(summary.length, 77);
  assert.equal(summary.reduce((a, c) => a + c.listings, 0), s.withProvince, 'every listing that states a province is listed in it');
  assert.equal(summary.reduce((a, c) => a + c.listings, 0) + unplacedRows(m.rows, NO_SELECTION).length, s.records);
  assert.equal(unplacedRows(m.rows, NO_SELECTION).length, s.withoutProvince);
  assert.equal(summary.reduce((a, c) => a + c.counted, 0), s.counted, 'every listing that passes the count rule is in a province');
  assert.ok(summary.every(c => c.listings === c.counted + c.waiting));
});

test('an area total never adds a listing the register flags as possibly the same place as another', () => {
  const summary = summarizeChildren(m, m.rows, NO_SELECTION);
  assert.equal(summary.reduce((a, c) => a + c.count, 0), s.inAreaTotals);
  assert.ok(summary.every(c => c.count <= c.listings));
  const out = m.rows.filter(r => !r.inTotals && r.p >= 0);
  assert.ok(out.length > 300, 'the register does flag such listings');
  for (const c of summary) {
    const own = m.rows.filter(r => r.p === c.index);
    assert.equal(c.count, own.filter(r => r.inTotals).length, c.name);
    assert.equal(c.listings - c.count, own.filter(r => !r.inTotals).length, c.name);
  }
  // Province → districts: the same rule one level down, and the remainder is the listings with no district the page can place.
  const sel = {province: bkk.index, district: -1};
  const districts = summarizeChildren(m, m.rows, sel), rest = unplacedRows(m.rows, sel);
  const own = areaRows(m.rows, sel);
  assert.equal(districts.reduce((a, c) => a + c.listings, 0) + rest.length, own.length);
  assert.equal(districts.reduce((a, c) => a + c.count, 0) + rest.filter(r => r.inTotals).length, own.filter(r => r.inTotals).length);
  assert.deepEqual(summarizeChildren(m, m.rows, {province: bkk.index, district: phraNakhon.index}), []);
});

test('the first finding: the share of the area total held by the top provinces, over the total of every listing added once', () => {
  const aha = buildAha(m, m.rows, NO_SELECTION);
  assert.equal(aha.level, 'country');
  assert.equal(aha.k, 3);
  assert.equal(aha.total, s.records - s.outOfAreaTotals);
  assert.equal(aha.numbers.listings, s.records);
  assert.equal(aha.numbers.counted, s.counted);
  assert.equal(aha.topCount, aha.top.reduce((a, c) => a + c.count, 0));
  assert.ok(Math.abs(aha.share - (aha.topCount / aha.total) * 100) < 1e-9);
  assert.ok(aha.top.every((c, i) => i === 0 || aha.top[i - 1].count >= c.count), 'ranked by the area total');
  assert.equal(aha.unplaced.listings, s.withoutProvince);
  assert.equal(buildAha(m, m.rows, {province: bkk.index, district: phraNakhon.index}), null, 'no finding at the last level');
  const ranked = rankChildren(summarizeChildren(m, m.rows, NO_SELECTION));
  assert.deepEqual(aha.top.map(c => c.key), ranked.slice(0, 3).map(c => c.key));
});

test('a filter narrows the areas without changing the rule', () => {
  const rows = filterRows(m, m.rows, {group: 'islam'});
  const aha = buildAha(m, rows, NO_SELECTION);
  assert.equal(aha.numbers.listings, s.byGroup.islam);
  assert.equal(aha.total, tally(rows).total);
  assert.equal(summarizeChildren(m, rows, NO_SELECTION).reduce((a, c) => a + c.count, 0), rows.filter(r => r.inTotals && r.p >= 0).length);
  const none = buildAha(m, [], NO_SELECTION);
  assert.equal(none.total, 0);
  assert.equal(none.share, 0);
  assert.deepEqual(none.top, []);
});
