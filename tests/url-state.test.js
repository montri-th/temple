/**
 * The page's address: the shared grammar d · at · e · f.* · focus · view · v3d (citymeter-shell, js/shell/url.js),
 * and the page's own restore — which never trusts a value it does not know.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {realModel} from './helpers.js';
import {NO_SELECTION, normalizeSelection} from '../js/hierarchy.js';
import {STATUS_FILTER, POINT_FILTER, PLACE_FILTER, DATASET} from '../js/model.js';
import {createCodec, parseTime} from '../js/shell/url.js';
import {provinceOfCode} from '../js/shell/subareas.js';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const FIELDS = ['search', 'group', 'kind', 'status', 'source', 'point', 'place'];
function productionFunction(start, end) {
  const a = app.indexOf(start), b = app.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `the app still has: ${start}`);
  return app.slice(a, b);
}
const model = realModel();
/** The codec the app builds (same options), so a test address goes through the shared grammar both ways. */
const codec = createCodec({
  dataset: DATASET, levels: ['P', 'D', 'S'], place: {province: 'province', D: 'district', S: 'sub'}, items: {item: 'place'}, filters: FIELDS,
  rename: {areas: 'focus', view: 'view', view3d: 'v3d'},
  provinceOf: (code, kind) => (kind === 'D' || kind === 'S' ? provinceOfCode(code) : ''),
});

/** Run the app's own restoreFromURL over the page's internal parameters. */
function restore(params) {
  const state = {filters: Object.fromEntries(FIELDS.map(k => [k, ''])), sel: {...NO_SELECTION}, panel: {mode: 'overview', id: ''}, view: 'ranking',
    focusKeys: [], autoFocus: true, view3d: true, t: ''};
  const inputs = new Map(FIELDS.map(id => [id, {}]));
  const context = vm.createContext({state, nav: {read: () => new URLSearchParams(params)}, URLSearchParams, M: () => model, NO_SELECTION, normalizeSelection,
    STATUS_FILTER, POINT_FILTER, PLACE_FILTER, FIELDS, VIEWS: ['ranking', 'mix'], parseTime, rowByKey: key => model.rowByKey.get(key), $: id => inputs.get(id), Set,
    // The data's word on a listing's subdistrict comes with its province file: at restore time none is read yet.
    subOf: () => ''});
  vm.runInContext([
    productionFunction('function restoreFromURL()', '/* ---------- theme ---------- */'),
    productionFunction('function placeSelection(r)', '\n}\n') + '\n}',
    productionFunction('function areaPanel()', '\n}\n') + '\n}',
    'restoreFromURL();',
  ].join('\n'), context, {filename: 'app-url-restore.js'});
  // Plain copies: values made inside the vm context have another realm's prototypes.
  return {state: JSON.parse(JSON.stringify(state)), inputs};
}

test('the app declares the grammar the test uses', () => {
  assert.match(app, /const FIELDS = \['search', 'group', 'kind', 'status', 'source', 'point', 'place'\];/);
  assert.match(app, /dataset: DATASET, levels: \['P', 'D', 'S'\], place: \{province: 'province', D: 'district', S: 'sub'\},/);
  assert.match(app, /provinceOf: \(code, kind\) => \(kind === 'D' \|\| kind === 'S' \? provinceOfCode\(code\) : ''\),/);
  assert.match(app, /items: \{item: 'place'\}, filters: FIELDS,/);
  assert.match(app, /const VIEWS = \['ranking', 'mix'\];/);
});

test('an area, a listing and the filters go through the shared grammar and come back', () => {
  const p = new URLSearchParams({district: '1001', status: 'waiting', group: 'christian', view: 'mix'});
  const search = codec.encode(p);
  const out = new URLSearchParams(search);
  assert.equal(out.get('d'), 'placeOfWorship');
  assert.equal(out.get('at'), 'BKK/D/1001');
  assert.equal(out.get('f.status'), 'waiting');
  assert.equal(out.get('f.group'), 'christian');
  const back = codec.decode(search).own;
  assert.equal(back.get('district'), '1001');
  assert.equal(back.get('status'), 'waiting');
  assert.equal(back.get('view'), 'mix');
  const row = model.rows.find(r => r.p >= 0);
  const withItem = new URLSearchParams(codec.encode(new URLSearchParams({item: row.key})));
  assert.equal(withItem.get('e'), `place:${row.key}`);
  assert.equal(codec.decode(`?e=place:${row.key}`).own.get('item'), row.key);
  assert.equal(codec.decode('?at=CMI').own.get('province'), 'CMI');
});

