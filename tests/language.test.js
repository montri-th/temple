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
import {dataWords, areaNames, placedPairs} from '../js/lang.js';
import {renderOverview, renderDistrict, renderSubdistrict, renderPlace, renderFilterChips, groundsFact} from '../js/panel.js';
import {buildDistrictProfile, buildPlaceDetail, subdistrictLists} from '../js/profile-model.js';
import {readProvinceFile} from '../js/geo-store.js';
import {trendBlocks, trendSource, contextDoc} from '../js/trend-view.js';
import {NO_SELECTION} from '../js/hierarchy.js';
import {filterRows, hasPoint, isUnverified, isNamedPoint, hasGrounds, POINT_FILTER, subdistrictNoun, districtNoun} from '../js/model.js';
import {buildSubLevel, buildSubProfile, placedWords, SUB_BY} from '../js/subdistricts.js';
import {sizeWords, buildingLine} from '../js/grounds.js';
import {subareaListHtml, subareaHead, boundaryText} from '../js/shell/subareas.js';
import {rampHTML} from '../js/ramp-legend.js';
import {buildScale} from '../js/scales.js';

const m = realModel();
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;
// What js/lang.js registers on an English page, done here by hand (in Node the page language is Thai).
registerDictionary(SHELL_EN);
registerDictionary(DEMO_EN);
registerDictionary({exact: Object.fromEntries(dataWords(m))});
registerDictionary({exact: Object.fromEntries(placedPairs())});
const {english, thai} = areaNames(m);
registerNames(english);
keepThai(thai);
keepThai(m.rows.map(r => r.name));

const missing = html => [...new Set(visibleTexts(html).filter(t => THAI.test(t) && translate(t) == null))];
const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
const sample = JSON.parse(readText('tests/fixtures/context-sample.json'));
// The words of the point filter are the app's own object (js/app.js), read here as it is written there.
const app = readText('js/app.js');
const POINT_LABELS = new Function(`return ${app.match(/const POINT_LABELS = (\{[\s\S]*?\});/)[1]}`)();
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
    point: POINT_LABELS,
    place: {'no-province': 'ยังไม่ระบุจังหวัด', 'no-district': 'ไม่ระบุอำเภอที่จับคู่ได้'}};
  assert.deepEqual(Object.keys(POINT_LABELS), [...POINT_FILTER], 'a word for every value of the point filter');
  for (const [field, values] of Object.entries(labels)) for (const id of Object.keys(values)) {
    assert.deepEqual(missing(renderFilterChips({[field]: id}, labels)), [], `${field}=${id}`);
  }
  for (const what of ['ตำบล', 'แขวง']) assert.deepEqual(missing(rampHTML(buildScale([0, 1, 4, 9], {metric: 'count'}), {unit: 'รายการ', what})), [], `the key of the subdistricts: ${what}`);
});

test('the fixed text of index.html reads in English', () => {
  assert.deepEqual(missing(readText('index.html')), []);
});

/* ---------- 0.2.0: points found by a name, grounds, buildings, subdistricts ---------- */

const files020 = new Map();
const detail020 = r => {
  const code = r.p >= 0 ? m.provinces[r.p].code : '00';
  if (!files020.has(code)) {
    const file = readProvinceFile(readJSON(`data/p/${code}.json`));
    keepThai([...file.detail.values()].flatMap(x => [x.subdistrict, x.districtLabel]).filter(Boolean));
    files020.set(code, file);
  }
  return files020.get(code).detail.get(r.key);
};
/** Stand-in outlines for one district (the shared store's shape): the subdistricts the data names there. */
function standInStore(province, districtCode, codes) {
  const areas = codes.map((code, i) => ({level: 'S', code, name: `ทดสอบ${i + 1}`, nameEn: `Test ${i + 1}`, areaSqm: 2_000_000 * (i + 1), label: [100, 15], province: province.abbr, district: districtCode, units: []}));
  const byCode = new Map(areas.map(a => [a.code, a]));
  const district = {level: 'D', code: districtCode, name: m.districtByCode.get(districtCode).name, nameEn: m.districtByCode.get(districtCode).nameEn || '', areaSqm: 40_000_000, label: [100, 15], province: province.abbr, units: areas};
  return {get: code => (code === province.abbr ? {code} : null), find: code => byCode.get(String(code)) || (String(code) === districtCode ? district : null), unitsOf: d => (d === districtCode ? areas : []), stateOf: () => 'ready'};
}

