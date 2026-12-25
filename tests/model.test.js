/**
 * The model of the page: one row per listing of the research register, every listing in (the ones that pass the
 * register's count rule and the ones that wait), with the builder's own account (data/build-report.json) as the
 * reference for every number.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, readJSON, buildReport} from './helpers.js';
import {filterRows, tally, hasPoint, isUnverified, withNoun, districtNoun, districtName, safeURL, DATASET,
  FLAG_POINT, FLAG_OUT_OF_TOTALS, FLAG_PUBLIC_VIEW, FLAG_DISTRICT_FROM_ADDRESS, STATUS_FILTER, POINT_FILTER, PLACE_FILTER} from '../js/model.js';

const m = realModel(), report = buildReport(), s = report.summary;

test('the model carries every listing of the register, its groups, statuses, sources and the family’s areas', () => {
  assert.equal(m.rows.length, s.records);
  assert.equal(m.rows.length, report.masterRows, 'one row per row of the places tab of the master');
  assert.equal(m.provinces.length, 77);
  assert.equal(m.districts.length, 928);
  assert.equal(m.districtsOf.flat().length, 928);
  assert.deepEqual(m.groups.map(g => g.id), ['buddhist', 'islam', 'christian', 'sikh', 'hindu', 'other']);
  assert.equal(m.status[0].id, 'counted');
  assert.equal(new Set(m.rows.map(r => r.key)).size, m.rows.length, 'record keys are unique');
  assert.ok(m.rows.every(r => /^[0-9a-f]{18}$/.test(r.key)), 'the key is the 18 characters after TP-R-');
  assert.ok(m.rows.every(r => m.groups[r.g] && m.kinds[r.k] && m.sources[r.s] && m.status[r.st]), 'every index resolves');
  assert.ok(m.rows.every(r => (r.p === -1 || m.provinces[r.p]) && (r.d === -1 || m.districts[r.d])), 'an area is an index or -1 (not stated)');
  assert.ok(m.rows.every(r => r.d < 0 || m.districts[r.d].p === r.p), 'a district sits in the row’s province');
  assert.equal(DATASET, 'placeOfWorship');
});

test('the numbers of the model are the numbers of the build report', () => {
  const t = tally(m.rows);
  assert.deepEqual({listings: t.listings, counted: t.counted, waiting: t.waiting}, {listings: s.records, counted: s.counted, waiting: s.waiting});
  assert.equal(t.listings, t.counted + t.waiting);
  assert.equal(t.notAdded, s.outOfAreaTotals);
  assert.equal(t.total, s.records - s.outOfAreaTotals, 'the national total: every listing but the ones that may repeat another');
  assert.equal(m.rows.filter(r => r.inTotals && r.p >= 0).length, s.inAreaTotals, 'the listings a province total adds');
  assert.equal(t.total - s.inAreaTotals, s.additiveWithoutProvince, 'the rest of the national total states no province');
  assert.equal(m.rows.filter(r => r.p < 0).length, s.withoutProvince);
  for (const [id, n] of Object.entries(s.byStatus)) assert.equal(m.rows.filter(r => r.status === id).length, n, id);
  for (const [id, n] of Object.entries(s.byGroup)) assert.equal(m.rows.filter(r => r.group === id).length, n, id);
  for (const [id, n] of Object.entries(s.countedByGroup)) assert.equal(m.rows.filter(r => r.group === id && r.counted).length, n, `counted ${id}`);
  for (const [id, n] of Object.entries(s.bySource)) assert.equal(m.rows.filter(r => r.family === id).length, n, id);
  assert.equal(m.families.reduce((a, f) => a + f.rows, 0), s.records, 'the sources add up to the register');
  assert.equal(t.placed, report.points.drawn);
  assert.equal(t.unverified, report.points.drawnUnselected);
  assert.equal(t.placed - t.unverified, report.points.drawnSelected);
});

test('a row’s status, its place in an area total and its point come from the data, never from the page', () => {
  assert.ok(m.rows.every(r => r.counted === (r.st === 0)));
  assert.ok(m.rows.every(r => r.inTotals === !(r.f & FLAG_OUT_OF_TOTALS)));
  assert.ok(m.rows.filter(r => r.counted).every(r => r.inTotals && r.p >= 0), 'a listing that passes the count rule has a province and is added once');
  assert.ok(m.rows.every(r => hasPoint(r) === Boolean(r.f & FLAG_POINT)), 'a point is drawn exactly when the row names a kind of point');
  assert.ok(m.rows.filter(hasPoint).every(r => m.points[r.point] && r.p >= 0), 'a point has a kind and its row a province');
  assert.ok(m.rows.filter(isUnverified).every(r => m.points[r.point].selected === false));
  assert.equal(m.rows.filter(r => r.publicView).length, report.masterPublicView.records);
  assert.ok(FLAG_PUBLIC_VIEW === 16);
  assert.ok(m.rows.every(r => r.districtFromAddress === Boolean(r.f & FLAG_DISTRICT_FROM_ADDRESS)));
  assert.equal(m.rows.filter(r => r.districtFromAddress).length, s.districtFromAddress);
  assert.ok(m.rows.filter(r => r.districtFromAddress).every(r => r.d >= 0), 'a district read from the source’s address is a district of the page');
});

test('filters never mutate rows; status, point and place filters read the register’s own labels', () => {
  const before = JSON.stringify(m.rows.slice(0, 40).map(r => [r.key, r.st, r.f]));
  assert.deepEqual(STATUS_FILTER, ['counted', 'waiting']);
  assert.equal(filterRows(m, m.rows, {}).length, s.records);
  assert.equal(filterRows(m, m.rows, {status: 'counted'}).length, s.counted);
  assert.equal(filterRows(m, m.rows, {status: 'waiting'}).length, s.waiting);
  assert.equal(filterRows(m, m.rows, {status: 'not_additive'}).length, s.byStatus.not_additive);
  assert.equal(filterRows(m, m.rows, {group: 'islam'}).length, s.byGroup.islam);
  assert.equal(filterRows(m, m.rows, {group: 'christian', status: 'counted'}).length, s.countedByGroup.christian);
  assert.equal(filterRows(m, m.rows, {source: 'NOB-REG-2024'}).length, s.bySource['NOB-REG-2024']);
  assert.deepEqual(POINT_FILTER, ['with', 'selected', 'unverified', 'named', 'grounds', 'without']);
  assert.equal(filterRows(m, m.rows, {point: 'with'}).length, report.points.drawn);
  assert.equal(filterRows(m, m.rows, {point: 'selected'}).length, report.points.drawnSelected);
  assert.equal(filterRows(m, m.rows, {point: 'unverified'}).length, report.points.drawnUnselected);
  assert.equal(filterRows(m, m.rows, {point: 'named'}).length, report.points.drawnByName, 'the points found by a name on the map');
  assert.ok(filterRows(m, m.rows, {point: 'named'}).every(r => !r.selectedPoint), 'every one of them is a point nobody has checked');
  assert.equal(filterRows(m, m.rows, {point: 'grounds'}).length, report.grounds.published, 'the listings with the outline of their grounds');
  assert.equal(filterRows(m, m.rows, {point: 'without'}).length, s.records - report.points.drawn);
  assert.deepEqual(PLACE_FILTER, ['no-province', 'no-district']);
  assert.equal(filterRows(m, m.rows, {place: 'no-province'}).length, s.withoutProvince);
  assert.equal(filterRows(m, m.rows, {place: 'no-district'}).length, m.rows.filter(r => r.p >= 0 && r.d < 0).length);
  const hits = filterRows(m, m.rows, {search: 'พระนคร กรุงเทพ'});
  assert.ok(hits.length >= 20 && hits.every(r => r.text.includes('พระนคร') && r.text.includes('กรุงเทพ')), 'a search reads every term');
  assert.ok(filterRows(m, m.rows, {search: 'chiang mai'}).length >= 2000, 'English area names are searchable');
  assert.equal(filterRows(m, m.rows, {search: 'zzzz-no-such-listing'}).length, 0);
  assert.equal(JSON.stringify(m.rows.slice(0, 40).map(r => [r.key, r.st, r.f])), before);
});

test('nouns and links', () => {
  assert.equal(districtNoun(m.provinceByCode.get('10')), 'เขต');
  assert.equal(districtNoun(m.provinceByCode.get('50')), 'อำเภอ');
  assert.equal(districtName(m, m.districtByCode.get('1001')), 'เขตพระนคร');
  assert.equal(withNoun('ดูทุก', 'จังหวัด'), 'ดูทุกจังหวัด');
  assert.equal(safeURL('https://example.org/a'), 'https://example.org/a');
  assert.equal(safeURL('http://example.org/a'), '', 'a source link is https or it is not a link');
  assert.equal(safeURL('javascript:alert(1)'), '');
  assert.ok(m.sources.every(x => !x.url || safeURL(x.url)), 'every source page is an https address');
});

test('the data names its master by title, tab, date and SHA-256, never by a link', () => {
  const {meta} = readJSON('data/places.json');
  assert.equal(meta.master.url, undefined);
  assert.equal(meta.master.exportSha256, report.masterExportSha256);
  assert.match(meta.master.exportSha256, /^[0-9a-f]{64}$/);
  assert.equal(meta.master.exportedOn, '2026-12-24');
  assert.equal(meta.readOn, '2026-12-24', 'the day the master was read');
  assert.equal(meta.master.rows, m.rows.length);
});
