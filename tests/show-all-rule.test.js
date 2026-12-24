/**
 * The rule of this release, at the owner's request: the page shows the data as completely as the research register
 * has it, and says of every listing what the register says.
 *   1. every listing of the register that states a province is in the default view — the ones that pass the count
 *      rule and the ones that wait alike; a listing with no province stays in the national list, labelled;
 *   2. a listing the register flags as possibly the same place as another, or as a cancelled duplicate, is shown and
 *      labelled, and is in no area total, no map colour and no finding;
 *   3. a point the register records and has not selected is drawn only with the cue “position not verified”;
 *   4. a row from a source closed to outside use is nowhere in the tree (this master marks none: the builder stops
 *      on a rights value it does not know).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, buildReport, readJSON, readText} from './helpers.js';
import {overviewCtx} from './view-helpers.js';
import {filterRows, tally, hasPoint, isUnverified, FLAG_OUT_OF_TOTALS} from '../js/model.js';
import {NO_SELECTION, areaRows, summarizeChildren, unplacedRows, buildAha} from '../js/hierarchy.js';
import {buildRankingModel, buildMatrixModel} from '../js/chart-model.js';
import {placeFeatures} from '../js/places-layer.js';
import {renderOverview, placeRow} from '../js/panel.js';
import {listOrder} from '../js/profile-model.js';
import DEMO_EN from '../js/lang-en.js';

const m = realModel(), report = buildReport(), s = report.summary;
const app = readText('js/app.js');

test('1 · the default view holds every listing: no filter is set at the start, and no row is left out of the data', () => {
  assert.match(app, /const FIELDS = \['search', 'group', 'kind', 'status', 'source', 'point', 'place'\];/);
  assert.match(app, /filters: Object\.fromEntries\(FIELDS\.map\(k => \[k, ''\]\)\)/, 'every filter starts empty');
  const shown = filterRows(m, m.rows, Object.fromEntries(['search', 'group', 'kind', 'status', 'source', 'point', 'place'].map(k => [k, ''])));
  assert.equal(shown.length, report.masterRows, 'the default view is every row of the master’s places tab');
  assert.equal(shown.length, s.counted + s.waiting);
  assert.ok(s.waiting > 0, 'the listings that wait are part of it');
  // Every listing with a province is in that province's list, whatever its status …
  const provinces = summarizeChildren(m, shown, NO_SELECTION);
  assert.equal(provinces.reduce((a, c) => a + c.listings, 0), s.withProvince);
  const inProvince = m.provinces.map(p => new Set(areaRows(shown, {province: p.index, district: -1})));
  for (const st of m.status) {
    const rows = shown.filter(r => r.st === st.index && r.p >= 0);
    assert.equal(rows.filter(r => inProvince[r.p].has(r)).length, rows.length, st.id);
  }
  // … in the table (every row, in a stable order) …
  assert.equal(listOrder(m, shown).length, shown.length);
  // … and a listing with no province is in the national list with its label.
  const none = unplacedRows(shown, NO_SELECTION);
  assert.equal(none.length, s.withoutProvince);
  assert.ok(none.every(r => placeRow(m, r).length > 0));
  assert.match(renderOverview(overviewCtx(m, shown, NO_SELECTION)), /รายการยังไม่ระบุจังหวัด/);
  assert.equal(DEMO_EN.exact['ยังไม่ระบุจังหวัด'], 'Province not stated');
});

test('1 · every listing carries its status in Thai and in English, and the reader can filter by it', () => {
  assert.ok(m.rows.every(r => m.status[r.st].th && m.status[r.st].en));
  assert.match(readText('index.html'), /<select id="status"/);
  for (const st of m.status) assert.equal(filterRows(m, m.rows, {status: st.id}).length, st.rows, st.id);
  assert.equal(filterRows(m, m.rows, {status: 'counted'}).length + filterRows(m, m.rows, {status: 'waiting'}).length, m.rows.length);
});

test('2 · a listing that may repeat another is shown and labelled, and no area total, chart or finding adds it', () => {
  const out = m.rows.filter(r => !r.inTotals);
  assert.equal(out.length, s.outOfAreaTotals);
  assert.ok(out.every(r => r.f & FLAG_OUT_OF_TOTALS));
  assert.deepEqual([...new Set(out.map(r => r.status))].sort(), ['cancelled', 'event_notice_only', 'not_additive']);
  assert.equal(out.filter(r => r.status === 'event_notice_only').length, report.outOfAreaTotals.resemblesListingInTotals.length);
  assert.ok(m.rows.filter(r => ['not_additive', 'cancelled'].includes(r.status)).every(r => !r.inTotals), 'every such row, no exception');
  // shown, with the label …
  for (const r of out.slice(0, 60)) assert.match(placeRow(m, r), /ไม่นับรวมในยอดพื้นที่/, r.key);
  const all = new Set(filterRows(m, m.rows, {}));
  assert.ok(out.every(r => all.has(r)));
  // … and added nowhere.
  const keys = new Set(out.map(r => r.key));
  const provinces = summarizeChildren(m, m.rows, NO_SELECTION);
  for (const c of provinces) {
    const own = m.rows.filter(r => r.p === c.index);
    assert.equal(c.count, own.filter(r => !keys.has(r.key)).length, c.name);
  }
  assert.equal(buildRankingModel(m, m.rows, NO_SELECTION).children.reduce((a, c) => a + c.count, 0), s.inAreaTotals);
  const x = buildMatrixModel(m, m.rows, NO_SELECTION, {areaLimit: 77});
  assert.equal(x.cells.reduce((a, c) => a + c.count, 0), s.inAreaTotals);
  const aha = buildAha(m, m.rows, NO_SELECTION);
  assert.equal(aha.total, m.rows.length - out.length);
  assert.equal(tally(out).total, 0);
  // The map colours the areas by the same total (js/app.js reads `count` of the summary, never `listings`).
  assert.match(app, /buildScale\(summary\.map\(c => c\.count\), \{metric: 'count'\}\)/);
  assert.match(app, /classify\(c\.count, classes\)/);
});

test('3 · a point the register has not selected is drawn only with the cue “position not verified”', () => {
  const open = m.rows.filter(isUnverified);
  assert.equal(open.length, report.points.drawnUnselected);
  assert.ok(open.length > 0);
  assert.ok(open.every(r => m.points[r.point].selected === false && /ยังไม่ได้ตรวจ/.test(m.points[r.point].th) && /not yet checked/.test(m.points[r.point].en)));
  const features = placeFeatures(m.rows);
  const byKey = new Map(features.features.map(f => [f.properties.k, f.properties.v]));
  assert.ok(open.every(r => byKey.get(r.key) === 0), 'the map draws it with the ring, never the filled dot');
  assert.ok(m.rows.filter(r => hasPoint(r) && r.selectedPoint).every(r => byKey.get(r.key) === 1));
  for (const r of open.slice(0, 80)) {
    const row = placeRow(m, r);
    assert.match(row, /is-unverified/, r.key);
    assert.match(row, /ตำแหน่งยังไม่ยืนยัน/, r.key);
  }
  assert.equal(DEMO_EN.exact['ตำแหน่งยังไม่ยืนยัน'], 'Position not verified');
  const html = readText('index.html');
  assert.match(html, /legend-pin is-unverified/, 'the key of the map shows the hollow form');
  assert.match(html, /ตำแหน่งยังไม่ยืนยัน/);
  // What the builder did not draw is reported, with its reason.
  const c = report.points;
  assert.ok(c.candidatePairs.adminConflict > 0 && c.candidatePairs.outsideRowProvince > 0, 'a point in conflict or outside the listing’s province is not drawn');
  assert.equal(c.drawn, c.drawnSelected + c.drawnUnselected);
});

test('4 · nothing is withheld by this master, and the builder stops on a rights value it does not know', () => {
  assert.equal(report.withheld.rows, 0);
  assert.equal(m.rows.length, report.masterRows, 'every row of the master is in the data: none was dropped');
  const decisions = Object.keys(report.summary.byMasterDecision ?? readJSON('data/places.json').meta.rights.recordsByMasterDecision).sort();
  assert.deepEqual(decisions, ['exclude', 'hold', 'include'], 'the master’s decisions: none closes a source to outside use');
  const builder = readText('scripts/build-data.py');
  assert.match(builder, /MCP_DECISIONS holds a value the builder does not know/);
  assert.match(builder, /RECORD_RIGHTS = \{'g0_open_data_common': 'open', 'rights_unresolved': 'not_specified', 'not_used_in_public_projection': 'not_assessed'\}/);
});

test('the licence situation is stated as the master records it, in the data and in the method', () => {
  const rights = readJSON('data/places.json').meta.rights;
  assert.deepEqual(rights.recordsByRights, {not_assessed: 8829, not_specified: 43858, open: 358});
  assert.equal(rights.publicCountView.records, 358);
  assert.equal(rights.publicCountView.deployment, 'not_deployed');
  const method = readText('DATA_METHOD.md');
  for (const n of ['43,858', '358', '8,829', '53,045', '52,630']) assert.ok(method.includes(n), `DATA_METHOD.md states ${n}`);
  assert.match(method, /ตามที่เจ้าของขอ/);
  assert.match(method, /ไม่ระบุสัญญาอนุญาต/);
});
