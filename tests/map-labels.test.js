/**
 * Map labels (release 0.1.1): under the current filters, the search included, an area gets a label on the map only
 * when a listing is added into its total, or when it is the selected area. An area at zero keeps its zero colour on
 * the map and its place in the comparison, the key and the charts; it only gets no label.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, readText} from './helpers.js';
import {filterRows} from '../js/model.js';
import {NO_SELECTION, summarizeChildren, rankChildren, labelledAreas} from '../js/hierarchy.js';
import {buildRankingModel} from '../js/chart-model.js';
import {buildScale, classify} from '../js/scales.js';

const m = realModel(), app = readText('js/app.js');
/** The compared areas as js/app.js comparisonModel() hands them to the labels: the summary with rank and selection. */
function items(rows, sel, selectedDistrict = -1) {
  const summary = summarizeChildren(m, rows, sel);
  const rank = new Map(rankChildren(summary).map((c, i) => [c.index, i + 1]));
  return summary.map(c => ({...c, rank: rank.get(c.index), selected: c.level === 'district' && c.index === selectedDistrict}));
}

test('a search that leaves one listing: one label, no label at zero — and the areas at zero stay in the model, the key and the charts', () => {
  const rows = filterRows(m, m.rows, {search: 'มัสยิดจักรพงษ์'});
  assert.equal(rows.length, 1, 'the search leaves one listing');
  const provinces = items(rows, NO_SELECTION);
  const labels = labelledAreas(provinces);
  assert.deepEqual(labels.map(l => [l.key, l.count]), [['BKK', 1]]);
  assert.ok(labels.every(l => l.count > 0 || l.selected), 'no label item with a zero value except a selected area');
  // The areas at zero are still compared …
  assert.equal(provinces.length, 77);
  assert.equal(provinces.filter(c => c.count === 0).length, 76);
  assert.equal(buildRankingModel(m, rows, NO_SELECTION).children.length, 77, 'the chart model holds every province');
  // … still coloured as a measured zero, and the key still shows the zero swatch.
  const scale = buildScale(provinces.map(c => c.count), {metric: 'count'});
  assert.equal(scale.zeroCount, 76);
  assert.equal(classify(0, scale).state, 'measured_zero');
  assert.match(app, /const classes = sub \? sub\.classes : c\?\.classes;/, 'the key reads the scale of the level on view');
  assert.match(app, /!classes\.zeroCount \? ''[\s\S]{0,700}?<i class="legend-zero"/, 'the key draws the zero swatch from the same scale');
  assert.match(app, /zero: item\?\.state === 'measured_zero'/, 'the map keeps the zero colour of an area');
  assert.match(app, /return labelledAreas\(c\.items\)\.map\(/, 'the labels of the map come from this rule');
});

test('districts follow the same rule, and the selected district keeps its label at zero and comes first', () => {
  const rows = filterRows(m, m.rows, {search: 'มัสยิดจักรพงษ์'});
  const bkk = m.provinceByAbbr.get('BKK'), holds = m.districts[rows[0].d];
  const other = m.districtsOf[bkk.index].map(i => m.districts[i]).find(d => d.index !== holds.index);
  const sel = {province: bkk.index, district: -1};
  assert.deepEqual(labelledAreas(items(rows, sel)).map(l => [l.key, l.count]), [[holds.code, 1]], 'one district holds the listing: one label');
  const withSelection = labelledAreas(items(rows, sel, other.index));
  assert.deepEqual(withSelection.map(l => [l.key, l.count, l.selected]), [[other.code, 0, true], [holds.code, 1, false]]);
  assert.equal(items(rows, sel).length, 50, 'every district of the province is still compared');
});

test('label order: the selected area first, then by value', () => {
  const sel = {province: m.provinceByAbbr.get('CMI').index, district: -1};
  const districts = items(m.rows, sel);
  const chosen = [...districts].sort((a, b) => a.count - b.count)[0];
  const labels = labelledAreas(items(m.rows, sel, chosen.index));
  assert.equal(labels[0].index, chosen.index, 'the selected district first, though it has the fewest listings');
  const rest = labels.slice(1);
  assert.ok(rest.every((l, i) => i === 0 || rest[i - 1].count >= l.count), 'then by value');
  assert.equal(labels.length, districts.filter(d => d.count > 0 || d.index === chosen.index).length);
  const country = labelledAreas(items(m.rows, NO_SELECTION));
  assert.equal(country.length, 77, 'with no filter every province holds a listing and gets a label');
  assert.ok(country.every((l, i) => i === 0 || country[i - 1].count >= l.count));
});

test('an area whose listings in view are all left out of its total is at zero: listed in the panel, no label on the map', () => {
  const rows = filterRows(m, m.rows, {status: 'not_additive'});
  const provinces = items(rows, NO_SELECTION);
  assert.ok(provinces.some(c => c.listings > 0), 'the listings are in their provinces');
  assert.ok(provinces.every(c => c.count === 0), 'and none is added into a total');
  assert.deepEqual(labelledAreas(provinces), []);
  assert.deepEqual(labelledAreas([]), []);
});
