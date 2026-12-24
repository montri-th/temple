/** The comparison charts use the same counting as the map and the first finding: an area total adds a listing once. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, buildReport} from './helpers.js';
import {buildRankingModel, buildMatrixModel} from '../js/chart-model.js';
import {NO_SELECTION, summarizeChildren} from '../js/hierarchy.js';
import {filterRows} from '../js/model.js';

const m = realModel(), s = buildReport().summary;

test('ranking: every province, by its area total, with its share of the national total', () => {
  const r = buildRankingModel(m, m.rows, NO_SELECTION);
  assert.equal(r.level, 'province');
  assert.equal(r.children.length, 77);
  assert.equal(r.total, s.records - s.outOfAreaTotals);
  assert.equal(r.children.reduce((a, c) => a + c.count, 0), s.inAreaTotals);
  assert.equal(r.withListings, s.provinces ?? 77);
  assert.deepEqual(r.children.map(c => c.rank), r.children.map((_, i) => i + 1));
  assert.ok(r.children.every((c, i) => i === 0 || r.children[i - 1].count >= c.count));
  assert.ok(Math.abs(r.children.reduce((a, c) => a + c.share, 0) - (s.inAreaTotals / r.total) * 100) < 1e-6);
  assert.equal(r.unplaced.listings, s.withoutProvince);
});

test('ranking inside a province compares its districts and reports the listings no district holds', () => {
  const p = m.provinceByAbbr.get('CMI');
  const r = buildRankingModel(m, m.rows, {province: p.index, district: -1});
  assert.equal(r.level, 'district');
  assert.equal(r.children.length, m.districtsOf[p.index].length);
  const own = m.rows.filter(x => x.p === p.index);
  assert.equal(r.total, own.filter(x => x.inTotals).length);
  assert.equal(r.unplaced.listings, own.filter(x => x.d < 0).length);
  assert.equal(r.children.reduce((a, c) => a + c.listings, 0) + r.unplaced.listings, own.length);
});

test('matrix: areas × groups of area totals, only the groups that hold a listing', () => {
  const x = buildMatrixModel(m, m.rows, NO_SELECTION, {areaLimit: 12});
  assert.equal(x.level, 'province');
  assert.equal(x.areas.length, 12);
  assert.equal(x.totalAreas, 77);
  assert.deepEqual(x.cols.map(c => c.id), m.groups.filter(g => m.rows.some(r => r.inTotals && r.g === g.index)).map(g => g.id));
  assert.equal(x.cells.length, x.areas.length * x.cols.length);
  assert.equal(x.unplaced.listings, s.withoutProvince, 'the listings no province holds are named beside the table');
  for (const a of x.areas) {
    const sum = x.cells.filter(c => c.areaIndex === a.index).reduce((n, c) => n + c.count, 0);
    assert.equal(sum, a.count, `${a.name}: its cells add up to its area total`);
  }
  const islam = buildMatrixModel(m, filterRows(m, m.rows, {group: 'islam'}), NO_SELECTION);
  assert.deepEqual(islam.cols.map(c => c.id), ['islam']);
  assert.ok(islam.areas.every(a => a.count > 0));
  assert.deepEqual(summarizeChildren(m, [], NO_SELECTION).map(c => c.count).filter(Boolean), []);
});