test('a subdistrict is the deepest level of the address: at=CMI/S/500101, alone, and it comes back', () => {
  const out = new URLSearchParams(codec.encode(new URLSearchParams({sub: '500101', status: 'counted'})));
  assert.equal(out.get('at'), 'CMI/S/500101');
  assert.equal(out.get('f.province'), null, 'the levels above are in the code: no province beside the path');
  assert.equal(out.get('f.status'), 'counted');
  assert.equal(codec.decode('?at=CMI/S/500101').own.get('sub'), '500101');
  assert.equal(codec.decode('?at=BKK/S/103902').own.get('sub'), '103902');
  // A listing opened inside a subdistrict keeps both: where it is, and what is open.
  const row = model.rows.find(r => r.d >= 0);
  const both = new URLSearchParams(codec.encode(new URLSearchParams({sub: '500101', item: row.key})));
  assert.equal(both.get('at'), 'CMI/S/500101');
  assert.equal(both.get('e'), `place:${row.key}`);
});

test('restore: a subdistrict brings its district and its province and opens the subdistrict; a code of another shape is dropped', () => {
  const d = model.districtByCode.get('5001');
  const s = restore('sub=500101').state;
  assert.deepEqual(s.sel, {province: d.p, district: d.index, sub: '500101'});
  assert.deepEqual(s.panel, {mode: 'subdistrict', id: '500101'});
  for (const wrong of ['sub=5001', 'sub=abcdef', 'sub=999901', 'sub=50010199']) {
    const w = restore(wrong).state;
    assert.deepEqual(w.sel, NO_SELECTION, wrong);
    assert.equal(w.panel.mode, 'overview', wrong);
  }
  // A listing of another district than the address's subdistrict opens in its own district.
  const row = model.rows.find(r => r.d >= 0 && r.d !== d.index);
  const item = restore(`item=${row.key}&sub=500101`).state;
  assert.deepEqual(item.sel, normalizeSelection(model, {district: row.d}));
  // A listing of the same district keeps the subdistrict of the address until the data says where it stands.
  const here = model.rows.find(r => r.d === d.index);
  assert.deepEqual(restore(`item=${here.key}&sub=500101`).state.sel, {province: d.p, district: d.index, sub: '500101'});
});

test('restore: a district brings its province and opens the district; a listing opens in its own area', () => {
  const d = restore('district=1001').state;
  assert.deepEqual(d.sel, normalizeSelection(model, {district: model.districtByCode.get('1001').index}));
  assert.deepEqual(d.panel, {mode: 'district', id: model.districtByCode.get('1001').index});
  const p = restore('province=cmi').state;
  assert.equal(model.provinces[p.sel.province].abbr, 'CMI');
  assert.equal(p.panel.mode, 'overview');
  const row = model.rows.find(r => r.d >= 0);
  const item = restore(`item=${row.key}&province=CMI`).state;
  assert.deepEqual(item.panel, {mode: 'place', id: row.key});
  assert.deepEqual(item.sel, normalizeSelection(model, {district: row.d}), 'the listing’s own district wins over a province in the address');
  const none = model.rows.find(r => r.p < 0);
  assert.deepEqual(restore(`item=${none.key}`).state.sel, NO_SELECTION, 'a listing with no province opens on the country');
});

test('restore: a value the data does not know is dropped, never guessed', () => {
  const {state, inputs} = restore('group=nope&kind=nope&status=nope&source=nope&point=nope&place=nope&province=ZZZ&district=9999&item=zzzz&view=nope&areas=a,b,c,d,a');
  assert.deepEqual(state.filters, Object.fromEntries(FIELDS.map(k => [k, ''])));
  assert.deepEqual(state.sel, NO_SELECTION);
  assert.equal(state.panel.mode, 'overview');
  assert.equal(state.view, 'ranking');
  assert.deepEqual(state.focusKeys, ['a', 'b', 'c'], 'at most three focus areas, no repeats');
  assert.equal(inputs.get('status').value, '');
  const ok = restore('status=not_additive&point=unverified&place=no-district&group=islam&source=CICOT-DIR&search=%E0%B8%99%E0%B8%84%E0%B8%A3&areas=all&view3d=0').state;
  assert.deepEqual(ok.filters, {search: 'นคร', group: 'islam', kind: '', status: 'not_additive', source: 'CICOT-DIR', point: 'unverified', place: 'no-district'});
  assert.equal(ok.autoFocus, false);
  assert.equal(ok.view3d, false);
});
