/**
 * Release 0.2.0 — more places on the map, honestly labelled; counting unchanged; grounds and buildings.
 *
 *  A  a listing without a point takes the point of the place of the same name on OpenStreetMap (the register's tab
 *     25_OSM_NAME_POINTS) under the builder's guards, as a new class drawn like every point nobody has checked:
 *     “ตำแหน่งยังไม่ยืนยัน”. A listing that has a point keeps it. A point is never called verified.
 *  B  what is shown, counted, added into a total, the statuses and the first finding are what release 0.1.2 published
 *     (tests/fixtures/release-0.1.2.json, cut from that release's own data files).
 *  C  the grounds of a place: files of their own with the licence line, under the size limit; a size is the size of a
 *     mapped shape, never the area of a title deed; the buildings in the grounds are the place's buildings on the map,
 *     and a listing without grounds reads the building at its point, the nearest one, or none — said plainly.
 *     An opened listing is seen from above: the family camera's `model` preset, fitted to the grounds with a margin,
 *     else to the building at the pin with what stands round it (never closer than zoom 16.5); never the eye-level view.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {realModel, readJSON, readText, buildReport} from './helpers.js';
import {visibleTexts} from './view-helpers.js';
import {hasPoint, isUnverified, isNamedPoint, hasGrounds, tally, FLAG_GROUNDS, FLAG_DISTRICT_FROM_POINT} from '../js/model.js';
import {summarizeChildren, rankChildren, buildAha, NO_SELECTION, ahaSize} from '../js/hierarchy.js';
import {readProvinceFile} from '../js/geo-store.js';
import {placeFeatures, focusExpression} from '../js/places-layer.js';
import {buildPlaceDetail} from '../js/profile-model.js';
import {renderPlace, renderOverview, groundsFact, placeRow} from '../js/panel.js';
import {overviewCtx} from './view-helpers.js';
import {readGroundsFile, groundsFileOf, sizeWords, inGrounds, groundsPoints, buildingPointsIn, groundsInView, buildingLine, metresPerPixel, placeFrame, fitPlace,
  GROUNDS_SCHEMA, GROUNDS_LICENCE, GROUNDS_MIN_ZOOM, GROUNDS_MIN_PX, SQM_PER_RAI, PLACE_VIEW} from '../js/grounds.js';
import {CAMERA as SHELL_CAMERA} from '../js/shell/camera.js';
import {CAMERA as PAGE_CAMERA} from '../js/camera.js';

const m = realModel(), report = buildReport(), s = report.summary, places = readJSON('data/places.json');
const before = readJSON('tests/fixtures/release-0.1.2.json');
const name = report.namePoints, grounds = report.grounds;
const THAI = /[\u0E01-\u0E3A\u0E40-\u0E4E]/;
const details = new Map();
const detailOf = r => {
  const code = r.p >= 0 ? m.provinces[r.p].code : '00';
  if (!details.has(code)) details.set(code, readProvinceFile(readJSON(`data/p/${code}.json`)).detail);
  return details.get(code).get(r.key);
};
const groundsFiles = Object.values(places.meta.grounds.files).map(rel => `data/${rel}`);
const groundsOf = new Map();
for (const file of groundsFiles) for (const [key, g] of readGroundsFile(readJSON(file))) groundsOf.set(key, g);
const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};

/* ---------- B · counting does not change ---------- */

test('B · shown, counted, statuses and totals are the ones of release 0.1.2', () => {
  for (const k of ['records', 'counted', 'waiting', 'byStatus', 'withProvince', 'withoutProvince', 'inAreaTotals', 'outOfAreaTotals', 'byGroup', 'countedByGroup', 'inAreaTotalsByGroup', 'bySource',
    'withDistrict', 'districtFromColumn', 'districtFromAddress']) {
    assert.deepEqual(s[k], before.summary[k], `summary.${k}`);
  }
  assert.equal(m.rows.length, before.summary.records);
  const all = tally(m.rows);
  assert.equal(all.counted, before.summary.counted);
  assert.equal(all.total, before.summary.records - before.summary.outOfAreaTotals, 'the national total');
  // every province and every district: the listings stated there, and its area total
  const provinces = Object.fromEntries(summarizeChildren(m, m.rows, NO_SELECTION).map(c => [c.area.code, [c.listings, c.count]]));
  assert.deepEqual(provinces, before.provinces, 'the 77 provinces');
  const districts = {};
  for (const r of m.rows) if (r.d >= 0) { const d = (districts[m.districts[r.d].code] ||= [0, 0]); d[0]++; if (r.inTotals) d[1]++; }
  assert.deepEqual(Object.fromEntries(Object.entries(districts).sort()), before.districts, 'every district: no listing moved by a point');
  assert.equal(s.districtFromPoint, 0, 'no listing of this register states no district at all and has a point');
});

test('B · the first finding of the country is the one of release 0.1.2', () => {
  const aha = buildAha(m, m.rows, NO_SELECTION);
  assert.equal(aha.k, ahaSize(77));
  assert.deepEqual(aha.top.map(t => t.area.code), before.firstFinding.provinces);
  assert.equal(aha.topCount, before.firstFinding.count);
  assert.equal(aha.total, before.firstFinding.total);
  const ranked = rankChildren(summarizeChildren(m, m.rows, NO_SELECTION)).slice(0, 3).map(c => c.area.code);
  assert.deepEqual(ranked, before.firstFinding.provinces);
});

/* ---------- A · more places on the map, honestly labelled ---------- */