test('0.2.0 · a listing whose point is found by a name, its grounds and its building read in English', () => {
  const named = m.rows.filter(isNamedPoint), inBangkok = r => m.provinces[r.p].code === '10';
  const picks = [];
  for (const kind of ['osm_same_name_in_subdistrict', 'osm_same_name_wider']) for (const bkk of [true, false]) {
    const r = named.find(x => m.points[x.point].id === kind && inBangkok(x) === bkk);
    assert.ok(r, `${kind} · ${bkk ? 'Bangkok' : 'another province'}`);
    picks.push(r);
  }
  picks.push(named.find(hasGrounds), m.rows.find(r => hasGrounds(r) && !r.namedPoint), m.rows.find(r => hasPoint(r) && r.selectedPoint));
  const states = how => ({how, buildings: how === 'none' ? 0 : how === 'listed' ? 7 : 1, distanceM: how === 'nearest' ? 12 : 0, complete: true});
  for (const r of picks) {
    const p = m.provinces[r.p], noun = subdistrictNoun(p), districtWord = districtNoun(p), d = detail020(r);
    const label = `${noun}ทดสอบ`;
    keepThai([label]);                                    // what the shared module does with a subdistrict's name
    const size = sizeWords(30086, 'en');
    const grounds = [null, {state: 'loading'}, {state: 'failed'}, {state: 'ready', rai: size.rai, sqm: size.sqm, url: 'https://www.openstreetmap.org/way/1'}];
    const subs = [null, ...SUB_BY.map(by => (by === 'point' || by === 'name'
      ? {code: '999999', name: 'ทดสอบ', label, words: placedWords(by, {noun, districtWord})[0]} : {words: placedWords(by, {noun, districtWord})[0]}))];
    let n = 0;
    for (const g of grounds) for (const sub of subs) {
      const how = ['listed', 'inside', 'nearest', 'none'][n++ % 4];
      const html = renderPlace(buildPlaceDetail(m, r, m.rows, d), {...ctx, districtLabel: `${districtWord}${m.districts[r.d].name}`, sub, grounds: g,
        building: buildingLine(states(how), {lang: 'en', grounds: Boolean(g?.state === 'ready'), unverified: isUnverified(r)}), points: {day: m.meta.namePoints.osmDataDate},
        boundary: 'Subdistrict outlines: test'});
      assert.deepEqual(missing(html), [], `TP-R-${r.key} · ${sub?.words || 'no subdistrict words'} · ${g?.state || 'no grounds'}`);
    }
    // the size and the building line are written in the page's language by js/grounds.js, never left in Thai on an English page
    assert.ok(!THAI.test(`${size.rai} ${size.sqm}`));
    assert.deepEqual(missing(groundsFact(grounds[3])), []);
    // a district taken from the point (no listing of this register needs it today; the words are ready)
    const fromPoint = renderPlace(buildPlaceDetail(m, {...r, districtFromAddress: false, districtFromPoint: true}, m.rows, d), ctx);
    assert.match(fromPoint, new RegExp(`${districtWord}ตามจุดบนแผนที่ของรายการ ทะเบียนวิจัยไม่ระบุ${districtWord}`));
    assert.deepEqual(missing(fromPoint), [], `TP-R-${r.key} · district from the point`);
  }
  for (const [th, en] of placedPairs()) { assert.ok(THAI.test(th) && en && !THAI.test(en), th); }
  assert.equal(new Set(placedPairs().map(([th]) => th)).size, SUB_BY.length * 2, 'the words of every way a listing stands in a subdistrict or in none, for ตำบล/อำเภอ and for แขวง/เขต');
});

