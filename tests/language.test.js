/**
 * English page: every Thai phrase the page can show has an English in the dictionaries (the shell's, this demo's
 * js/lang-en.js, and the words the data carries in both languages), or is a name that stays as its source writes it.
 * The page itself reports a phrase it could not translate in window.__citymeterI18n.missing; this test reads the
 * same dictionaries over the views the panel can render, so a new phrase without an English fails here first.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, readJSON, readText} from './helpers.js';
import {overviewCtx, visibleTexts} from './view-helpers.js';
import {registerDictionary, registerNames, keepThai, translate, SHELL_EN} from '../js/shell/i18n.js';
import DEMO_EN from '../js/lang-en.js';
import {dataWords, areaNames} from '../js/lang.js';
import {renderOverview, renderDistrict, renderPlace, renderFilterChips} from '../js/panel.js';
import {buildDistrictProfile, buildPlaceDetail} from '../js/profile-model.js';
import {readProvinceFile} from '../js/geo-store.js';
import {trendBlocks, trendSource, contextDoc} from '../js/trend-view.js';
import {NO_SELECTION} from '../js/hierarchy.js';
import {filterRows, hasPoint, isUnverified} from '../js/model.js';
import {rampHTML} from '../js/ramp-legend.js';
import {buildScale} from '../js/scales.js';

const m = realModel();
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;
// What js/lang.js registers on an English page, done here by hand (in Node the page language is Thai).
registerDictionary(SHELL_EN);
registerDictionary(DEMO_EN);
registerDictionary({exact: Object.fromEntries(dataWords(m))});
const {english, thai} = areaNames(m);
registerNames(english);
keepThai(thai);
keepThai(m.rows.map(r => r.name));

const missing = html => [...new Set(visibleTexts(html).filter(t => THAI.test(t) && translate(t) == null))];
const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
const sample = JSON.parse(readText('tests/fixtures/context-sample.json'));
const doc = contextDoc(sample.json);

test('the dictionaries are well formed: no Thai left in an English value, no empty value', () => {
  for (const [th, en] of Object.entries(DEMO_EN.exact)) {
    assert.ok(typeof en === 'string' && en.trim(), `an English for “${th}”`);
    assert.ok(!THAI.test(en), `the English of “${th}” still holds Thai: ${en}`);
    assert.ok(THAI.test(th), `the key is Thai: ${th}`);
  }
  for (const [th, en] of dataWords(m)) { assert.ok(en && !THAI.test(en), `the data’s English for “${th}”`); }
  assert.ok(DEMO_EN.patterns.every(([re]) => re instanceof RegExp));
  assert.equal(translate('ข้อความที่ไม่มีในพจนานุกรมของหน้า'), null, 'a phrase with no English is reported, never passed through');
  assert.deepEqual(missing('<p>ข้อความที่ไม่มีในพจนานุกรมของหน้า</p><p translate="no">ชื่อที่ไม่แปล</p>'), ['ข้อความที่ไม่มีในพจนานุกรมของหน้า']);
});

test('the country, a province and a filtered view read in English', () => {
  const bkk = m.provinceByAbbr.get('BKK'), cmi = m.provinceByAbbr.get('CMI');
  const views = [
    renderOverview(overviewCtx(m, m.rows, NO_SELECTION)),
    renderOverview(overviewCtx(m, m.rows, {province: bkk.index, district: -1})),
    renderOverview(overviewCtx(m, m.rows, {province: cmi.index, district: -1}, {focusMode: 'none'})),
    renderOverview(overviewCtx(m, filterRows(m, m.rows, {status: 'waiting'}), NO_SELECTION, {filtered: true})),
    renderOverview(overviewCtx(m, [], NO_SELECTION)),
  ];
  const explicit = overviewCtx(m, m.rows, NO_SELECTION);
  views.push(renderOverview({...explicit, focusMode: 'explicit', focusNames: explicit.aha.top.map(t => ({area: t.area, name: t.name}))}));
  for (const html of views) assert.deepEqual(missing(html), []);
});

test('a district and every kind of listing read in English (names stay as their sources write them)', () => {
  const d = m.districtByCode.get('1001'), amphoe = m.districtByCode.get('5001');
  assert.deepEqual(missing(renderDistrict(buildDistrictProfile(m, m.rows, d.index), {...ctx, districtLabel: 'เขตพระนคร', siblingNoun: 'เขต'})), []);
  assert.deepEqual(missing(renderDistrict(buildDistrictProfile(m, m.rows, amphoe.index), {...ctx, districtLabel: 'อำเภอเมืองเชียงใหม่', siblingNoun: 'อำเภอ'})), []);
  assert.deepEqual(missing(renderDistrict(buildDistrictProfile(m, [], d.index), {...ctx, districtLabel: 'เขตพระนคร', siblingNoun: 'เขต'})), []);
  const files = new Map();
  const detail = r => {
    const code = r.p >= 0 ? m.provinces[r.p].code : '00';
    if (!files.has(code)) {
      const file = readProvinceFile(readJSON(`data/p/${code}.json`));
      // What js/lang.js keepStatedNames does when the file arrives.
      keepThai([...file.detail.values()].flatMap(x => [x.subdistrict, x.districtLabel]).filter(Boolean));
      files.set(code, file);
    }
    return files.get(code).detail.get(r.key);
  };
  const picks = [];
  for (const st of m.status) picks.push(...m.rows.filter(r => r.st === st.index).slice(0, 3));           // every status
  for (const s of m.sources) picks.push(...m.rows.filter(r => r.s === s.index).slice(0, 2));              // every source and date
  for (const k of m.kinds) picks.push(...m.rows.filter(r => r.k === k.index).slice(0, 2));                // every kind of listing
  for (let i = 1; i < m.points.length; i++) picks.push(...m.rows.filter(r => r.point === i).slice(0, 2)); // every kind of point
  picks.push(...m.rows.filter(r => r.p < 0).slice(0, 3), ...m.rows.filter(r => r.p >= 0 && r.d < 0).slice(0, 3), ...m.rows.filter(r => r.publicView).slice(0, 2),
    ...m.rows.filter(r => r.operation).slice(0, 2), m.rows.find(isUnverified), m.rows.find(r => hasPoint(r) && r.selectedPoint),
    ...m.rows.filter(r => r.districtFromAddress).slice(0, 2));
  // Bangkok (เขต) and another province (อำเภอ), for each way a listing can stand in its area.
  for (const inBangkok of [true, false]) {
    const here = m.rows.filter(r => r.p >= 0 && (m.provinces[r.p].code === '10') === inBangkok);
    picks.push(here.find(r => r.districtFromAddress), here.find(r => r.d >= 0 && !r.districtFromAddress), here.find(r => r.d < 0 && !detail(r).districtLabel),
      here.find(r => r.d < 0 && detail(r).districtLabel));
  }
  const labelled = m.rows.filter(r => r.p >= 0 && r.d < 0).find(r => detail(r).districtLabel);
  if (labelled) picks.push(labelled);
  assert.ok(picks.length > 60);
  for (const r of new Set(picks.filter(Boolean))) {
    const html = renderPlace(buildPlaceDetail(m, r, m.rows, detail(r)), {...ctx, districtLabel: r.d >= 0 ? `${m.provinces[r.p].code === '10' ? 'เขต' : 'อำเภอ'}${m.districts[r.d].name}` : ''});
    assert.deepEqual(missing(html), [], `TP-R-${r.key}`);
  }
  assert.deepEqual(missing(renderPlace(buildPlaceDetail(m, picks[0], m.rows, null), {...ctx, detailError: true})), []);
  assert.deepEqual(missing(renderPlace(buildPlaceDetail(m, picks[0], m.rows, null), ctx)), [], 'while the detail loads');
});

test('the context section, the key of the map and the filter chips read in English', () => {
  const nameOf = at => ({TH: 'ประเทศไทย', BKK: 'กรุงเทพมหานคร', 'BKK/D/1001': 'เขตพระนคร'}[at] || at);
  // The trend block is written in the page's language by the shared module; its heading and foot line are this demo's.
  const trend = {html: trendBlocks(doc, 'BKK', {nameOf: at => ({TH: 'Thailand', BKK: 'Bangkok'}[at] || at), lang: 'en'}), source: trendSource(doc, 'en')};
  assert.deepEqual(missing(renderOverview(overviewCtx(m, m.rows, NO_SELECTION, {trend}))), []);
  assert.ok(!THAI.test(trendSource(doc, 'en')));
  assert.ok(nameOf('TH'));
  assert.deepEqual(missing(rampHTML(buildScale([3, 9, 27, 81], {metric: 'count'}), {unit: 'รายการ', what: 'จังหวัด'})), []);
  assert.deepEqual(missing(rampHTML(buildScale([3, 9, 27, 81], {metric: 'count'}), {unit: 'รายการ', what: 'เขต'})), []);
  const labels = {group: Object.fromEntries(m.groups.map(g => [g.id, g.th])), kind: Object.fromEntries(m.kinds.map(k => [k.id, k.th])),
    status: {counted: 'ผ่านเกณฑ์นับ', waiting: 'รอตรวจ ทุกเหตุผล', ...Object.fromEntries(m.status.map(s => [s.id, s.th]))},
    source: Object.fromEntries(m.families.map(f => [f.id, f.th])),
    point: {with: 'มีจุดบนแผนที่', selected: 'จุดที่ทะเบียนวิจัยเลือก', unverified: 'ตำแหน่งยังไม่ยืนยัน', without: 'ยังไม่มีจุด'},
    place: {'no-province': 'ยังไม่ระบุจังหวัด', 'no-district': 'ไม่ระบุอำเภอที่จับคู่ได้'}};
  for (const [field, values] of Object.entries(labels)) for (const id of Object.keys(values)) {
    assert.deepEqual(missing(renderFilterChips({[field]: id}, labels)), [], `${field}=${id}`);
  }
});

test('the fixed text of index.html reads in English', () => {
  assert.deepEqual(missing(readText('index.html')), []);
});