test('A · a listing that had a point keeps it: the same kind, the same coordinates', () => {
  const kept = Object.entries(before.points);
  assert.equal(kept.length, before.summary.placed);
  assert.equal(kept.length, report.points.before.drawn);
  for (const [key, [kind, lon, lat]] of kept) {
    const r = m.rowByKey.get(key);
    assert.ok(r, key);
    assert.equal(r.point, kind, `${key}: the kind of its point`);
    assert.equal(r.lon, lon, `${key}: longitude`);
    assert.equal(r.lat, lat, `${key}: latitude`);
    assert.equal(r.namedPoint, false, key);
  }
  assert.deepEqual(report.points.before.byKind, before.summary.placedByKind);
  // The tab holds most of these listings too: its point moves nothing, and how far it lies is reported as a check.
  assert.ok(name.rowsThatKeepTheirPoint > 0 && name.rowsThatKeepTheirPoint <= before.summary.placed, 'the tab holds no more rows with a point than release 0.1.2 drew');
  assert.equal(name.rowsThatKeepTheirPoint + name.rowsWithoutAPointBefore, name.workbook.rows);
  assert.equal(m.rows.filter(r => hasPoint(r) && !r.namedPoint).length, before.summary.placed, 'every point of 0.1.2 is still drawn, and nothing else is drawn as one of its kinds');
  const a = name.agreementWithPointsTheRowsKeep;
  assert.equal(a.statedByTheTab.rows, name.rowsThatKeepTheirPoint);
  assert.equal(a.measuredHere.rows, name.rowsThatKeepTheirPoint);
  assert.ok(a.statedByTheTab.within100M <= a.statedByTheTab.within500M && a.statedByTheTab.within500M <= a.statedByTheTab.rows);
  assert.equal(a.statedByTheTab.within100M, a.measuredHere.within100M, 'the tab’s distances are the ones measured from the coordinates');
  assert.equal(a.statedByTheTab.within500M, a.measuredHere.within500M);
  assert.match(a.note, /no independent evidence/);
  assert.match(readText('scripts/build-data.py'), /if had:\s+# the row keeps its point/, 'the builder reads the tab’s point of such a row for the distance only');
});

test('A · every row of the tab has its outcome: kept its point, drawn, or not drawn with the reason', () => {
  const tab = name.workbook.rows;
  assert.equal(Object.values(name.byMethod).reduce((a, b) => a + b, 0), tab);
  assert.equal(Object.values(name.byUseOnWeb).reduce((a, b) => a + b, 0), tab);
  const notDrawn = Object.values(name.notDrawn).reduce((a, b) => a + b, 0);
  assert.equal(name.rowsThatKeepTheirPoint + name.drawn + notDrawn, tab);
  assert.equal(name.rowsWithoutAPointBefore, name.drawn + notDrawn);
  for (const [reason, ids] of Object.entries(name.notDrawnIds)) {
    assert.equal(ids.length, name.notDrawn[reason], reason);
    for (const id of ids) { const r = m.rowByKey.get(id.slice(5)); assert.ok(r && !hasPoint(r), `${id}: not drawn means no point on the page`); }
  }
  assert.equal(name.notDrawn.notMarkedForTheWeb, name.byUseOnWeb.review + name.byUseOnWeb.no, 'a row the tab does not mark for the web (review, no) is never drawn');
  assert.equal(name.hadPointDisagrees, 0, 'the tab and the builder agree on which rows had a point');
  // drawn: the page's points of the new class, by kind and by the tab's method
  const named = m.rows.filter(isNamedPoint);
  assert.equal(named.length, name.drawn);
  assert.equal(named.length, report.points.drawnByName);
  assert.equal(report.points.drawn, report.points.before.drawn + name.drawn, 'before and after');
  assert.equal(report.points.drawn, m.rows.filter(hasPoint).length);
  assert.equal(name.drawnByMethod.name_subdistrict, name.drawnByKind.osm_same_name_in_subdistrict);
  assert.equal(name.drawnByMethod.name_district + name.drawnByMethod.name_loose_subdistrict + name.drawnByMethod.point_in_named_area, name.drawnByKind.osm_same_name_wider);
  assert.equal(named.filter(r => m.points[r.point].id === 'osm_same_name_in_subdistrict').length, name.drawnByKind.osm_same_name_in_subdistrict);
  assert.equal(named.filter(r => m.points[r.point].id === 'osm_same_name_wider').length, name.drawnByKind.osm_same_name_wider);
  const c = report.points.drawnByClass;
  assert.equal(c.selectedByTheRegister + c.recordedByTheRegisterNotChecked + c.foundByNameNotChecked, report.points.drawn);
  assert.equal(c.selectedByTheRegister, report.points.drawnSelected);
  assert.equal(c.recordedByTheRegisterNotChecked + c.foundByNameNotChecked, report.points.drawnUnselected);
  // by province: the ten largest changes come from the full list
  const byProvince = report.points.byProvince;
  assert.equal(byProvince.length, 77);
  assert.equal(byProvince.reduce((a, p) => a + p[2], 0), report.points.before.drawn);
  assert.equal(byProvince.reduce((a, p) => a + p[3], 0), report.points.drawn);
  assert.ok(byProvince.every(p => p[3] >= p[2]), 'no province lost a point');
  const largest = [...byProvince].sort((a, b) => (b[3] - b[2]) - (a[3] - a[2]) || (a[0] < b[0] ? -1 : 1)).slice(0, 10);
  assert.deepEqual(report.points.largestChanges, largest);
});

test('A · a point outside its listing’s province or district is not drawn: the guards of the candidates hold for the new class', () => {
  const builder = readText('scripts/build-data.py');
  for (const reason of ['notMarkedForTheWeb', 'rowWithoutProvince', 'tabNamesAnotherAreaThanTheRow', 'outsideRowProvince', 'outsideRowDistrict', 'religionTagNamesAnother', 'oneElementForSeveralRows', 'elementDrawnForAnotherRow']) {
    assert.match(builder, new RegExp(`reason = '${reason}'`), `the builder has the guard ${reason}`);
  }
  assert.match(builder, /elif not \(TH_BOX\[0\] <= lon <= TH_BOX\[2\] and TH_BOX\[1\] <= lat <= TH_BOX\[3\]\) or not in_province\(row\['p'\], lon, lat\):\s+reason = 'outsideRowProvince'/);
  assert.match(builder, /elif row\['d'\] is not None and not in_district\(row\['d'\], lon, lat\):\s+reason = 'outsideRowDistrict'/);
  // on the data: every new point lies where its listing's province is, and inside the outline of the province itself
  const frames = new Map(readJSON('data/geo/provinces.json').features.map(f => [String(f.id ?? f.properties?.k), f.geometry]));
  const inRing = ([x, y], ring) => { let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
  const inside = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(poly => inRing(p, poly[0]) && !poly.slice(1).some(h => inRing(p, h)));
  const named = m.rows.filter(isNamedPoint);
  let strictly = 0;
  for (const r of named) {
    const p = m.provinces[r.p], [w, s0, e, n] = p.bbox;
    assert.ok(r.lon >= w - 0.02 && r.lon <= e + 0.02 && r.lat >= s0 - 0.02 && r.lat <= n + 0.02, `${r.key} lies outside ${p.name}`);
    if (inside([r.lon, r.lat], frames.get(p.code))) strictly++;
    assert.ok(r.d >= 0, `${r.key}: a listing of the new class states its district`);
    const [dw, ds, de, dn] = m.districts[r.d].bbox;
    assert.ok(r.lon >= dw - 0.02 && r.lon <= de + 0.02 && r.lat >= ds - 0.02 && r.lat <= dn + 0.02, `${r.key} lies outside its district`);
  }
  assert.ok(strictly / named.length > 0.995, 'the 0.02° allowance is for the simplified outline at a border, not for the bulk');
  // one element, one listing: no two listings of the page stand on the same OpenStreetMap element
  const elements = new Map();
  for (const r of m.rows.filter(hasPoint)) { const ref = detailOf(r).pointRef; if (!ref) continue; assert.ok(!elements.has(ref), `${ref} is drawn for ${elements.get(ref)} and ${r.key}`); elements.set(ref, r.key); }
});

test('A · the two kinds of the new class, their words in both languages, and never “verified”', () => {
  const [inSub, wider] = [places.points[6], places.points[7]];
  assert.equal(places.points.length, 8, 'indices 6 and 7 of the page’s list of point kinds');
  assert.equal(inSub.id, 'osm_same_name_in_subdistrict');
  assert.equal(wider.id, 'osm_same_name_wider');
  assert.equal(inSub.th, 'พบชื่อเดียวกันในตำบลเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง');
  assert.equal(wider.th, 'พบชื่อเดียวกันในอำเภอเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง');
  assert.equal(inSub.thBangkok, 'พบชื่อเดียวกันในแขวงเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง');
  assert.equal(wider.thBangkok, 'พบชื่อเดียวกันในเขตเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง');
  for (const p of [inSub, wider]) {
    assert.equal(p.selected, false, 'never a point the register selected');
    assert.equal(p.byName, true);
    assert.equal(p.licence, 'odbl');
    assert.match(p.en, /^Found under the same name in the same (sub)?district on OpenStreetMap; its position is not yet checked$/);
    assert.ok(!THAI.test(p.en));
  }
  assert.ok(places.points.slice(1, 6).every(p => !p.byName), 'the five kinds of 0.1.2 are as they were');
  // every listing of the class: unverified, an OpenStreetMap element, the day of the map data
  const named = m.rows.filter(isNamedPoint);
  assert.ok(named.length > 4000);
  for (const r of named) {
    assert.ok(isUnverified(r), r.key);
    const d = detailOf(r);
    assert.match(d.pointRef, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/, r.key);
    assert.equal(d.pointReadOn, name.osmDataDate, r.key);
  }
  // the map draws them with the hollow ring, the list and the panel say “position not verified”
  const v = new Map(placeFeatures(m.rows).features.map(f => [f.properties.k, f.properties.v]));
  assert.ok(named.every(r => v.get(r.key) === 0), 'the ring, never the filled dot');
  const bangkok = named.find(r => m.provinces[r.p].code === '10' && m.points[r.point].id === 'osm_same_name_wider') || named.find(r => m.provinces[r.p].code === '10');
  const elsewhere = named.find(r => m.provinces[r.p].code !== '10' && m.points[r.point].id === 'osm_same_name_in_subdistrict');
  for (const r of [bangkok, elsewhere, named.find(x => m.points[x.point].id === 'osm_same_name_wider' && m.provinces[x.p].code !== '10')]) {
    const html = renderPlace(buildPlaceDetail(m, r, m.rows, detailOf(r)), ctx), kind = m.points[r.point], inBangkok = m.provinces[r.p].code === '10';
    assert.ok(html.includes(inBangkok ? kind.thBangkok : kind.th), `${r.key}: how its point was found, in the words of its own area`);
    assert.ok(!html.includes(inBangkok ? kind.th : kind.thBangkok), r.key);
    assert.match(html, /class="status-pill tone-neutral point-unverified"/, r.key);
    assert.match(html, /ข้อมูล OpenStreetMap ณ<\/span> <span>24 ธ\.ค\. 2569/, 'the day of the map data');
    assert.match(html, /จุดอ้างอิงของสถานที่ ไม่ใช่ทางเข้า/);
    assert.match(placeRow(m, r), /ตำแหน่งยังไม่ยืนยัน/);
    const text = visibleTexts(html).join(' · ');
    assert.doesNotMatch(text, /ยืนยันแล้ว|ตรวจแล้ว|ตำแหน่งที่ยืนยัน(?!$)/, `${r.key}: never called verified`);
    assert.doesNotMatch(text, /เปิดทำการแล้ว|เปิดอยู่/, `${r.key}: never called open`);
  }
  // the overview says what the points are, with a number and its own words
  const overview = renderOverview(overviewCtx(m, m.rows, NO_SELECTION));
  assert.match(overview, /data-field="point" data-value="named">/);
  assert.match(overview, /จุดพบจากชื่อเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง/);
  assert.equal(tally(m.rows).named, name.drawn);
  assert.equal(tally(m.rows).unverified, report.points.drawnUnselected);
  assert.doesNotMatch(renderOverview(overviewCtx(m, m.rows.filter(r => !hasPoint(r)).slice(0, 500), NO_SELECTION)), /points-note/, 'no line without such points');
  // the subdistrict focus of the map: by record key
  assert.deepEqual(focusExpression({level: 'keys', ids: ['a', 'b']}), ['in', ['get', 'k'], ['literal', ['a', 'b']]]);
});

test('A · the sample check is told as what it is: it supports the name and the area of a match, not the position', () => {
  const c = name.sampleCheck;
  assert.equal(c.rows, name.workbook.sampleRows);
  assert.equal(c.verdicts.same_place + c.verdicts.name_in_area + c.verdicts.wrong_place + c.verdicts.undecided, c.rows);
  assert.equal(c.reading, 'The sample supports the name and the area of a match, not its position.');
  assert.equal(places.meta.namePoints.sample.reading, c.reading);
  assert.equal(places.meta.namePoints.checkStatus, 'not_checked_place_by_place');
  assert.ok(c.verdicts.name_in_area > c.verdicts.same_place, 'most of the sample confirms a name in an area only');
  const builder = readText('scripts/build-data.py');
  assert.match(builder, /NAME_CHECK = \['not_checked_place_by_place'\]/, 'a row somebody checked stops the build: the words of the page must be read again');
  assert.match(builder, /--sample-verdicts must name/);
});

/* ---------- C · grounds ---------- */

test('C · the grounds files: their own files, the licence line, under 400 KB each, six decimals, few files', () => {
  assert.ok(groundsFiles.length >= 1 && groundsFiles.length <= 20, `${groundsFiles.length} grounds files`);
  const inGeo = fs.readdirSync(new URL('../data/geo/', import.meta.url)).filter(n => n.startsWith('grounds-'));
  assert.deepEqual(inGeo.sort(), groundsFiles.map(f => f.split('/').pop()).sort(), 'no grounds file the data does not name');
  let rows = 0;
  for (const file of groundsFiles) {
    const bytes = fs.statSync(new URL(`../${file}`, import.meta.url)).size, text = readText(file), doc = JSON.parse(text);
    assert.ok(bytes <= 400_000, `${file}: ${bytes} bytes`);
    assert.equal(doc.schema, GROUNDS_SCHEMA);
    assert.equal(doc.licence, '© OpenStreetMap contributors (ODbL 1.0)', `${file}: the licence line`);
    assert.equal(doc.licence, GROUNDS_LICENCE);
    assert.match(doc.osmDataDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(doc.what, /not the area of a title deed/);
    assert.deepEqual(doc.fields, ['key', 'osm', 'sqm', 'rings']);
    assert.doesNotMatch(text, /\d\.\d{7,}/, `${file}: at most six decimals`);
    assert.equal(file, `data/geo/grounds-${doc.region}.json`);
    for (const [key, osm, sqm, rings] of doc.rows) {
      const r = m.rowByKey.get(key);
      assert.ok(r && hasGrounds(r), `${key}: a listing with the grounds flag`);
      assert.equal(m.provinces[r.p].code[0], doc.region, `${key}: in the file of its province`);
      assert.ok(doc.provinces.includes(m.provinces[r.p].code));
      assert.match(osm, /^(way|relation)\/\d+$/, key);
      assert.ok(Number.isInteger(sqm) && sqm >= grounds.minSqm, `${key}: ${sqm} m²`);
      assert.ok(Array.isArray(rings) && rings.length >= 1 && rings.every(poly => poly.every(ring => ring.length >= 4 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1])), `${key}: closed rings`);
      assert.ok(inGrounds([r.lon, r.lat], rings), `${key}: the listing’s point stands in its grounds`);
      rows++;
    }
    assert.equal(groundsFileOf(places.meta, doc.provinces[0]), file);
  }
  assert.equal(rows, grounds.published);
  assert.equal(rows, m.rows.filter(r => r.f & FLAG_GROUNDS).length, 'the flag and the files say the same');
  assert.equal(rows, places.meta.grounds.rows);
  assert.equal(groundsFileOf(places.meta, ''), '');
  assert.equal(groundsFileOf({}, '10'), '');
  assert.equal(FLAG_GROUNDS, 256);
  assert.equal(FLAG_DISTRICT_FROM_POINT, 128);
  // every outline the tab names is published or not, with the reason
  assert.equal(grounds.published + Object.values(grounds.notPublished).reduce((a, b) => a + b, 0), grounds.rowsNamingGrounds);
  assert.equal(grounds.outlines, grounds.rowsNamingGrounds);
  assert.equal(grounds.publishedOnRowsThatKeepTheirPoint + grounds.publishedOnRowsDrawnByName, grounds.published);
  for (const ids of Object.values(grounds.notPublishedIds)) for (const id of ids) assert.ok(!hasGrounds(m.rowByKey.get(id.slice(5))), id);
  assert.throws(() => readGroundsFile({schema: GROUNDS_SCHEMA, licence: 'none', rows: []}), /Invalid grounds file/, 'a file without its licence line is not read');
  assert.throws(() => readGroundsFile({schema: 'other', licence: GROUNDS_LICENCE, rows: []}));
});

test('C · a size is said in ไร่ and square metres, with the words that it is no title deed', () => {
  assert.equal(SQM_PER_RAI, 1600);
  assert.deepEqual(sizeWords(30086), {rai: '18.8 ไร่', sqm: '30,086 ตร.ม.'});
  assert.deepEqual(sizeWords(30086, 'en'), {rai: '18.8 rai', sqm: '30,086 m²'});
  assert.deepEqual(sizeWords(248), {rai: '0.16 ไร่', sqm: '248 ตร.ม.'});
  assert.deepEqual(sizeWords(3947682), {rai: '2,467 ไร่', sqm: '3,947,682 ตร.ม.'});
  assert.equal(sizeWords(10).rai, 'น้อยกว่า 0.01 ไร่', 'a small size is never zero');
  assert.equal(sizeWords(0), null);
  assert.equal(sizeWords(undefined), null, 'no size, no words');
  const ready = groundsFact({state: 'ready', rai: '18.8 ไร่', sqm: '30,086 ตร.ม.', url: 'https://www.openstreetmap.org/way/1'});
  assert.match(ready, /18\.8 ไร่/);
  assert.match(ready, /\(30,086 ตร\.ม\.\)/);
  assert.match(ready, /บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์/);
  assert.match(ready, /ยังไม่ได้ตรวจทีละแห่ง/);
  assert.match(ready, /href="https:\/\/www\.openstreetmap\.org\/way\/1"/);
  assert.match(groundsFact(null), /ยังไม่มีขอบเขตบริเวณ/, 'missing is said, never a zero');
  assert.doesNotMatch(groundsFact(null), /\d/);
  assert.match(groundsFact({state: 'loading'}), /กำลังโหลดขอบเขตบริเวณ/);
  assert.match(groundsFact({state: 'failed'}), /โหลดขอบเขตบริเวณไม่สำเร็จ/);
  // a listing with a point shows the two facts; a listing without a point shows neither
  const withGrounds = m.rows.find(hasGrounds), g = groundsOf.get(withGrounds.key), size = sizeWords(g.sqm);
  const html = renderPlace(buildPlaceDetail(m, withGrounds, m.rows, detailOf(withGrounds)), {...ctx, grounds: {state: 'ready', ...size, url: `https://www.openstreetmap.org/${g.osm}`}, building: 'อาคารในบริเวณตามแผนที่ 3 หลัง'});
  assert.match(html, /<dt>บริเวณ<\/dt><dd id="place-grounds">/);
  assert.match(html, /<dt>อาคารบนแผนที่<\/dt><dd><span id="place-building"[^>]*>อาคารในบริเวณตามแผนที่ 3 หลัง<\/span>/);
  assert.match(html, /อาคารจากแผนที่ฐาน ความสูงเป็นบริบท ไม่ใช่ค่าที่วัด/);
  const noPoint = m.rows.find(r => !hasPoint(r) && r.p >= 0);
  assert.doesNotMatch(renderPlace(buildPlaceDetail(m, noPoint, m.rows, detailOf(noPoint)), ctx), /place-grounds|place-building/);
  assert.equal(tally(m.rows).grounds, grounds.published);
  // sizes are context: the page ranks nothing by them
  for (const f of ['js/app.js', 'js/panel.js', 'js/profile-model.js', 'js/hierarchy.js', 'js/chart-model.js']) assert.doesNotMatch(readText(f), /sort\([^)]*sqm|rank[^\n]{0,40}sqm/i, `${f}: no ranking by the size of grounds`);
});

test('C · the buildings of a place with grounds are the ones standing in the outline; the outlines in view are drawn from the zoom where they are larger than a pin', () => {
  const square = (x, y, d) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
  const g = {key: 'k', sqm: 40000, bbox: [100, 15, 100.002, 15.002], rings: [[square(100, 15, 0.002), square(100.0008, 15.0008, 0.0004)]]};
  const building = (id, x, y, tile = {z: 14, x: 1, y: 1}) => ({id, tile, properties: {render_height: 8}, geometry: {type: 'Polygon', coordinates: [square(x, y, 0.0001)]}});
  const features = [building(1, 100.0002, 15.0002), building(2, 100.0015, 15.0015), building(3, 100.0030, 15.0002), building(4, 100.0009, 15.0009), building(1, 100.0002, 15.0002, {z: 14, x: 2, y: 1})];
  const points = buildingPointsIn(g, features);
  assert.equal(points.length, 2, 'two buildings stand in the grounds: one outside and one in the courtyard hole are left out, a building read from two tiles counts once');
  assert.ok(points.every(p => inGrounds(p, g.rings)));
  assert.deepEqual(buildingPointsIn(g, [...features].reverse()), points, 'the same buildings give the same list whatever order the tiles came in');
  assert.deepEqual(buildingPointsIn(null, features), []);
  assert.deepEqual(buildingPointsIn(g, []), []);
  assert.ok(inGrounds([100.0001, 15.0001], g.rings));
  assert.ok(!inGrounds([100.001, 15.001], g.rings), 'a hole is not the grounds');
  assert.ok(!inGrounds([101, 15], g.rings));
  assert.equal(groundsPoints(g.rings).length, 5, 'the outer ring, for the camera');
  // quiet outlines
  assert.equal(GROUNDS_MIN_ZOOM, 14);
  const box = [99.99, 14.99, 100.01, 15.01];
  const small = {key: 's', sqm: 400, bbox: [100.004, 15.004, 100.0042, 15.0042], rings: []}, far = {key: 'f', sqm: 90000, bbox: [101, 16, 101.01, 16.01], rings: []};
  assert.deepEqual(groundsInView([g, small, far], box, 13.9), [], 'below the zoom of the pins nothing is drawn');
  assert.deepEqual(groundsInView([g, small, far], box, 14).map(x => x.key), ['k'], 'the one in view that is larger than a pin');
  assert.ok(Math.sqrt(small.sqm) / metresPerPixel(14, 15) < GROUNDS_MIN_PX);
  assert.deepEqual(groundsInView([g, small, far], box, 18).map(x => x.key), ['k', 's'], 'closer, the small one too; the largest first');
  assert.equal(groundsInView(Array.from({length: 300}, (_, i) => ({...g, key: `k${i}`})), box, 16).length, 120, 'never more than the page can draw quietly');
  // the line of the panel, in both languages
  const state = how => ({how, buildings: how === 'none' ? 0 : how === 'listed' ? 12 : 1, distanceM: how === 'nearest' ? 7.4 : 0, complete: true});
  assert.equal(buildingLine(undefined), 'กำลังอ่านอาคารจากแผนที่…');
  assert.equal(buildingLine(undefined, {far: true}), 'ซูมเข้าใกล้เพื่ออ่านอาคารจากแผนที่');
  assert.equal(buildingLine(undefined, {mapFailed: true}), 'โหลดแผนที่ไม่สำเร็จ');
  assert.equal(buildingLine(state('listed'), {grounds: true}), 'อาคารในบริเวณตามแผนที่ 12 หลัง');
  assert.equal(buildingLine(state('listed'), {grounds: true, unverified: true}), 'อาคารในบริเวณตามแผนที่ 12 หลัง · ตำแหน่งหมุดยังไม่ยืนยัน');
  assert.equal(buildingLine(state('none'), {grounds: true, unverified: true}), 'ยังไม่พบอาคารในบริเวณนี้บนแผนที่', 'none is said plainly, with nothing after it');
  assert.equal(buildingLine(state('inside')), 'อาคารที่หมุดตั้งอยู่');
  assert.match(buildingLine(state('nearest'), {unverified: true}), /^อาคารที่ใกล้หมุดที่สุด ห่าง 7 ม\. · ยังไม่ยืนยันว่าเป็นหลังนี้ · ตำแหน่งหมุดยังไม่ยืนยัน$/);
  assert.equal(buildingLine(state('none')), 'ยังไม่พบอาคารในแผนที่ตรงจุดนี้');
  assert.equal(buildingLine({...state('listed'), complete: false}, {grounds: true}), 'อาคารในบริเวณตามแผนที่ 12 หลัง · กำลังอ่านแผนที่เพิ่ม');
  for (const [st, o] of [[undefined, {}], [undefined, {far: true}], [undefined, {mapFailed: true}], [state('listed'), {grounds: true, unverified: true}], [{...state('listed'), buildings: 1}, {grounds: true}],
    [state('none'), {grounds: true}], [state('inside'), {unverified: true}], [state('nearest'), {}], [state('none'), {}], [{...state('inside'), complete: false}, {}]]) {
    const en = buildingLine(st, {...o, lang: 'en'});
    assert.ok(en && !THAI.test(en), `English: ${en}`);
  }
  assert.equal(buildingLine({...state('listed'), buildings: 1}, {grounds: true, lang: 'en'}), '1 building in the grounds on the map');
  assert.equal(buildingLine(state('none'), {lang: 'en'}), 'No building found on the map at this point yet');
});

test('C · the page wires the shared building finder for places that are no shops, and draws the grounds as lines only', () => {
  const app = readText('js/app.js'), module = readText('js/grounds.js');
  assert.match(app, /installPlaceBuildings\(map, \{fetchJSON, beforeId: MASSING_BEFORE, scene: LOOK,[^}]*? locateSites: false, onChange: onBuildings,/, 'no mall sites: a place of worship beside a mall is not the mall');
  assert.match(app, /\{\.\.\.place, reachM: 0, \.\.\.\(state\.groundsPoints\.length \? \{points: state\.groundsPoints, how: 'grounds'\} : \{\}\)\}/, 'with grounds: the buildings in them, and no nearest building guessed');
  assert.match(app, /if \(!grounds\) return \[place\];/, 'without grounds: the building at the point, else the nearest within the shared reach, else none');
  assert.match(app, /state\.buildings\?\.dispose\(\); state\.buildings = null;/);
  assert.match(app, /s\?\.how === 'inside' \? state\.buildings\.anchorOf\(r\.key\) : null/, 'only the drawn marker goes to the roof; the listing keeps its point');
  assert.match(app, /'grounds': \['ขอบเขตบริเวณของสถานที่'/, 'a grounds file that does not arrive is said on the page');
  const layers = module.slice(module.indexOf('export function installGroundsLayer'));
  assert.equal((layers.match(/type: 'line'/g) || []).length, 3, 'three line layers');
  assert.doesNotMatch(layers, /type: 'fill'|fill-color|opacity/, 'no fill colour that reads as data, no opacity');
  assert.doesNotMatch(module, /#[0-9A-Fa-f]{6}(?![0-9A-Fa-f])[^\n]*scale/, 'no data colour');
  for (const token of ['--border-emphasis', '--surface-card', '--map-selected-stroke']) assert.match(readText('assets/theme.css'), new RegExp(`${token}:`), `${token} is a token of the page`);
  const html = readText('index.html');
  assert.match(html, /class="legend-grounds-item"[^>]*><i class="legend-grounds" aria-hidden="true"><\/i><span>บริเวณตามแผนที่<\/span>/, 'the key names the outline');
  assert.match(html, /"\.\/js\/grounds\.js": "\.\/js\/grounds\.js\?v=/);
});

/* ---------- C · an opened listing is seen from above ---------- */

/**
 * A stand-in for the map library, enough to read which camera a fit asks for and what stays in view: a flat Web
 * Mercator world (512 px tiles) turned by the bearing, its depth shortened by the pitch (the narrow field of view of
 * the `model` preset is close to a parallel projection), its principal point moved by the padding as the library does.
 */
function stubMap({width = 1000, height = 700} = {}) {
  const cam = {center: [100, 15], zoom: 6, pitch: 0, bearing: 0, padding: {top: 0, bottom: 0, left: 0, right: 0}, fov: 36.87};
  const lngLat = c => (Array.isArray(c) ? c : [c.lng, c.lat]);
  const world = () => 512 * 2 ** cam.zoom;
  const mx = lon => (lon + 180) / 360, my = lat => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const set = o => { for (const k of ['zoom', 'pitch', 'bearing']) if (Number.isFinite(o[k])) cam[k] = o[k]; if (o.center) cam.center = lngLat(o.center); if (o.padding) cam.padding = {...cam.padding, ...o.padding}; };
  const map = {
    cam, eased: [],
    getContainer: () => ({clientWidth: width, clientHeight: height}),
    getCenter: () => ({lng: cam.center[0], lat: cam.center[1]}), getZoom: () => cam.zoom, getPitch: () => cam.pitch, getBearing: () => cam.bearing, getPadding: () => ({...cam.padding}),
    getVerticalFieldOfView: () => cam.fov, setVerticalFieldOfView: f => { cam.fov = f; },
    jumpTo: o => set(o), easeTo: o => { map.eased.push(o); set(o); },
    project: p => {
      const [lon, lat] = lngLat(p), dx = (mx(lon) - mx(cam.center[0])) * world(), dy = (my(lat) - my(cam.center[1])) * world();
      const a = (-cam.bearing * Math.PI) / 180, rx = dx * Math.cos(a) - dy * Math.sin(a), ry = (dx * Math.sin(a) + dy * Math.cos(a)) * Math.cos((cam.pitch * Math.PI) / 180);
      return {x: width / 2 + (cam.padding.left - cam.padding.right) / 2 + rx, y: height / 2 + (cam.padding.top - cam.padding.bottom) / 2 + ry};
    },
    unproject: ([x, y]) => {
      const rx = x - width / 2 - (cam.padding.left - cam.padding.right) / 2, ry = (y - height / 2 - (cam.padding.top - cam.padding.bottom) / 2) / Math.cos((cam.pitch * Math.PI) / 180);
      const a = (cam.bearing * Math.PI) / 180, dx = rx * Math.cos(a) - ry * Math.sin(a), dy = rx * Math.sin(a) + ry * Math.cos(a);
      const X = mx(cam.center[0]) + dx / world(), Y = my(cam.center[1]) + dy / world();
      return {lng: X * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) * 180) / Math.PI};
    },
  };
  return map;
}
const PAD = {top: 60, bottom: 90, left: 24, right: 24};
const inFreeBox = (map, p, {width = 1000, height = 700, pad = PAD} = {}) => { const q = map.project(p); return q.x >= pad.left - 0.6 && q.x <= width - pad.right + 0.6 && q.y >= pad.top - 0.6 && q.y <= height - pad.bottom + 0.6; };

test('C · an opened listing is seen from above: the family camera’s model preset, never the eye-level view', () => {
  assert.equal(PLACE_VIEW.preset, 'model');
  assert.deepEqual({pitch: SHELL_CAMERA.model.pitch, bearing: SHELL_CAMERA.model.bearing, fov: SHELL_CAMERA.model.fov}, {pitch: 60, bearing: 28, fov: 14}, 'the shared camera’s model preset');
  assert.deepEqual(PAGE_CAMERA.model, SHELL_CAMERA.model, 'the page’s other views read the same preset');
  assert.equal(SHELL_CAMERA.eye.pitch, 75);
  assert.equal(PLACE_VIEW.maxZoom, 16.5, 'a building is opened with what stands round it');
  assert.ok(PLACE_VIEW.margin > 0 && PLACE_VIEW.groundsMaxZoom > PLACE_VIEW.maxZoom);
  // the camera of each case
  const point = [98.9817, 18.7953];
  for (const view3d of [true, false]) {
    const map = stubMap(), used = fitPlace(map, placeFrame({point}), {view3d, padding: PAD, animate: false});
    assert.equal(used.pitch, view3d ? 60 : 0, 'from above');
    assert.equal(used.bearing, view3d ? 28 : 0);
    assert.equal(map.cam.fov, view3d ? 14 : 36.87);
    assert.equal(map.cam.pitch, used.pitch);
    assert.ok(used.pitch < SHELL_CAMERA.eye.pitch, 'never the eye-level view');
    assert.equal(used.zoom, 16.5, 'a listing without grounds: its point with what stands round it, at the limit');
    assert.ok(inFreeBox(map, point));
  }
  assert.equal(fitPlace(null, placeFrame({point})), null);
  assert.equal(fitPlace(stubMap(), null), null);
  const moving = stubMap();
  fitPlace(moving, placeFrame({point}), {padding: PAD});
  assert.equal(moving.eased.length, 1, 'one movement');
  assert.equal(moving.eased[0].pitch, 60);
  // the app opens a listing with this camera, wherever it is opened from, and never with another
  const app = readText('js/app.js');
  assert.match(app, /if \(r && hasPoint\(r\)\) \{ fitOpenPlace\(r, \{instant\}\); return; \}/, 'the fit of an opened listing');
  assert.match(app, /const frame = placeFrame\(\{point: \[r\.lon, r\.lat\], grounds, rings: grounds \? \[\] : buildingRingsOf\(r\)\}\);/);
  assert.match(app, /fitPlace\(state\.map, frame, \{view3d: state\.view3d, padding: placePadding\(\), animate: animate\(\) && !instant\}\);/);
  const select = app.slice(app.indexOf('function selectPlace('), app.indexOf('function exploreTop('));
  assert.match(select, /if \(hasPoint\(r\)\) \{\s+\/\/[^\n]*\n\s+\/\/[^\n]*\n\s+fitCurrent\(\);/, 'opened from a pin, a list or a link: always framed');
  assert.doesNotMatch(app, /'eye'|twoPoint: true|fitBuilding\(|framePoint\(/, 'no eye-level view and no other camera for a listing');
  // the building the page colours as the listing's own is opaque: the shared layer's paint, which the page never changes
  const shell = readText('js/shell/venue-campus.js'), layer = shell.slice(shell.indexOf('if (layer) map.addLayer({id: PLACE_LAYER,'), shell.indexOf('/* the tiles */'));
  assert.match(layer, /'fill-extrusion-opacity': scene \? scene\.place\.opacity : 1,/, 'the opacity of the family (js/look.js): 1');
  for (const f of ['js/app.js', 'js/grounds.js', 'js/massing.js']) assert.doesNotMatch(readText(f), /PLACE_LAYER, 'fill-extrusion-opacity'|0\.92/, `${f}: no other opacity for the listing’s own building`);
});

test('C · the frame of an opened listing: its grounds with a margin, else the building at its pin, else its point', () => {
  const square = (x, y, dx, dy = dx) => [[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]];
  // grounds about 430 m × 220 m
  const g = {key: 'k', sqm: 94600, bbox: [100, 15, 100.004, 15.002], rings: [[square(100, 15, 0.004, 0.002)]]};
  const frame = placeFrame({point: [100.002, 15.001], grounds: g, rings: [square(100.001, 15.0005, 0.0002)]});
  assert.equal(frame.target, 'grounds', 'grounds go before a building');
  assert.equal(frame.maxZoom, PLACE_VIEW.groundsMaxZoom);
  const m = PLACE_VIEW.margin, close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
  [100 - 0.004 * m, 15 - 0.002 * m, 100.004 + 0.004 * m, 15.002 + 0.002 * m].forEach((v, i) => close(frame.bbox[i], v));
  assert.equal(frame.points.length, 5);
  assert.ok(frame.points.every(([x, y]) => x >= frame.bbox[0] - 1e-9 && x <= frame.bbox[2] + 1e-9 && y >= frame.bbox[1] - 1e-9 && y <= frame.bbox[3] + 1e-9));
  for (const size of [[1000, 700], [393, 300]]) {
    const map = stubMap({width: size[0], height: size[1]}), used = fitPlace(map, frame, {padding: PAD, animate: false});
    const box = {width: size[0], height: size[1]};
    assert.ok(used.zoom < PLACE_VIEW.groundsMaxZoom && used.zoom > 14, `fitted, not at a limit: ${used.zoom}`);
    for (const p of frame.points) assert.ok(inFreeBox(map, p, box), 'the margin stays in the free box');
    for (const p of g.rings[0][0]) assert.ok(inFreeBox(map, p, box), 'and so does the outline');
    // fitted: one step closer and the margin would leave the free box
    map.jumpTo({zoom: used.zoom + 0.2});
    assert.ok(!frame.points.every(p => inFreeBox(map, p, box)), 'no closer view holds the frame');
  }
  // a phone: the free strip lies above the reading sheet, far from the middle of the canvas; the fit still holds the frame
  const strip = {top: 100, bottom: 482, left: 12, right: 12}, phone = stubMap({width: 393, height: 692});
  const onPhone = fitPlace(phone, frame, {padding: strip, animate: false}), phoneBox = {width: 393, height: 692, pad: strip};
  assert.equal(onPhone.pitch, 60, 'from above on a phone too');
  assert.ok(onPhone.zoom > 14 && onPhone.zoom < PLACE_VIEW.groundsMaxZoom, `the fit converges in the strip: ${onPhone.zoom}`);
  for (const p of frame.points) assert.ok(inFreeBox(phone, p, phoneBox), 'the frame stays above the sheet');
  assert.ok(onPhone.padding.bottom > 300 && onPhone.padding.top === 0, 'the principal point stands in the strip (the shared lens)');
  const pinOnPhone = stubMap({width: 393, height: 692});
  assert.equal(fitPlace(pinOnPhone, placeFrame({point: [100.002, 15.001]}), {padding: strip, animate: false}).zoom, 16.5);
  assert.ok(inFreeBox(pinOnPhone, [100.002, 15.001], phoneBox), 'a listing without grounds stands above the sheet');
  // grounds smaller than a building: never closer than the limit, so the buildings round them stay in view
  const small = {key: 's', sqm: 250, bbox: [100, 15, 100.00015, 15.00015], rings: [[square(100, 15, 0.00015)]]};
  assert.equal(fitPlace(stubMap(), placeFrame({point: [100, 15], grounds: small}), {padding: PAD, animate: false}).zoom, PLACE_VIEW.groundsMaxZoom);
  // a long outline is thinned for the fit, its box is not
  const many = Array.from({length: 2001}, (_, i) => [100 + 0.004 * Math.cos((i / 2000) * 2 * Math.PI), 15 + 0.002 * Math.sin((i / 2000) * 2 * Math.PI)]);
  const round = placeFrame({grounds: {bbox: [99.996, 14.998, 100.004, 15.002], rings: [[many]]}});
  assert.ok(round.points.length <= PLACE_VIEW.maxPoints && round.points.length > 100);
  // without grounds: the building the map ties to the listing, with what stands round it
  const building = placeFrame({point: [100.0001, 15.0001], rings: [square(100, 15, 0.0003)]});
  assert.equal(building.target, 'building');
  assert.equal(building.maxZoom, 16.5);
  const dy = PLACE_VIEW.aroundM / 111320;
  close(building.bbox[1], 15 - dy); close(building.bbox[3], 15.0003 + dy);
  assert.ok(building.bbox[0] < 100 - dy && building.bbox[2] > 100.0003 + dy, 'a degree of longitude is shorter than one of latitude');
  assert.equal(fitPlace(stubMap(), building, {padding: PAD, animate: false}).zoom, 16.5);
  // a building larger than the view at the limit: the camera stands back until it is whole
  const hall = placeFrame({point: [100, 15], rings: [square(100, 15, 0.012, 0.004)]}), far = stubMap(), back = fitPlace(far, hall, {padding: PAD, animate: false});
  assert.ok(back.zoom < 16.5);
  for (const p of hall.points) assert.ok(inFreeBox(far, p));
  // while no building is read: the point
  const alone = placeFrame({point: [100, 15]});
  assert.equal(alone.target, 'point');
  close((alone.bbox[1] + alone.bbox[3]) / 2, 15);
  assert.equal(alone.maxZoom, 16.5);
  assert.equal(placeFrame({}), null);
  assert.equal(placeFrame({point: [NaN, 15]}), null);
});