test('0.2.0 · a district with its subdistricts, a subdistrict, the key and the table read in English', () => {
  for (const [abbr, code] of [['BKK', '1001'], ['CMI', '5001']]) {
    const province = m.provinceByAbbr.get(abbr), d = m.districtByCode.get(code), noun = subdistrictNoun(province), districtWord = districtNoun(province);
    const rows = m.rows.filter(r => r.d === d.index);
    const codes = [...new Set(rows.map(r => detail020(r).sub).filter(Boolean))].sort();
    assert.ok(codes.length > 3, `${abbr}: the data names subdistricts in ${code}`);
    const store = standInStore(province, code, codes), level = buildSubLevel(rows, store, {provinceAbbr: abbr, districtCode: code, detailOf: detail020});
    assert.ok(level && level.areas.length === codes.length);
    const common = {...ctx, districtLabel: `${districtWord}${d.name}`, siblingNoun: districtWord, points: {day: m.meta.namePoints.osmDataDate},
      boundary: boundaryText(store.find(code), {district: null, provinceName: province.nameEn || province.name, lang: 'en'})};
    const list = subareaListHtml({areas: level.areas, countOf: level.n, total: level.total, unplaced: level.unplaced, colorOf: level.colorOf, unit: 'listings', lang: 'en', action: 'select-subarea', selected: ''});
    assert.ok(list && !THAI.test(visibleTexts(list).join(' ')), 'the shared list is written in English by the shared module');
    for (const subareas of [{state: 'loading'}, {state: 'failed'}, {html: list}, null]) {
      assert.deepEqual(missing(renderDistrict(buildDistrictProfile(m, m.rows, d.index), {...common, subareas})), [], `${abbr} · ${subareas ? subareas.state || 'list' : 'no subareas'}`);
    }
    // one subdistrict
    const area = level.areas.find(a => level.listings(a.code) > 0), profile = buildSubProfile(level, area.code);
    const head = subareaHead({area, district: store.find(code), provinceName: province.nameEn || province.name, n: profile.n, total: profile.total, unit: 'listings', lang: 'en',
      districtAction: 'select-district', rank: profile.rank, of: profile.of});
    const html = renderSubdistrict({...profile, ...subdistrictLists(m, profile.rows)}, {...common, head, subLabel: `${noun}${area.name}`,
      boundary: boundaryText(area, {district: store.find(code), provinceName: province.nameEn || province.name, lang: 'en'})});
    assert.deepEqual(missing(html), [], `${abbr} · a subdistrict`);
    assert.deepEqual(missing(renderSubdistrict({...profile, ...subdistrictLists(m, []), rows: [], numbers: {...profile.numbers, listings: 0}}, {...common, head, filtered: true})), [], `${abbr} · a subdistrict with no listing under the filters`);
    // the lines the app writes itself: while the outlines load, the key of the map, the table
    const own = [`กำลังโหลดขอบเขต${noun}…`, `โหลดขอบเขต${noun}ไม่สำเร็จ รายการยังนับอยู่ที่ระดับนี้`, `${noun}ที่ยังไม่พบรายการ ขณะที่บางรายการยังระบุ${noun}ไม่ได้`, `${noun}ที่ไม่พบรายการในตัวกรองนี้`,
      `ไม่มี${noun}ที่มีรายการในตัวกรองนี้`, `${noun} · ยอดรายการของพื้นที่`, 'ยังไม่ทราบ', 'พบจากชื่อบนแผนที่', 'บริเวณตามแผนที่'];
    for (const t of own) assert.ok(translate(t) != null && !THAI.test(translate(t)), `an English for “${t}”: ${translate(t)}`);
  }
  for (const text of ['กำลังโหลดขอบเขต${noun}…', '${noun}ที่ยังไม่พบรายการ ขณะที่บางรายการยังระบุ${noun}ไม่ได้', '${noun}ที่ไม่พบรายการในตัวกรองนี้', 'ไม่มี${noun}ที่มีรายการในตัวกรองนี้', '<span>ยังไม่ทราบ</span>', '<small>พบจากชื่อบนแผนที่</small>']) {
    assert.ok(app.includes(text), `js/app.js still writes “${text}”`);
  }
  // what the page says once when an optional file does not arrive: each entry carries its own English
  const partial = app.slice(app.indexOf('const PARTIAL = {'), app.indexOf('};', app.indexOf('const PARTIAL = {')));
  for (const key of ['subareas', 'grounds']) {
    const words = partial.match(new RegExp(`'${key}': \\['([^']+)', '([^']+)', '([^']+)', '([^']+)'\\]`));
    assert.ok(words, `PARTIAL.${key} has its four phrases`);
    assert.ok(THAI.test(words[1]) && THAI.test(words[2]), `${key}: Thai name and effect`);
    assert.ok(!THAI.test(words[3]) && !THAI.test(words[4]), `${key}: English name and effect`);
  }
});
